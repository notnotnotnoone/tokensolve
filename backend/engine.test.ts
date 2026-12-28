import { describe, expect, test } from "vitest";
import { next, type Event } from "./engine.ts";
import { newDive, type Dive, type Report } from "./types.ts";

const M = 1_000_000;
const start = (over: Partial<Dive> = {}): Dive => ({ ...newDive("d1", { name: "Odd sums", ask: "Prove it", kind: "full", budget: 8 * M }, 0), means: "The first n odd numbers add up to n squared.", ...over });
const working = (over: Partial<Dive> = {}) => start({ phase: "working", statement: "S", todo: { type: "send", role: "lead" }, ...over });
const report = (over: Partial<Report> = {}): Report => ({ now: "Trying", ideas: [], pieces: [], question: null, state: "working", why: "", reopen: null, ...over });
const after = (dive: Dive, ...events: Event[]) => events.reduce(next, dive);
const shift = (over: Partial<Report> = {}): Event => ({ type: "shift_done", report: report(over) });
const no = (why = "gap", kind: "rejected" | "unchecked" = "rejected"): Event => ({ type: "checked", result: { main: { ok: false, kind, why }, pieces: {} } });
const yes: Event = { type: "checked", result: { main: { ok: true }, pieces: {} } };
const lead = { type: "send", role: "lead" };

describe("locking the problem", () => {
  test("the Lead only starts after Lean and the Referee both accept the statement", () => {
    let d = after(start(), { type: "translated", solved: false, why: "", means: "x" });
    expect(d.todo).toEqual({ type: "check_statement" });
    d = after(d, { type: "statement", source: "S", verdict: { ok: true } });
    expect([d.phase, d.todo]).toEqual(["checking_statement", { type: "send", role: "referee" }]);
    d = after(d, { type: "referee", agrees: true, why: "" });
    expect([d.phase, d.todo, d.statement]).toEqual(["working", lead, "S"]);
  });
  test("a statement refused twice needs you", () => {
    const bad: Event = { type: "statement", source: "S", verdict: { ok: false, kind: "rejected", why: "typo" } };
    const once = after(start(), bad);
    expect([once.todo, once.feedback]).toEqual([{ type: "send", role: "translator" }, "typo"]);
    expect(after(once, bad).phase).toBe("needs_you");
  });
  test("a statement the Referee rejects is unlocked and redone, then needs you", () => {
    const refuse: Event = { type: "referee", agrees: false, why: "too easy" };
    const once = after(start({ phase: "checking_statement", statement: "S" }), refuse);
    expect([once.phase, once.statement, once.feedback]).toEqual(["translating", null, "too easy"]);
    expect(after({ ...once, phase: "checking_statement" }, refuse).phase).toBe("needs_you");
  });
  test("an already solved problem ends before any proving", () => {
    expect(after(start(), { type: "translated", solved: true, why: "Wiles, 1995", means: "" })).toMatchObject({ end: "beaten", todo: null });
  });
});

describe("a win", () => {
  test("Lean's yes alone is never a win", () => {
    expect(after(working(), shift({ state: "done" }), yes)).toMatchObject({ phase: "refereeing", end: null, todo: { type: "send", role: "referee" } });
  });
  test("needs the Referee too", () => {
    expect(after(working(), shift({ state: "done" }), yes, { type: "referee", agrees: true, why: "ok" })).toMatchObject({ end: "solved", summary: "The first n odd numbers add up to n squared." });
  });
  test("a partial step stays partial in the summary", () => {
    expect(after(working({ kind: "partial" }), shift({ state: "done" }), yes, { type: "referee", agrees: true, why: "" }).summary).toMatch(/^Partial step: /);
  });
  test("the Lead saying done is never a win", () => {
    expect(after(working(), shift({ state: "done" }), no("sorry"))).toMatchObject({ end: null, todo: lead, feedback: "sorry" });
  });
  test("a finished proof on the last shift still counts", () => {
    expect(after(working({ spent: 9 * M }), shift({ state: "done" }), yes).todo).toEqual({ type: "send", role: "referee" });
  });
  test("a second refusal by the Referee needs you", () => {
    const refuse: Event = { type: "referee", agrees: false, why: "easier version" };
    const once = after(working(), shift({ state: "done" }), yes, refuse);
    expect([once.todo, once.end]).toEqual([lead, null]);
    expect(after(once, shift({ state: "done" }), yes, refuse).phase).toBe("needs_you");
  });
});

describe("the checker being away", () => {
  test("a finished proof is checked again, then waits for you, and never wins", () => {
    const away = no("Couldn't reach the cloud checker", "unchecked");
    const once = after(working(), shift({ state: "done" }), away);
    expect(once.todo).toEqual({ type: "check_proof" });
    const twice = after(once, away);
    expect([twice.phase, twice.end]).toEqual(["needs_you", null]);
    expect(after(twice, { type: "retry" }).todo).toEqual({ type: "check_proof" });
  });
  test("running out of time or memory goes back to the Lead", () => {
    expect(after(working(), shift({ state: "done" }), no("Proof.lean ran out of time or memory", "unchecked")).todo).toEqual(lead);
  });
});

