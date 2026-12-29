// Adds up the tokens one dive used, across the session logs its providers keep on this computer.
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import type { TokenCounts, Used } from "../model-kit/core/wallet.ts";

export interface Tokens {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
  /** What counts against the budget. Rereading the conversation is cheap but never free. */
  spent: number;
  /** The same tokens by model, for pricing them. */
  used: Used[];
}

export interface MeterRoots {
  /** The `.claude` folder. */
  claudeHome: string;
  /** OpenCode's SQLite database, or empty to skip it. */
  opencodeDb: string;
  /** Folders holding Antigravity conversation `.db` files. */
  antigravityDirs: string[];
}

const t3Home = () => process.env.T3CODE_HOME?.trim() || join(homedir(), ".t3");

function antigravityRoots(): string[] {
  const dirs: string[] = [];
  const providers = join(t3Home(), "userdata", "providers", "antigravity");
  try {
    for (const entry of readdirSync(providers, { withFileTypes: true })) {
      if (entry.isDirectory()) dirs.push(join(providers, entry.name, "antigravity-acp", "conversations"));
    }
  } catch {
    /* no T3 Antigravity profile yet */
  }
  const found = dirs.filter((dir) => existsSync(dir));
  if (found.length) return found;
  // Older or hand-installed setups keep Antigravity's conversations in its own folder.
  const global = join(homedir(), ".gemini", "antigravity", "conversations");
  return existsSync(global) ? [global] : [];
}

export function defaultMeterRoots(): MeterRoots {
  const dataHome = process.env.XDG_DATA_HOME?.trim() || join(homedir(), ".local", "share");
  return {
    claudeHome: join(homedir(), ".claude"),
    opencodeDb: join(dataHome, "opencode", "opencode.db"),
    antigravityDirs: antigravityRoots(),
  };
}

const COUNTED = ["input", "cacheWrite", "cacheRead", "output"] as const;
const zero = (): Tokens => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0, spent: 0, used: [] });

/** One row per plan and model. */
function byModel(list: Used[]): Used[] {
  const rows = new Map<string, Used>();
  for (const u of list) {
    const row = rows.get(`${u.tool}|${u.model}`);
    if (!row) rows.set(`${u.tool}|${u.model}`, { ...u });
    else {
      for (const key of COUNTED) row[key] += u[key];
      if (u.cacheWriteLong) row.cacheWriteLong = (row.cacheWriteLong ?? 0) + u.cacheWriteLong;
    }
  }
  return [...rows.values()];
}

function withSpent(list: Used[]): Tokens {
  const sum = zero();
  for (const u of list) for (const key of COUNTED) sum[key] += u[key];
  return { ...sum, spent: Math.round(sum.input + sum.cacheWrite + sum.output + sum.cacheRead / 10), used: byModel(list) };
}

/* Claude */

async function logsIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  });
  return entries.filter((e) => e.isFile() && e.name.endsWith(".jsonl")).map((e) => join(e.parentPath, e.name));
}

/** Every complete line. A log being written to right now can end in half of one. */
async function* linesOf(file: string): AsyncGenerator<any> {
  for await (const line of createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Infinity })) {
    try {
      yield JSON.parse(line);
    } catch {
      /* half-written */
    }
  }
}

/** What the app itself sent. Tool results are also logged as "user", and those don't count. */
function promptOf(line: any): string {
  if (line.type !== "user") return "";
  const content = line.message?.content;
  if (typeof content === "string") return content;
  return Array.isArray(content) ? content.filter((c) => c.type === "text").map((c) => c.text).join("\n") : "";
}

async function belongsTo(file: string, tag: string): Promise<boolean> {
  for await (const line of linesOf(file)) if (promptOf(line).includes(tag)) return true;
  return false;
}

