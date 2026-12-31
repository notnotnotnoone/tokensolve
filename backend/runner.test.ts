import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, test } from "vitest";
import type { Lean } from "./lean.ts";
import { openLibrary } from "./library.ts";
import { choose, LEVELS } from "./models.ts";
import { loadPrompts, readAnswer } from "./prompts.ts";
import { createRunner, type RunnerParts } from "./runner.ts";
import { createShifts } from "./shifts.ts";
import { fakeLean, fakeWorld, gap, type Script } from "./testing.ts";
import { newDive, reportSchema, type Dive } from "./types.ts";

const M = 1_000_000;
let home: string;
beforeEach(() => void (home = mkdtempSync(join(tmpdir(), "runner-"))));

const prompt = loadPrompts(join(import.meta.dirname, "../prompts"));
const input = { name: "Odd sums", ask: "Prove the first n odd numbers add up to n squared.", kind: "full" as const, budget: 8 * M };

/** `open()` again is the app being closed and reopened: only the disk and T3 carry over. */
function setup(script: Script, lean: Lean = fakeLean(), broke?: RunnerParts["broke"], projectosEnd?: (dive: Dive) => void, borrowPick?: RunnerParts["borrowPick"]) {
  const dives = join(home, "dives");
  const fake = fakeWorld(dives, () => script);
  const sleeps: number[] = [];
  const open = (stopAt?: () => boolean) => {
    const library = openLibrary(home);
    const never = new Promise<void>(() => {});
    const sleep = async (ms: number) => {
      sleeps.push(ms);
      if (stopAt?.()) await never;
      await new Promise<void>((r) => setTimeout(r, 0));
    };
    const runner = createRunner({
      library,
      divesDir: dives,
      shifts: createShifts(fake.t3, dives, sleep),
      lean,
      count: fake.count,
      prompt,
      choose: (role, situation) => choose({ mode: "auto", models: LEVELS.balanced }, role, situation),
      checkCommand: (dir) => `check ${dir}`,
      // A stand-in for the plans: one share pays for two runs of the Lead.
      broke: (dive, pick, role) => (broke ? broke(dive, pick, role) : null),
      sleep,
      now: () => 1_700_000_000_000 + sleeps.length,
      onChange: () => {},
      projectosEnd,
      borrowPick,
    });
    return { library, runner, get: (id: string) => library.get(id)! };
  };
  return { ...fake, open, sleeps, dives };
}
const roles = (s: ReturnType<typeof setup>) => s.world.begun.map((b) => b.role);
const until = async (ready: () => boolean) => {
  for (let i = 0; i < 2000 && !ready(); i++) await new Promise((r) => setTimeout(r, 1));
  expect(ready()).toBe(true);
};

test("runs a dive from launch to solved", async () => {
  const s = setup({ lead: [{ pieces: ["Dive.one", "Dive.two"] }, { state: "done", pieces: ["Dive.one", "Dive.two"] }] }, fakeLean([gap(1), (p) => ({ ...gap(2)(p), main: { ok: true } })]));
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ end: "solved", summary: "The first n odd numbers add up to n squared.", spent: 500_000, pieces: [{ accepted: true }, { accepted: true }] });
  expect(roles(s)).toEqual(["translator", "referee", "lead", "lead", "referee"]);
  const leads = s.world.begun.filter((b) => b.role === "lead");
  expect(leads[0].threadId).toBe(leads[1].threadId);
  expect(app.library.history()).toHaveLength(1);
});

test.each(["hard_wall", "beaten", "misread"] as const)("can end as %s", async (state) => {
  const app = setup({ lead: [{ state, why: "because", reopen: "a new idea" }] }).open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ end: state, why: "because", reopen: "a new idea" });
});

test("runs out, takes funding, then gets buried", async () => {
  const s = setup({ lead: [{}], tokensPerShift: 3 * M });
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ phase: "parked", spent: 9 * M });
  app.runner.fund(id, M);
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ phase: "parked", spent: 12 * M, budget: 10 * M });
  app.runner.bury(id);
  expect(app.get(id).end).toBe("out_of_time");
});

