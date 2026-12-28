// Fills in the text files in prompts/, and reads back what the agents write.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { z } from "zod";
import type { Dive, Role } from "./types.ts";

export const LEAN_VERSION = "4.37.1";

export interface PromptInfo {
  dir: string;
  shift: number;
  tag: string;
  history: Dive[];
  /** Command an agent can run to have its files checked. */
  checkCommand: string;
}
export type MakePrompt = (role: Role, dive: Dive, info: PromptInfo) => string;

const ENDINGS = { solved: "solved", out_of_time: "ran out of time", hard_wall: "hard wall", beaten: "already solved by someone else", misread: "misread" };

export function loadPrompts(folder: string): MakePrompt {
  return (role, dive, info) => {
    const file = role === "referee" ? (dive.phase === "checking_statement" ? "referee-statement" : "referee-proof") : role;
    const left = Math.max(0, dive.budget - dive.spent);
    const past = info.history.filter((d) => d.id !== dive.id).slice(0, 20);
    const oracle = role === "lead" && dive.lifelineUsed && existsSync(join(info.dir, "oracle.md"));
    const values: Record<string, string> = {
      ask: dive.ask,
      means: dive.means,
      kind: dive.kind === "partial" ? "a partial step towards a bigger problem" : "a full solution",
      dir: info.dir,
      shift: String(info.shift),
      lean: LEAN_VERSION,
      tokens: left.toLocaleString("en-US"),
      last: left < Math.max(300_000, dive.budget * 0.15) ? "This is probably your last shift, so save anything worth keeping." : "",
      feedback: dive.feedback ? `Last time it was sent back:\n${dive.feedback}\n\n` : "",
      question: dive.reports.at(-1)?.question ?? dive.reports.at(-1)?.why ?? "What would you try?",
      lifeline: dive.lifelineUsed ? "The one lifeline is used, so this ends the attempt." : "You get one lifeline: a fresh expert answers your question.",
      oracle: oracle ? "\nThe Oracle answered your question. Read `oracle.md` first.\n" : "",
      history: past.length ? `\nEarlier problems, so nothing gets tried twice:\n${past.map((d) => `- ${d.name}: ${ENDINGS[d.end!]}. ${d.why}${d.reopen ? ` Worth another look if: ${d.reopen}` : ""}`).join("\n")}\n` : "",
      check: `To check your Lean, run this in a shell:\n${info.checkCommand}\nLean isn't installed here, so it runs on another computer. It takes about 5 minutes and the free time is limited, so check several things at once.`,
    };
    const text = readFileSync(join(folder, `${file}.md`), "utf8").replace(/\r\n/g, "\n");
    // One pass, so a problem that happens to contain {{dir}} is left alone.
    return `${info.tag}\n${text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key])}`;
  };
}

/** Reads a file an agent wrote. Anything wrong comes back as words the agent can act on. */
export function readAnswer<T>(path: string, schema: z.ZodType<T>): { value: T } | { bad: string } {
  const name = path.split(/[\\/]/).at(-1);
  if (!existsSync(path)) return { bad: `${name} is missing.` };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));
  } catch {
    return { bad: `${name} isn't valid JSON.` };
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { value: parsed.data };
  return { bad: `${name} has a problem: ${parsed.error.issues.map((i) => `"${i.path.join(".")}" ${i.message}`).join("; ")}` };
}