async function countClaude(divesDir: string, tag: string, claudeHome: string): Promise<Used[]> {
  const projects = join(claudeHome, "projects");
  // Claude names a log folder after the folder it started in, with symbols turned into dashes.
  const slug = resolve(divesDir).toLowerCase().replace(/[^a-z0-9]/g, "-");
  const replies = new Map<string, Used>();

  for (const name of (await readdir(projects).catch(() => [])).filter((n) => n.toLowerCase() === slug)) {
    const folder = join(projects, name);
    const files = await logsIn(folder);
    for (const main of files.filter((f) => dirname(f) === folder)) {
      if (!(await belongsTo(main, tag))) continue;
      for (const file of [main, ...files.filter((f) => f.startsWith(main.slice(0, -".jsonl".length) + sep))]) {
        for await (const line of linesOf(file)) {
          const usage = line.type === "assistant" && line.message?.usage;
          if (!usage) continue;
          const past = replies.get(line.message.id);
          // One reply is logged once per block, each time with the usage so far.
          replies.set(line.message.id, {
            tool: "claude",
            model: line.message.model ?? "unknown",
            cacheWriteLong: Math.max(past?.cacheWriteLong ?? 0, usage.cache_creation?.ephemeral_1h_input_tokens ?? 0),
            input: Math.max(past?.input ?? 0, usage.input_tokens ?? 0),
            cacheWrite: Math.max(past?.cacheWrite ?? 0, usage.cache_creation_input_tokens ?? 0),
            cacheRead: Math.max(past?.cacheRead ?? 0, usage.cache_read_input_tokens ?? 0),
            output: Math.max(past?.output ?? 0, usage.output_tokens ?? 0),
          });
        }
      }
    }
  }

  return [...replies.values()];
}

/* OpenCode */

const normPath = (path: string) => path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

function chunksOf<T>(list: T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function countOpenCode(dbPath: string, divesDir: string, tag: string): Used[] {
  const sum: Used[] = [];
  if (!dbPath || !existsSync(dbPath)) return sum;
  let db: DatabaseSync;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    db.exec("PRAGMA busy_timeout = 500");
  } catch {
    return sum;
  }
  try {
    const tables = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as any[]).map((r) => String(r.name)));
    if (!tables.has("session_message") && !tables.has("message")) return sum;

    const directories = new Map<string, string>();
    const parents = new Map<string, string | null>();
    for (const table of ["session", "session_v2"]) {
      if (!tables.has(table)) continue;
      let rows: any[] = [];
      try {
        rows = db.prepare(`SELECT id, directory, parent_id FROM ${table}`).all() as any[];
      } catch {
        continue;
      }
      for (const row of rows) {
        const id = String(row.id);
        directories.set(id, normPath(String(row.directory ?? "")));
        parents.set(id, row.parent_id ? String(row.parent_id) : null);
      }
    }
    const base = normPath(divesDir);
    const nearby = [...directories].filter(([, dir]) => dir === base || dir.startsWith(`${base}/`)).map(([id]) => id);
    if (!nearby.length) return sum;

    const matched = new Set<string>();
    const findTags = (table: string, where: string) => {
      for (const ids of chunksOf(nearby)) {
        const marks = ids.map(() => "?").join(",");
        let rows: any[] = [];
        try {
          rows = db.prepare(`SELECT DISTINCT session_id FROM ${table} WHERE session_id IN (${marks}) AND ${where}`).all(...ids, tag) as any[];
        } catch {
          continue;
        }
        for (const row of rows) matched.add(String(row.session_id));
      }
    };
    if (tables.has("session_message")) findTags("session_message", "type = 'user' AND instr(data, ?) > 0");
    if (tables.has("message")) findTags("message", "json_extract(data, '$.role') = 'user' AND instr(data, ?) > 0");
    if (tables.has("part")) findTags("part", "instr(data, ?) > 0");
    if (!matched.size) return sum;

    const children = new Map<string, string[]>();
    for (const [id, parent] of parents) {
      if (!parent) continue;
      const list = children.get(parent) ?? [];
      list.push(id);
      children.set(parent, list);
    }
    const all = new Set(matched);
    const queue = [...matched];
    for (let cur = queue.pop(); cur !== undefined; cur = queue.pop()) {
      for (const kid of children.get(cur) ?? []) {
        if (all.has(kid)) continue;
        all.add(kid);
        queue.push(kid);
      }
    }

    // A message can show up in both the old and new tables. Count each id once.
    const replies = new Map<string, { input: number; output: number; reasoning: number; read: number; write: number; provider: string; model: string }>();
    const readMessages = (table: string, where: string) => {
      for (const ids of chunksOf([...all])) {
        const marks = ids.map(() => "?").join(",");
        let rows: any[] = [];
        try {
          rows = db.prepare(`SELECT id, json_extract(data, '$.tokens') AS tokens, coalesce(json_extract(data, '$.model.providerID'), json_extract(data, '$.providerID')) AS provider, coalesce(json_extract(data, '$.model.id'), json_extract(data, '$.modelID')) AS model FROM ${table} WHERE session_id IN (${marks}) AND ${where}`).all(...ids) as any[];
        } catch {
          continue;
        }
        for (const row of rows) {
          const id = String(row.id);
          if (!row.tokens) continue;
          let tokens: any;
          try {
            tokens = typeof row.tokens === "string" ? JSON.parse(row.tokens) : row.tokens;
          } catch {
            continue;
          }
          if (!tokens || typeof tokens !== "object") continue;
          const value = {
            input: Number(tokens.input) || 0,
            output: Number(tokens.output) || 0,
            reasoning: Number(tokens.reasoning) || 0,
            read: Number(tokens.cache?.read) || 0,
            write: Number(tokens.cache?.write) || 0,
            provider: String(row.provider ?? ""),
            model: String(row.model ?? "unknown"),
          };
          const old = replies.get(id);
          if (!old || (old.input + old.output + old.reasoning + old.read + old.write === 0 && value.input + value.output + value.reasoning + value.read + value.write > 0)) replies.set(id, value);
        }
      }
    };
    if (tables.has("session_message")) readMessages("session_message", "type = 'assistant' AND json_extract(data, '$.tokens') IS NOT NULL");
    if (tables.has("message")) readMessages("message", "json_extract(data, '$.role') = 'assistant' AND json_extract(data, '$.tokens') IS NOT NULL");

    for (const t of replies.values()) {
      // Only OpenCode Go comes out of the OpenCode plan. Other providers have their own bills.
      const tool = t.provider === "opencode-go" ? "opencode" : "other";
      sum.push({ tool, model: t.provider ? `${t.provider}/${t.model}` : t.model, input: t.input, cacheWrite: t.write, cacheRead: t.read, output: t.output + t.reasoning });
    }
    return sum;
  } catch {
    return sum;
  } finally {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  }
}

