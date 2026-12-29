import { expect, test } from "vitest";
import type { Result } from "./command.ts";
import { createT3 } from "./t3.ts";
import type { Pick } from "./models.ts";

const ok = (value: unknown): Result => ({ code: 0, out: JSON.stringify(value), err: "" });
const thread = (over = {}) => ({ threadId: "t", title: "x", link: "[x](t3)", status: "completed", latestRunId: "r1", activeRunId: null, pendingRequestCount: 0, pendingBackgroundTasks: [], ...over });
const shown = (over = {}, more = {}) => ok({ thread: thread(over), messages: [], error: null, ...more });
const run = { threadId: "t", runId: "r1" };
const looking = async (answer: Result) => (await createT3(async () => answer).look(run)).seen;
const shift = { dir: "C:\\d", threadId: null, prompt: 'a "b" 50%\nc', title: "T", pick: { provider: "claudeAgent" as const, model: "m", effort: "high" as const } };

test("sends the prompt through stdin, never as an argument", async () => {
  const calls: [string[], string | undefined][] = [];
  const t3 = createT3(async (args, input) => (calls.push([args, input]), ok({ threadId: "t", runId: "r1" })));
  expect(await t3.begin(shift)).toEqual(run);
  expect(calls[0][0]).toContain("-");
  expect(calls[0][0].join(" ")).not.toContain("50%");
  expect(calls[0][0].join(" ")).toContain("--provider claudeAgent --model m --option effort=high");
  expect(calls[0][1]).toBe(shift.prompt);
});
test("starts threads on the chosen provider, using that provider's option name", async () => {
  const calls: string[][] = [];
  const t3 = createT3(async (args) => (calls.push(args), ok(run)));
  await t3.begin({ ...shift, pick: { provider: "antigravity", model: "gemini-4-neon", effort: "max" } });
  expect(calls[0].join(" ")).toContain("--provider antigravity --model gemini-4-neon --option thought_level=xhigh");
  await t3.begin({ ...shift, pick: { provider: "opencode", model: "opencode-go/deepseek-v4.1-flash", effort: "high" } });
  expect(calls[1].join(" ")).toContain("--provider opencode --model opencode-go/deepseek-v4.1-flash --option variant=high");
});
test("switches the model of a thread that is already going through T3's tools", async () => {
  const calls: [string, unknown][] = [];
  const t3 = createT3(async () => ok(run), { async call(tool, args) { calls.push([tool, args]); return { sequence: 1 }; } });
  const pick: Pick = { provider: "opencode", model: "opencode-go/deepseek-v4.1-flash", effort: "low" };
  await t3.configure("t", pick);
  expect(calls).toEqual([
    ["t3_thread_configure", { threadId: "t", modelSelection: { instanceId: "opencode", model: "opencode-go/deepseek-v4.1-flash", options: [{ id: "variant", value: "low" }] } }],
  ]);
});
test("reads each state of a thread", async () => {
  expect(await looking(shown())).toBe("done");
  expect(await looking(shown({ activeRunId: "r1", status: "running" }))).toBe("running");
  expect(await looking(shown({ status: "interrupted" }))).toBe("failed");
  expect(await looking(shown({ pendingRequestCount: 1, status: "running" }))).toBe("waiting");
});
test("isn't done while background tasks are left, or after the agent woke itself up", async () => {
  expect(await looking(shown({ pendingBackgroundTasks: [{}] }))).toBe("running");
  expect(await looking(shown({ latestRunId: "r2", activeRunId: "r2" }))).toBe("running");
});
test("knows when T3 is closed", async () => {
  const t3 = createT3(async () => ({ code: 1, out: "", err: "No running T3 Code server uses C:\\x. Start T3 Code, then retry." }));
  await expect(t3.begin(shift)).rejects.toMatchObject({ kind: "not_running" });
});
test("knows when the plan's limit is hit", async () => {
  for (const error of ["Claude usage limit reached", "You've hit your 5-hour limit · resets 4:10pm", "You've hit your limit"]) expect(await looking(shown({ status: "failed" }, { error }))).toBe("limit");
  const said = (text: string) => looking(shown({}, { messages: [{ role: "assistant", runId: "r1", text }] }));
  expect(await said("You've hit your weekly limit · resets Monday")).toBe("limit");
  expect(await said(`The proof hit your usage limit lemma. ${"More detail. ".repeat(30)}`)).toBe("done");
  const t3 = createT3(async () => ({ code: 1, out: "", err: "You've hit your 5-hour limit" }));
  await expect(t3.begin(shift)).rejects.toMatchObject({ kind: "limit" });
});
test("finds a sent shift by its tag, and only in what the app sent", async () => {
  const messages = [{ role: "assistant", runId: "r0", text: "[dive:abc role:lead shift:3]" }, { role: "user", runId: "r1", text: "[dive:abc role:lead shift:3]\nGo" }];
  const t3 = createT3(async (args) => (args[1] === "list" ? ok([thread()]) : shown({}, { messages })));
  expect(await t3.findByTag("C:\\d", "[dive:abc role:lead shift:3]")).toEqual(run);
  expect(await t3.findByTag("C:\\d", "[dive:abc role:lead shift:4]")).toBeNull();
});
