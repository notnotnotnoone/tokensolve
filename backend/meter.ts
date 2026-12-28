// Adds up the tokens one dive used, from the session logs Claude keeps on this computer.
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";

export interface Tokens {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
  /** What counts against the budget. Rereading the conversation is cheap but never free. */
  spent: number;
}

async function logsIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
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

/** Every prompt starts with `[dive:<id> `, so a session with one belongs to that dive. Its helpers do too. */
export async function countDive(divesDir: string, diveId: string, claudeHome = join(homedir(), ".claude")): Promise<Tokens> {
  const projects = join(claudeHome, "projects");
  // Claude names a log folder after the folder it started in, with symbols turned into dashes.
  const slug = resolve(divesDir).toLowerCase().replace(/[^a-z0-9]/g, "-");
  const replies = new Map<string, Omit<Tokens, "spent">>();

  for (const name of (await readdir(projects).catch(() => [])).filter((n) => n.toLowerCase() === slug)) {
    const folder = join(projects, name);
    const files = await logsIn(folder);
    for (const main of files.filter((f) => dirname(f) === folder)) {
      if (!(await belongsTo(main, `[dive:${diveId} `))) continue;
      for (const file of [main, ...files.filter((f) => f.startsWith(main.slice(0, -".jsonl".length) + sep))]) {
        for await (const line of linesOf(file)) {
          const usage = line.type === "assistant" && line.message?.usage;
          if (!usage) continue;
          const past = replies.get(line.message.id);
          // One reply is logged once per block, each time with the usage so far.
          replies.set(line.message.id, {
            input: Math.max(past?.input ?? 0, usage.input_tokens ?? 0),
            cacheWrite: Math.max(past?.cacheWrite ?? 0, usage.cache_creation_input_tokens ?? 0),
            cacheRead: Math.max(past?.cacheRead ?? 0, usage.cache_read_input_tokens ?? 0),
            output: Math.max(past?.output ?? 0, usage.output_tokens ?? 0),
          });
        }
      }
    }
  }

  const sum = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  for (const reply of replies.values()) for (const key of Object.keys(sum) as (keyof typeof sum)[]) sum[key] += reply[key];
  return { ...sum, spent: Math.round(sum.input + sum.cacheWrite + sum.output + sum.cacheRead / 10) };
}