/* Antigravity */

type Fields = Map<number, (number | Uint8Array)[]>;
const utf8 = new TextDecoder("utf-8", { fatal: true });
const numAt = (fields: Fields, field: number): number => {
  const value = fields.get(field)?.[0];
  return typeof value === "number" ? value : 0;
};
const bytesAt = (fields: Fields, field: number): Uint8Array | undefined => {
  const value = fields.get(field)?.[0];
  return value instanceof Uint8Array ? value : undefined;
};
const textAt = (fields: Fields, field: number): string => {
  const value = bytesAt(fields, field);
  return value === undefined ? "" : utf8.decode(value).trim();
};
const nested = (fields: Fields, field: number, keep: Set<number>): Fields => {
  const value = bytesAt(fields, field);
  return value === undefined ? new Map() : decodeFields(value, keep);
};

/** Antigravity's metadata is protobuf without a published schema; read only the fields usage lives in. */
function decodeFields(bytes: Uint8Array, keep?: Set<number>): Fields {
  let at = 0;
  const out: Fields = new Map();
  const varint = (): number | bigint => {
    let b = bytes[at++];
    if (b === undefined) throw new Error("bad varint");
    if (b < 128) return b;
    let value = BigInt(b & 127);
    for (let shift = 7n; shift < 70n; shift += 7n) {
      const next = bytes[at++];
      if (next === undefined || (shift === 63n && next > 1)) throw new Error("bad varint");
      value |= BigInt(next & 127) << shift;
      if (next < 128) return value > BigInt(Number.MAX_SAFE_INTEGER) ? value : Number(value);
    }
    throw new Error("bad varint");
  };
  while (at < bytes.length) {
    const tag = varint();
    if (typeof tag !== "number") throw new Error("bad field");
    const field = Math.floor(tag / 8);
    const wire = tag % 8;
    if (!field) throw new Error("bad field");
    let value: number | bigint | Uint8Array;
    if (wire === 0) value = varint();
    else if (wire === 1 || wire === 5 || wire === 2) {
      const length = wire === 2 ? varint() : wire === 1 ? 8 : 4;
      if (typeof length !== "number" || length > bytes.length - at) throw new Error("bad length");
      if (wire !== 2 || (keep && !keep.has(field))) {
        at += length;
        continue;
      }
      value = bytes.subarray(at, at + length);
      at += length;
    } else throw new Error("unsupported wire type");
    if (keep && !keep.has(field)) continue;
    const list = out.get(field);
    if (list) list.push(value as number | Uint8Array);
    else out.set(field, [value as number | Uint8Array]);
  }
  return out;
}

