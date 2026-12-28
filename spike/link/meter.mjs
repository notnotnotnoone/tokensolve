// Throwaway: adds up the tokens used by every agent that ran in one folder.
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";

const key = (path) => resolve(path).toLowerCase();

async function logsIn(folder) {
  try {
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    return entries.filter((e) => e.isFile() && e.name.endsWith(".jsonl")).map((e) => join(e.parentPath, e.name));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

/** Every complete line. A log being written to right now can end in half of one. */
async function* linesOf(file) {
  for await (const line of createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Infinity })) {
    try {
      yield JSON.parse(line);
    } catch {
      /* half-written */
    }
  }
}

/**
 * Claude names a log folder after the folder the agent started in, with symbols turned into dashes.
 * Two folders can share a name, so each session's first `cwd` settles it. Helpers go with their session.
 */
async function claudeLogs(claudeHome, here) {
  const projects = join(claudeHome, "projects");
  const slug = here.replace(/[^a-z0-9]/g, "-");
  const folders = (await readdir(projects).catch(() => [])).filter((name) => name.toLowerCase() === slug);
  const found = [];
  for (const folder of folders) {
    const files = await logsIn(join(projects, folder));
    for (const main of files.filter((f) => dirname(f) === join(projects, folder))) {
      if (await startedIn(main, here)) found.push(main, ...files.filter((f) => f.startsWith(main.slice(0, -".jsonl".length) + sep)));
    }
  }
  return found;
}

async function startedIn(file, here) {
  for await (const line of linesOf(file)) if (line.cwd) return key(line.cwd) === here;
  return false;
}

export async function countTokens(dir, { claudeHome = join(homedir(), ".claude"), codexHome = join(homedir(), ".codex") } = {}) {
  const here = key(dir);
  const sessions = new Set();
  const replies = new Map();

  for (const file of await claudeLogs(claudeHome, here)) {
    for await (const line of linesOf(file)) {
      const usage = line.type === "assistant" && line.message?.usage;
      if (!usage) continue;
      sessions.add(line.sessionId);
      const past = replies.get(line.message.id);
      const most = (name, value) => Math.max(past?.[name] ?? 0, value ?? 0);
      // One reply is logged once per block, each time with the usage so far.
      replies.set(line.message.id, {
        input: most("input", usage.input_tokens),
        cacheWrite: most("cacheWrite", usage.cache_creation_input_tokens),
        cacheRead: most("cacheRead", usage.cache_read_input_tokens),
        output: most("output", usage.output_tokens),
      });
    }
  }

  for (const file of await logsIn(join(codexHome, "sessions"))) {
    let id = null;
    let last = null;
    for await (const line of linesOf(file)) {
      if (!id) {
        if (line.type !== "session_meta" || key(line.payload.cwd) !== here) break;
        id = line.payload.id;
      }
      if (line.payload?.type === "token_count" && line.payload.info) last = line.payload.info.total_token_usage;
    }
    if (!last) continue;
    sessions.add(id);
    const cacheRead = last.cached_input_tokens ?? 0;
    const cacheWrite = last.cache_write_input_tokens ?? 0;
    replies.set(id, { input: last.input_tokens - cacheRead - cacheWrite, cacheWrite, cacheRead, output: last.output_tokens });
  }

  const sum = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  for (const reply of replies.values()) for (const name in sum) sum[name] += reply[name];
  return { ...sum, spent: sum.input + sum.cacheWrite + sum.output, sessions: sessions.size };
}
