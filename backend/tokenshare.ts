// TokenShare's spare quota in TokenSolve. Every friend or squad share this computer can borrow
// is a provider instance TokenShare has written into T3 Code's settings.json ("Sam's Claude
// Code", "Squad's Claude Code"). This reads those entries and turns one into a Pick: TokenSolve
// then starts the dive's shifts on that provider instance, so T3 runs the turns on the lender's
// computer on their plan. Nothing here talks to TokenShare directly or decides who pays; T3 and
// TokenShare do that, and the ledger stays theirs.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Pick } from "./models.ts";
import type { AnyRole } from "./types.ts";

export interface BorrowEntry {
  /** The T3 Code provider instance id: squad-tool-<24 hex> or ts-from-<24 hex>. */
  id: string;
  /** What T3 Code calls it, e.g. "Squad's Claude Code". */
  name: string;
  /** What the lender runs for this entry, from its name. */
  tool: "claude" | "opencode";
}

const BORROW_ID = /^(squad-tool-[0-9a-f]{24}|ts-from-[0-9a-f]{24})$/;
const JUDGES: readonly AnyRole[] = ["lead", "oracle", "referee", "rechecker"];

/** Entries TokenShare has put in T3 Code for shares this computer can borrow. Empty when there are none. */
export function readBorrowEntries(t3Home = process.env.T3CODE_HOME?.trim() || join(homedir(), ".t3")): BorrowEntry[] {
  let settings: unknown;
  try {
    settings = JSON.parse(readFileSync(join(t3Home, "userdata", "settings.json"), "utf8"));
  } catch {
    return [];
  }
  const instances = settings && typeof settings === "object" ? (settings as { providerInstances?: unknown }).providerInstances : null;
  if (!instances || typeof instances !== "object") return [];
  const out: BorrowEntry[] = [];
  for (const [id, raw] of Object.entries(instances as Record<string, unknown>)) {
    if (!BORROW_ID.test(id) || !raw || typeof raw !== "object") continue;
    const entry = raw as { enabled?: unknown; displayName?: unknown };
    if (entry.enabled === false) continue;
    const name = typeof entry.displayName === "string" && entry.displayName.trim() ? entry.displayName.trim() : id;
    out.push({ id, name, tool: /opencode/i.test(name) ? "opencode" : "claude" });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** What one borrowed role asks for: judges get the stronger model, the other jobs the cheaper one. */
function borrowedModel(entry: BorrowEntry, role: AnyRole): Pick {
  if (entry.tool === "opencode") {
    return { provider: entry.id, model: JUDGES.includes(role) ? "opencode-go/deepseek-v4-pro" : "opencode-go/deepseek-v4.1-flash", effort: "high", why: `on ${entry.name}` };
  }
  return { provider: entry.id, model: JUDGES.includes(role) ? "claude-opus-5-6" : "claude-sonnet-5-6", effort: "high", why: `on ${entry.name}` };
}

/** The pick for one role when the dive borrows from this entry; null when the entry is gone. */
export function borrowPickFor(id: string, role: AnyRole, entries: readonly BorrowEntry[] = readBorrowEntries()): Pick | null {
  const entry = entries.find((e) => e.id === id);
  return entry ? borrowedModel(entry, role) : null;
}