const STEP_TOP = new Set([1, 8, 9, 24, 28]);
const GEN_INNER = new Set([3, 4, 9, 17, 19, 21]);
const USAGE_FIELDS = new Set([1, 2, 3, 4, 5, 7, 9, 10, 11, 12]);
const RETRY_FIELDS = new Set([2]);

/** One row of gen_metadata or steps can hold several attempts. Each gives a usage map. Only gen_metadata names the model. */
function usagesIn(blob: Uint8Array, isStep: boolean): { usages: Fields[]; model: string } {
  const top = decodeFields(blob, isStep ? STEP_TOP : new Set([1]));
  if (!isStep && bytesAt(top, 1) === undefined) throw new Error("missing generation metadata");
  const inner = isStep ? top : nested(top, 1, GEN_INNER);
  const usages: Fields[] = [];
  const direct = bytesAt(inner, isStep ? 9 : 4);
  if (direct !== undefined) usages.push(decodeFields(direct.slice(), USAGE_FIELDS));
  for (const retry of inner.get(isStep ? 28 : 17) ?? []) {
    if (!(retry instanceof Uint8Array)) throw new Error("bad retry metadata");
    const payload = bytesAt(decodeFields(retry, RETRY_FIELDS), 2);
    if (payload !== undefined) usages.push(decodeFields(payload.slice(), USAGE_FIELDS));
  }
  return { usages, model: isStep ? "" : textAt(inner, 19) };
}

const DIVE_TAG = /\[dive:([A-Za-z0-9_-]+) /g;
function tagsIn(bytes: Uint8Array | null | undefined, into: Set<string>): void {
  if (!bytes) return;
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buffer.indexOf("[dive:") < 0) return;
  const text = buffer.toString("latin1");
  DIVE_TAG.lastIndex = 0;
  for (let hit = DIVE_TAG.exec(text); hit; hit = DIVE_TAG.exec(text)) into.add(hit[1]);
}

interface AgCacheEntry {
  stamp: string;
  tags: Set<string>;
  totals: Used[];
}
const agCache = new Map<string, AgCacheEntry>();

function stampOf(file: string): string {
  let stamp = "";
  for (const f of [file, `${file}-wal`]) {
    try {
      const s = statSync(f);
      stamp += `${s.size}:${s.mtimeMs}|`;
    } catch {
      stamp += "-|";
    }
  }
  return stamp;
}