test("the Oracle is asked once and the Lead is told", async () => {
  const s = setup({ lead: [{ state: "stuck", question: "How do I start?" }, { state: "stuck", why: "nothing works" }] });
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(roles(s)).toEqual(["translator", "referee", "lead", "oracle", "lead"]);
  expect(s.world.begun[3].prompt).toContain("How do I start?");
  expect(s.world.begun[4].prompt).toContain("Read `oracle.md` first");
  // Auto steps up after the lifeline. The same Lead thread switches model in place and keeps its context.
  const [first, second] = [s.world.begun[2], s.world.begun[4]];
  expect([first.pick, second.pick]).toEqual([LEVELS.balanced.lead, LEVELS.strongest.lead]);
  expect(second.threadId).toBe(first.threadId);
  expect(s.world.configured).toEqual([{ threadId: first.threadId, pick: LEVELS.strongest.lead }]);
  expect(first.prompt).not.toContain("Another Lead worked on this");
  expect(second.prompt).not.toContain("Another Lead worked on this");
  expect(app.get(id).leadPick).toEqual(LEVELS.strongest.lead);
  expect(app.get(id).end).toBe("hard_wall");
});

test("reopening mid-shift doesn't send it again", async () => {
  const s = setup({});
  const first = s.open(() => s.world.begun.length === 3);
  const id = first.runner.launch(input);
  await until(() => first.get(id).run?.role === "lead" && first.get(id).run?.runId != null);
  const second = s.open();
  second.runner.resumeAll();
  await second.runner.settled(id);
  expect(roles(s)).toEqual(["translator", "referee", "lead", "referee"]);
  expect(second.get(id).end).toBe("solved");
});

test("reopening after a send whose id was never saved finds it by its tag", async () => {
  const s = setup({});
  const app = s.open(() => true);
  const id = app.runner.launch(input);
  await until(() => app.get(id).run?.runId != null);
  const dive = app.get(id);
  openLibrary(home).save({ ...dive, run: { ...dive.run!, threadId: null, runId: null, pick: null } });
  const second = s.open();
  second.runner.resumeAll();
  await second.runner.settled(id);
  expect(roles(s).filter((r) => r === "translator")).toHaveLength(1);
  expect(second.get(id).end).toBe("solved");
});

test("reopening before anything was sent sends it", async () => {
  const s = setup({});
  const dive = newDive("x1", input, 1);
  openLibrary(home).save({ ...dive, shift: 1, run: { role: "translator", shift: 1, tag: "[dive:x1 role:translator shift:1]", threadId: null, runId: null, pick: null } });
  const app = s.open();
  app.runner.resumeAll();
  await app.runner.settled("x1");
  expect(app.get("x1").end).toBe("solved");
});

test("a lost answer isn't sent twice", async () => {
  const s = setup({});
  s.world.loseNextAnswer = true;
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(roles(s)).toEqual(["translator", "referee", "lead", "referee"]);
});

test("waits for an agent that woke itself up, and counts what it spends after the end", async () => {
  const s = setup({});
  s.world.leftovers = 3;
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  const { spent } = app.get(id);
  s.spend(id, 851);
  await until(() => app.get(id).spent === spent + 851);
  expect(s.sleeps).toContain(10 * 60_000);
});

test("T3 being closed pauses the dive without costing budget", async () => {
  const s = setup({});
  s.world.closed = 3;
  const app = s.open(() => s.world.closed === 1);
  const id = app.runner.launch(input);
  await until(() => app.get(id).waitingOn !== null);
  expect(app.get(id)).toMatchObject({ spent: 0, budget: 8 * M, end: null });
  s.world.closed = 0;
  const again = s.open();
  again.runner.resumeAll();
  await again.runner.settled(id);
  expect(again.get(id)).toMatchObject({ end: "solved", waitingOn: null });
});

test("an agent cut off by the plan's limit is told to carry on in the same thread", async () => {
  const s = setup({});
  s.world.limited = 2;
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(roles(s)).toEqual(["translator", "translator", "translator", "referee", "lead", "referee"]);
  expect(new Set(s.world.begun.slice(0, 3).map((b) => b.threadId)).size).toBe(1);
  expect(s.world.begun[1].prompt).toContain("Carry on with this shift");
  expect(app.get(id)).toMatchObject({ end: "solved", waitingOn: null, spent: 400_000 });
});

