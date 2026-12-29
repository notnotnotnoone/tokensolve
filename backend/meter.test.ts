import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, test } from "vitest";
import { countDive, type MeterRoots } from "./meter.ts";

let home: string;
beforeEach(() => void (home = mkdtempSync(join(tmpdir(), "meter-"))));

// A full path on whichever system runs the tests, and the folder Claude would name after it.
const DIVES = process.platform === "win32" ? "C:\\app\\dives" : "/app/dives";
const LOGS = `projects/${DIVES.replace(/[^a-zA-Z0-9]/g, "-")}`;
const count = (id = "a") => countDive(DIVES, id, home);
const write = (path: string, ...lines: unknown[]) => {
  const file = join(home, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n"));
};
const prompt = (id: string) => ({ type: "user", message: { content: `From T3.\n\n[dive:${id} role:lead shift:1]\nGo` } });
const reply = (id: string, { input = 2, cacheWrite = 100, cacheRead = 0, output = 10, text = "" } = {}) => ({
  type: "assistant",
  message: { id, content: [{ type: "text", text }], usage: { input_tokens: input, cache_creation_input_tokens: cacheWrite, cache_read_input_tokens: cacheRead, output_tokens: output } },
});

test("counts a reply split over several lines once, at its largest", async () => {
  write(`${LOGS}/s1.jsonl`, prompt("a"), reply("m1"), reply("m1", { output: 40 }));
  expect(await count()).toMatchObject({ input: 2, cacheWrite: 100, cacheRead: 0, output: 40, spent: 142 });
  expect((await count()).used).toMatchObject([{ tool: "claude", output: 40 }]);
});
test("cache reads count at a tenth", async () => {
  write(`${LOGS}/s1.jsonl`, prompt("a"), reply("m1", { cacheRead: 1000 }));
  expect((await count()).spent).toBe(212);
});
test("adds helpers", async () => {
  write(`${LOGS}/s1.jsonl`, prompt("a"), reply("m1"));
  write(`${LOGS}/s1/subagents/agent-x.jsonl`, reply("m2", { cacheWrite: 18 }));
  expect((await count()).spent).toBe(142);
});
test("two dives in the same folder are kept apart, even with similar ids", async () => {
  write(`${LOGS}/s1.jsonl`, prompt("a"), reply("m1"));
  write(`${LOGS}/s2.jsonl`, prompt("ab"), reply("m2", { cacheWrite: 18 }));
  expect([(await count("a")).spent, (await count("ab")).spent]).toEqual([112, 30]);
});
test("a tag an agent says or reads doesn't count", async () => {
  write(`${LOGS}/s1.jsonl`, { type: "user", message: { content: [{ type: "tool_result", content: "[dive:a role:lead shift:1]" }] } }, reply("m1", { text: "[dive:a role:lead shift:1]" }));
  expect((await count()).spent).toBe(0);
});
test("skips a half-written last line, and gives zero with no logs", async () => {
  expect((await count()).spent).toBe(0);
  write(`${LOGS}/s1.jsonl`, prompt("a"), reply("m1"), '{"type":"assist');
  expect((await count()).spent).toBe(112);
});

const roots = (over: Partial<MeterRoots> = {}): MeterRoots => ({ claudeHome: join(home, "no-claude"), opencodeDb: "", antigravityDirs: [], ...over });

test("counts OpenCode replies, helpers included, once each", async () => {
  const dbPath = join(home, "opencode.db");
  const db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE session_v2 (id TEXT PRIMARY KEY, directory TEXT, parent_id TEXT)");
  db.exec("CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT, type TEXT, data TEXT)");
  const session = db.prepare("INSERT INTO session_v2 VALUES (?, ?, ?)");
  session.run("root", DIVES, null);
  session.run("kid", DIVES, "root");
  session.run("other", DIVES, null);
  session.run("ab", DIVES, null);
  const message = db.prepare("INSERT INTO session_message VALUES (?, ?, ?, ?)");
  const tag = (id: string) => JSON.stringify({ text: `[dive:${id} role:lead shift:1]\nGo` });
  const tokens = (input: number, output: number, reasoning: number, write: number, read: number) => JSON.stringify({ tokens: { input, output, reasoning, cache: { read, write } } });
  message.run("u1", "root", "user", tag("a"));
  message.run("a1", "root", "assistant", tokens(10, 5, 2, 4, 100));
  message.run("u2", "kid", "user", JSON.stringify({ text: "carry on" }));
  message.run("a2", "kid", "assistant", tokens(20, 3, 0, 0, 50));
  message.run("u3", "other", "user", JSON.stringify({ text: "unrelated" }));
  message.run("a3", "other", "assistant", tokens(999, 999, 0, 0, 999));
  message.run("u4", "ab", "user", tag("ab"));
  message.run("a4", "ab", "assistant", tokens(777, 777, 0, 0, 777));
  db.close();
  expect(await countDive(DIVES, "a", roots({ opencodeDb: dbPath }))).toMatchObject({ input: 30, cacheWrite: 4, cacheRead: 150, output: 10, spent: 59 });
});

// Minimal protobuf writer for Antigravity's conversation database.
const varint = (n: number): number[] => {
  const out: number[] = [];
  do {
    let b = n & 127;
    n = Math.floor(n / 128);
    if (n) b |= 128;
    out.push(b);
  } while (n);
  return out;
};
const field = (f: number, wire: 0 | 2, value: number | Uint8Array): Buffer => {
  const head = [...varint(f * 8 + wire)];
  if (wire === 0) return Buffer.from([...head, ...varint(value as number)]);
  const body = value as Uint8Array;
  return Buffer.from([...head, ...varint(body.length), ...body]);
};
const usageBytes = (u: { input: number; output: number; cacheRead: number; cacheWrite: number; key: string }) =>
  Buffer.concat([
    field(2, 0, u.input),
    field(5, 0, u.cacheRead),
    field(4, 0, u.cacheWrite),
    field(3, 0, u.output),
    field(11, 2, Buffer.from(u.key, "utf8")),
  ]);
const stepMetadata = (u: Parameters<typeof usageBytes>[0]) => field(9, 2, usageBytes(u));
const genMetadata = (u: Parameters<typeof usageBytes>[0], model = "") => field(1, 2, Buffer.concat([field(4, 2, usageBytes(u)), ...(model ? [field(19, 2, Buffer.from(model))] : [])]));

test("counts Antigravity replies, merging the copies its logs keep", async () => {
  const dir = join(home, "antigravity");
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, "chat-a.db"));
  db.exec("CREATE TABLE steps (idx INTEGER, metadata BLOB, step_payload BLOB)");
  db.exec("CREATE TABLE gen_metadata (idx INTEGER, data BLOB)");
  const u1 = { input: 100, output: 20, cacheRead: 40, cacheWrite: 0, key: "req-1" };
  const u2 = { input: 50, output: 10, cacheRead: 0, cacheWrite: 5, key: "req-2" };
  db.prepare("INSERT INTO steps VALUES (?, ?, ?)").run(0, stepMetadata(u1), Buffer.from("first line [dive:a role:lead shift:1]\nGo"));
  db.prepare("INSERT INTO steps VALUES (?, ?, ?)").run(1, stepMetadata(u2), Buffer.from("carry on"));
  db.prepare("INSERT INTO gen_metadata VALUES (?, ?)").run(0, genMetadata({ ...u1, output: 25 }, "gemini-4-neon"));
  db.prepare("INSERT INTO gen_metadata VALUES (?, ?)").run(1, genMetadata(u2));
  db.close();
  const other = new DatabaseSync(join(dir, "chat-b.db"));
  other.exec("CREATE TABLE steps (idx INTEGER, metadata BLOB, step_payload BLOB)");
  other.exec("CREATE TABLE gen_metadata (idx INTEGER, data BLOB)");
  other.prepare("INSERT INTO steps VALUES (?, ?, ?)").run(0, stepMetadata({ input: 999, output: 999, cacheRead: 999, cacheWrite: 999, key: "x" }), Buffer.from("unrelated"));
  other.close();
  const r = roots({ antigravityDirs: [dir] });
  expect(await countDive(DIVES, "a", r)).toMatchObject({ input: 150, cacheWrite: 5, cacheRead: 40, output: 35, spent: 194 });
  // The second call names no model, so it goes with the one the conversation did name.
  expect((await countDive(DIVES, "a", r)).used).toMatchObject([{ tool: "google", model: "gemini-4-neon", input: 150 }]);
  expect(await countDive(DIVES, "b", r)).toEqual({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0, spent: 0, used: [] });
});