function scanAntigravity(file: string): { tags: Set<string>; totals: Used[] } {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 100");
    const tables = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as any[]).map((r) => String(r.name)));
    const tags = new Set<string>();
    const candidates: { totals: TokenCounts; keys: string[]; model: string }[] = [];
    const add = (usage: Fields, model = "") => {
      const out = Math.max(numAt(usage, 3), numAt(usage, 9) + numAt(usage, 10));
      const totals = { input: numAt(usage, 2), cacheWrite: numAt(usage, 4), cacheRead: numAt(usage, 5), output: out };
      if (totals.input + totals.cacheWrite + totals.cacheRead + totals.output === 0) return;
      const keys = [11, 12, 7].map((f) => textAt(usage, f)).filter(Boolean);
      candidates.push({ totals, keys, model });
    };
    if (tables.has("gen_metadata")) {
      for (const row of db.prepare("SELECT data FROM gen_metadata").all() as any[]) {
        if (!row.data) continue;
        try {
          const { usages, model } = usagesIn(row.data, false);
          for (const usage of usages) add(usage, model);
        } catch {
          /* one odd row shouldn't hide the rest */
        }
      }
    }
    if (tables.has("steps")) {
      let rows: any[] = [];
      try {
        rows = db.prepare("SELECT metadata, error_details, permissions, task_details, render_info, step_payload FROM steps").all() as any[];
      } catch {
        rows = (db.prepare("SELECT metadata, step_payload FROM steps").all() as any[]).map((r) => ({ ...r }));
      }
      for (const row of rows) {
        for (const column of ["metadata", "error_details", "permissions", "task_details", "render_info", "step_payload"]) tagsIn(row[column], tags);
        if (!row.metadata) continue;
        try {
          for (const usage of usagesIn(row.metadata, true).usages) add(usage);
        } catch {
          /* skip broken row */
        }
      }
    }

    // The same generation is recorded more than once. Rows sharing a request id are one call: take the largest count.
    const parent = candidates.map((_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      return i;
    };
    const merge = (a: number, b: number) => {
      a = find(a);
      b = find(b);
      if (a === b) return;
      parent[a] = b;
      candidates[b].model ||= candidates[a].model;
      const A = candidates[a].totals;
      const B = candidates[b].totals;
      candidates[b].totals = {
        input: Math.max(A.input, B.input),
        cacheWrite: Math.max(A.cacheWrite, B.cacheWrite),
        cacheRead: Math.max(A.cacheRead, B.cacheRead),
        output: Math.max(A.output, B.output),
      };
    };
    const owner = new Map<string, number>();
    candidates.forEach((candidate, i) => {
      for (const key of candidate.keys) {
        const seen = owner.get(key);
        if (seen === undefined) owner.set(key, i);
        else merge(i, seen);
      }
    });
    const roots = [...new Set(candidates.map((_, i) => find(i)))];
    // A call logged without its model is taken to be the conversation's last named one.
    const fallback = roots.map((r) => candidates[r].model).filter(Boolean).at(-1) ?? "unknown";
    const totals = byModel(
      roots.map((r) => {
        const model = candidates[r].model || fallback;
        // Antigravity's Claude models have a limit of their own, apart from Gemini's.
        return { ...candidates[r].totals, model, tool: model.startsWith("gemini") ? ("google" as const) : ("other" as const) };
      }),
    );
    return { tags, totals };
  } finally {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  }
}

function countAntigravity(dirs: string[], diveId: string): Used[] {
  const totals: Used[] = [];
  const seen = new Set<string>();
  for (const dir of dirs) {
    let names: string[];
    try {
      names = readdirSync(dir).filter((name) => name.endsWith(".db"));
    } catch {
      continue;
    }
    for (const name of names) {
      const file = join(dir, name);
      if (seen.has(file)) continue;
      seen.add(file);
      const stamp = stampOf(file);
      let entry = agCache.get(file);
      if (!entry || entry.stamp !== stamp) {
        try {
          const scanned = scanAntigravity(file);
          entry = { stamp, ...scanned };
          agCache.set(file, entry);
        } catch {
          // Busy or half-written; count what's readable and try again next time.
          continue;
        }
      }
      if (entry.tags.has(diveId)) totals.push(...entry.totals);
    }
  }
  return totals;
}

/* One dive, all providers */

/** Every prompt starts with `[dive:<id> `, so a session with one belongs to that dive. Its helpers do too. */
export async function countDive(divesDir: string, diveId: string, roots: MeterRoots | string = defaultMeterRoots()): Promise<Tokens> {
  if (!diveId || !/^[\w-]+$/.test(diveId)) return zero();
  // A string is the old shape: just the Claude home, used by older tests.
  const options: MeterRoots = typeof roots === "string" ? { claudeHome: roots, opencodeDb: "", antigravityDirs: [] } : roots;
  const tag = `[dive:${diveId} `;
  const claude = await countClaude(divesDir, tag, options.claudeHome);
  const opencode = countOpenCode(options.opencodeDb, divesDir, tag);
  const antigravity = countAntigravity(options.antigravityDirs, diveId);
  return withSpent([...claude, ...opencode, ...antigravity]);
}