test("an agent's question needs you, and carries on without a second send", async () => {
  const s = setup({});
  s.world.asking = true;
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(app.get(id).phase).toBe("needs_you");
  s.world.asking = false;
  app.runner.retry(id);
  await app.runner.settled(id);
  expect(roles(s)).toEqual(["translator", "referee", "lead", "referee"]);
});

test("a missing report gets one more go, then needs you", async () => {
  const s = setup({ lead: ["silent"] });
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(roles(s).filter((r) => r === "lead")).toHaveLength(2);
  expect(s.world.begun.at(-1)!.prompt).toMatch(/sent back:\nshift-\d+\.json is missing/);
  expect(app.get(id)).toMatchObject({ phase: "needs_you", end: null });
});

test("Stop parks after the current shift", async () => {
  const s = setup({ lead: [{}] });
  let id = "";
  const app = s.open(() => {
    if (id && s.world.begun.length === 3) app.runner.stop(id);
    return false;
  });
  id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ phase: "parked", why: "You stopped it." });
  expect(app.get(id).reports).toHaveLength(1);
});

test("the locked statement is what gets checked, even if the Lead changes the file", async () => {
  const seen: string[] = [];
  const lean = fakeLean();
  const s = setup({ lead: [{ pieces: ["Dive.one"] }, { state: "done" }] }, {
    ...lean,
    async checkProof(statement, proof, pieces) {
      seen.push(statement);
      for (const d of openLibrary(home).dives()) writeFileSync(join(s.dives, d.id, "Statement.lean"), "def Dive.Target : Prop := False");
      return seen.length === 1 ? gap(0)(pieces) : lean.checkProof(statement, proof, pieces);
    },
  });
  const app = s.open();
  await app.runner.settled(app.runner.launch(input));
  expect(seen).toEqual(["def Dive.Target : Prop := True\n", "def Dive.Target : Prop := True\n"]);
});

test("two dives run side by side without mixing", async () => {
  const app = setup({}).open();
  const ids = [app.runner.launch(input), app.runner.launch({ ...input, name: "Other" })];
  await Promise.all(ids.map((id) => app.runner.settled(id)));
  expect(ids.map((id) => [app.get(id).end, app.get(id).spent])).toEqual([["solved", 400_000], ["solved", 400_000]]);
});

test("prompts: the tag comes first, the Lead sees past dead ends, the Referee never sees the Lead's work", () => {
  const past = { ...newDive("old", { ...input, name: "Old one" }, 1), end: "hard_wall" as const, why: "jitters", reopen: "a new bound" };
  const dive = { ...newDive("d", { ...input, ask: "Weird {{dir}} $& text" }, 1), phase: "refereeing" as const, statement: "S", means: "m", reports: [{ now: "SECRET", ideas: [], pieces: [], question: null, state: "done" as const, why: "SECRET", reopen: null }] };
  const info = { dir: "C:\\d", shift: 4, tag: "[dive:d role:lead shift:4]", history: [past], checkCommand: "check it" };
  const lead = prompt("lead", dive, info);
  expect(lead.startsWith(info.tag)).toBe(true);
  expect(lead).toContain("Old one: hard wall. jitters Worth another look if: a new bound");
  expect(lead).toContain("8,000,000 tokens left");
  expect(lead).toContain("Weird {{dir}} $& text");
  for (const role of ["translator", "lead", "oracle", "referee"] as const) expect(prompt(role, { ...dive, ask: "x" }, info)).not.toMatch(/\{\{|undefined/);
  expect(prompt("referee", dive, info)).not.toContain("SECRET");
});

test("answers: says exactly what's wrong", () => {
  const path = join(home, "shift-1.json");
  expect(readAnswer(path, reportSchema)).toEqual({ bad: "shift-1.json is missing." });
  writeFileSync(path, "{oops");
  expect(readAnswer(path, reportSchema)).toEqual({ bad: "shift-1.json isn't valid JSON." });
  writeFileSync(path, "{}");
  expect(readAnswer(path, reportSchema)).toEqual({ bad: expect.stringContaining('"why"') });
});

test("a shared budget pauses the dive when it can't pay, and adding to it carries on", async () => {
  let paidFor = 10;
  const s = setup({ lead: [{ state: "done", pieces: ["Dive.one"] }] }, fakeLean([(p) => ({ ...gap(2)(p), main: { ok: true } })]), (dive) => (dive.shares![0].percent <= paidFor ? "Your share of Claude Pro is used up." : null));
  const app = s.open();
  const id = app.runner.launch({ ...input, budget: 100_000, shares: [{ tool: "claude", window: "five_hour", percent: 10 }] });
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ phase: "parked", why: "Your share of Claude Pro is used up.", todo: null, run: null });
  expect(roles(s)).toEqual([]);
  app.runner.addShare(id, 10);
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ end: "solved", shares: [{ percent: 20 }], budget: 200_000 });
});