describe("pieces", () => {
  test("only Lean marks a piece accepted", () => {
    const d = after(working(), shift({ pieces: ["a", "b"] }));
    expect(d.pieces.map((p) => p.accepted)).toEqual([false, false]);
    const checked = after(d, { type: "checked", result: { main: { ok: false, kind: "rejected", why: "gap" }, pieces: { a: { ok: true }, b: { ok: false, kind: "rejected", why: "gap" } } } });
    expect(checked.pieces).toEqual([{ name: "a", accepted: true }, { name: "b", accepted: false }]);
    expect(after(checked, no("syntax error")).pieces[0].accepted).toBe(true);
  });
  test("a shift with nothing to check goes straight on", () => expect(after(working(), shift()).todo).toEqual(lead));
});

describe("getting stuck", () => {
  test("asks the Oracle once, then a second time ends it", () => {
    const once = after(working(), shift({ state: "stuck" }));
    expect([once.phase, once.todo]).toEqual(["asking_oracle", { type: "send", role: "oracle" }]);
    const helped = after(once, { type: "oracle_done" });
    expect([helped.todo, helped.lifelineUsed]).toEqual([lead, true]);
    expect(after(helped, shift({ state: "stuck", why: "no method", reopen: "a new bound" }))).toMatchObject({ end: "hard_wall", why: "no method", reopen: "a new bound" });
  });
  test.each(["hard_wall", "beaten", "misread"] as const)("%s ends it with the reason", (state) => {
    expect(after(working(), shift({ state, why: "because" }))).toMatchObject({ end: state, why: "because", phase: "ended", todo: null });
  });
});

describe("budget", () => {
  test("running out parks it, and Fund carries on in the same thread", () => {
    const parked = after(working({ spent: 8 * M, leadThread: "t1" }), shift());
    expect([parked.phase, parked.todo]).toEqual(["parked", null]);
    expect(after(parked, { type: "fund", tokens: 2 * M })).toMatchObject({ budget: 10 * M, phase: "working", todo: lead, leadThread: "t1" });
  });
  test("Fund always leaves something to spend, even after going over", () => {
    const d = after(after(working({ spent: 11 * M }), shift()), { type: "fund", tokens: M });
    expect(d.budget - d.spent).toBe(M);
  });
  test("Stop keeps the shift's report, then parks", () => {
    const stopping = after(working(), { type: "stop" });
    expect(stopping).toMatchObject({ phase: "working", stopping: true, todo: lead });
    expect(after(stopping, shift({ now: "Last words" }))).toMatchObject({ phase: "parked", stopping: false, reports: [{ now: "Last words" }] });
  });
  test("Bury ends a parked dive, and does nothing to a running one", () => {
    expect(after(working({ stopping: true }), shift(), { type: "bury" }).end).toBe("out_of_time");
    expect(after(working(), { type: "bury" }).end).toBeNull();
  });
  test("nothing but Fund raises the budget", () => {
    const events: Event[] = [{ type: "stop" }, { type: "retry" }, { type: "bury" }, shift(), shift({ state: "done" }), yes, no(), { type: "oracle_done" }, { type: "referee", agrees: false, why: "" }, { type: "bad_report", role: "lead", why: "" }, { type: "fund", tokens: M }];
    for (const event of events) expect(after(working(), event).budget).toBe(8 * M);
  });
  test("Try again can't get around an empty budget", () => {
    const d = after(working({ spent: 9 * M, phase: "needs_you", todo: null, later: { phase: "working", todo: { type: "send", role: "lead" } } }), { type: "retry" });
    expect([d.phase, d.todo]).toEqual(["parked", null]);
    expect(after(d, { type: "fund", tokens: M }).todo).toEqual(lead);
  });
});

test("Try again works after a Stop", () => {
  const d = after(working({ stopping: true }), { type: "waiting", role: "lead" }, { type: "retry" });
  expect(d).toMatchObject({ phase: "working", stopping: false, todo: { type: "watch" } });
});

test("a bad report gets one more go, then needs you", () => {
  const bad: Event = { type: "bad_report", role: "lead", why: "no file" };
  const once = after(working(), bad);
  expect([once.todo, once.feedback]).toEqual([lead, "no file"]);
  expect(after(once, bad).phase).toBe("needs_you");
});

test("an agent's question waits for you, and Try again keeps watching the same run", () => {
  const d = after(working(), { type: "waiting", role: "lead" });
  expect(d.phase).toBe("needs_you");
  expect(after(d, { type: "retry" })).toMatchObject({ phase: "working", todo: { type: "watch", role: "lead" } });
});
