import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, test } from "node:test";
import { countTokens } from "./meter.mjs";

let home;
beforeEach(() => (home = mkdtempSync(join(tmpdir(), "meter-"))));

const DIR = "C:\\dives\\a";
const count = () => countTokens(DIR, { claudeHome: join(home, "claude"), codexHome: join(home, "codex") });
const write = (path, ...lines) => {
  const file = join(home, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n"));
};
const reply = (id, output = 10, { cwd = DIR, input = 2, cacheWrite = 100, cacheRead = 50 } = {}) => ({
  type: "assistant",
  cwd,
  sessionId: "s1",
  message: { id, usage: { input_tokens: input, cache_creation_input_tokens: cacheWrite, cache_read_input_tokens: cacheRead, output_tokens: output } },
});

test("counts a reply split over several lines once", async () => {
  write("claude/projects/C--dives-a/s1.jsonl", reply("m1"), reply("m1"));
  assert.deepEqual(await count(), { input: 2, cacheWrite: 100, cacheRead: 50, output: 10, spent: 112, sessions: 1 });
});

test("keeps the largest output when a repeated reply grows", async () => {
  write("claude/projects/C--dives-a/s1.jsonl", reply("m1", 10), reply("m1", 40));
  assert.equal((await count()).output, 40);
});

test("adds helpers from the subagents folder", async () => {
  write("claude/projects/C--dives-a/s1.jsonl", reply("m1"));
  write("claude/projects/C--dives-a/s1/subagents/agent-x.jsonl", reply("m2", 10, { cacheWrite: 18 }));
  const total = await count();
  assert.equal(total.spent, 142);
  assert.equal(total.sessions, 1);
});

test("ignores other folders and matches Windows paths in any case", async () => {
  write("claude/projects/C--dives-a/s1.jsonl", reply("m1", 10, { cwd: "c:\\Dives\\A" }));
  write("claude/projects/C--dives-ab/s2.jsonl", reply("m2", 10, { cwd: "C:\\dives\\ab" }));
  assert.equal((await count()).spent, 112);
});

test("skips a half-written last line", async () => {
  write("claude/projects/C--dives-a/s1.jsonl", reply("m1"), '{"type":"assist');
  assert.equal((await count()).spent, 112);
});

test("returns zeros when there are no logs", async () => {
  assert.equal((await count()).spent, 0);
});

test("keeps counting after an agent changes folder", async () => {
  write("claude/projects/C--dives-a/s1.jsonl", reply("m1"), reply("m2", 10, { cwd: "C:\\dives\\a\\proof" }));
  write("claude/projects/C--dives-a/s1/subagents/agent-x.jsonl", reply("m3", 10, { cwd: "C:\\dives\\a\\proof" }));
  assert.equal((await count()).spent, 336);
});

test("ignores a folder whose log name looks the same", async () => {
  write("claude/projects/C--dives-a/s1.jsonl", reply("m1", 10, { cwd: "C:\\dives-a" }));
  assert.equal((await count()).spent, 0);
});

test("reads the last Codex total, without the cached part", async () => {
  const total = (input, cached, output) => ({ type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output } } } });
  write("codex/sessions/2026/12/28/r.jsonl", { type: "session_meta", payload: { id: "c1", cwd: DIR } }, total(100, 0, 5), total(300, 120, 20));
  assert.deepEqual(await count(), { input: 180, cacheWrite: 0, cacheRead: 120, output: 20, spent: 200, sessions: 1 });
});