test("a dive with a ProjectOS box tells every agent how to report, and says when it ends", async () => {
  const ended: Dive[] = [];
  const s = setup({ lead: [{ pieces: ["Dive.one", "Dive.two"] }, { state: "done", pieces: ["Dive.one", "Dive.two"] }] }, fakeLean([gap(1), (p) => ({ ...gap(2)(p), main: { ok: true } })]), undefined, (dive) => ended.push(dive));
  const app = s.open();
  const id = app.runner.launch(input, undefined, "odd-sums");
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ end: "solved", projectosBox: "odd-sums" });
  expect(s.world.begun.length).toBeGreaterThan(0);
  for (const begun of s.world.begun) expect(begun.prompt).toContain('hos update "odd-sums" --pct <0-100>');
  expect(ended.map((d) => [d.id, d.end, d.projectosBox])).toEqual([[id, "solved", "odd-sums"]]);
});

test("without a ProjectOS box the prompts say nothing about hos", async () => {
  const s = setup({ lead: [{ pieces: ["Dive.one", "Dive.two"] }, { state: "done", pieces: ["Dive.one", "Dive.two"] }] }, fakeLean([gap(1), (p) => ({ ...gap(2)(p), main: { ok: true } })]));
  const app = s.open();
  const id = app.runner.launch(input);
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ end: "solved", projectosBox: null });
  expect(s.world.begun.length).toBeGreaterThan(0);
  for (const begun of s.world.begun) expect(begun.prompt).not.toContain("hos update");
});

test("a dive that borrows from TokenShare sends every shift to that entry", async () => {
  const entry = `squad-tool-${"a".repeat(24)}`;
  const s = setup(
    { lead: [{ pieces: ["Dive.one", "Dive.two"] }, { state: "done", pieces: ["Dive.one", "Dive.two"] }] },
    fakeLean([gap(1), (p) => ({ ...gap(2)(p), main: { ok: true } })]),
    undefined,
    undefined,
    (id, role) => ({ provider: id, model: role === "lead" || role === "referee" ? "claude-opus-5-6" : "claude-sonnet-5-6", effort: "high" as const }),
  );
  const app = s.open();
  const id = app.runner.launch(input, undefined, undefined, entry);
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ end: "solved", borrow: entry });
  expect(s.world.begun.length).toBeGreaterThan(0);
  for (const begun of s.world.begun) expect(begun.pick.provider).toBe(entry);
});

test("a dive with workers on flexrouter sends only the non-judge roles to that bucket", async () => {
  const s = setup(
    { lead: [{ pieces: ["Dive.one", "Dive.two"] }, { state: "done", pieces: ["Dive.one", "Dive.two"] }] },
    fakeLean([gap(1), (p) => ({ ...gap(2)(p), main: { ok: true } })]),
  );
  const app = s.open();
  const id = app.runner.launch(input, undefined, undefined, null, "fast");
  await app.runner.settled(id);
  expect(app.get(id)).toMatchObject({ end: "solved", workers: "fast" });
  const judges = new Set(["lead", "oracle", "referee", "rechecker"]);
  const workers = s.world.begun.filter((b) => !judges.has(b.role));
  const keep = s.world.begun.filter((b) => judges.has(b.role));
  expect(workers.length).toBeGreaterThan(0);
  expect(keep.length).toBeGreaterThan(0);
  for (const begun of workers) expect(begun.pick).toMatchObject({ provider: "flexrouter", model: "fast" });
  for (const begun of keep) expect(begun.pick.provider).not.toBe("flexrouter");
});
