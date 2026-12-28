import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, expect, test } from "vitest";
import { countDive } from "./meter.ts";

let home: string;
beforeEach(() => void (home = mkdtempSync(join(tmpdir(), "meter-"))));

const LOGS = "projects/C--app-dives";
const count = (id = "a") => countDive("C:\\app\\dives", id, home);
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
  expect(await count()).toEqual({ input: 2, cacheWrite: 100, cacheRead: 0, output: 40, spent: 142 });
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
