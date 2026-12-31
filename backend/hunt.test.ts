import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createCredit } from "./credit.ts";
import { createHunter } from "./hunter.ts";
import { answers, huntSchema, newHunt, phaseOf, startSchema, type Hunt } from "./hunt.ts";
import { openLibrary } from "./library.ts";
import { LEVELS, type Choose } from "./models.ts";
import { oddsAt } from "./odds.ts";
import { loadHuntPrompts, loadPrompts } from "./prompts.ts";
import { createRunner } from "./runner.ts";
import { createShifts } from "./shifts.ts";
import { fakeLean, fakeWorld, type Script } from "./testing.ts";
import type { AnyRole } from "./types.ts";

const M = 1_000_000;
const prompts = join(import.meta.dirname, "../prompts");
const card = (name: string, over = {}) => ({ name, ask: "Prove a thing.", exact: "For all n, it holds.", kind: "partial", tries: 1, matters: "Graph people.", source: "https://example.com/1", ...over });
const ids = (prompt: string) => [...prompt.matchAll(/(?:### |- )([pa]\d+): /g)].map((m) => m[1]);
const guess = (prompt: string, wall = 50, solved: string | null = null) => ({ guesses: ids(prompt).map((id) => ({ id, wall, p50: 8, p90: 80, solved })) });
const papers = (n: number) => ({ papers: Array.from({ length: n }, (_, i) => ({ title: `Paper ${i}`, url: `https://arxiv.org/abs/${i}` })) });

type Say = (role: AnyRole, prompt: string, nth: number) => unknown;
let short: string | null = null;
function setup(say: Say, script: Script = {}, gh = async (_args: string[], _input?: string) => ({ code: 0, out: "me", err: "" })) {
  const home = mkdtempSync(join(tmpdir(), "hunt-"));
  const dives = join(home, "dives");
  const nth = new Map<string, number>();
  const fake = fakeWorld(dives, () => script, {
    answer(role, _id, _shift, prompt) {
      nth.set(role, (nth.get(role) ?? 0) + 1);
      return say(role, prompt, nth.get(role)!);
    },
  });
  const open = (frozen = () => false) => {
    const library = openLibrary(home);
    const sleep = async () => {
      if (frozen()) await new Promise<void>(() => {});
      await new Promise<void>((r) => setTimeout(r, 0));
    };
    const shared = { library, divesDir: dives, shifts: createShifts(fake.t3, dives, sleep), count: fake.count, now: Date.now, onChange: () => {} };
    const choose: Choose = (role) => LEVELS.balanced[role];
    const runner = createRunner({ ...shared, lean: fakeLean(), prompt: loadPrompts(prompts), choose, checkCommand: () => "check", sleep });
    const hunter = createHunter({ ...shared, prompt: loadHuntPrompts(prompts), choose, launch: runner.launch, broke: () => short });
    const credit = createCredit({ ...shared, prompt: loadPrompts(prompts), choose, name: () => "Sam", gh });
    return { library, runner, hunter, credit, hunt: (id: string) => library.hunt(id)! };
  };
  return { ...fake, open, roles: () => fake.world.begun.map((b) => b.role) };
}
const solve = { ask: "graph theory", kind: "solve" as const, budget: 4 * M };
const sweep = { ask: "", kind: "sweep" as const, size: 10, promote: 0, budget: 20 * M };
const until = async (ready: () => boolean) => {
  for (let i = 0; i < 3000 && !ready(); i++) await new Promise((r) => setTimeout(r, 1));
  expect(ready()).toBe(true);
};

describe("odds", () => {
  const three = [{ wall: 0.2, p50: 8, p90: 80 }, { wall: 0.5, p50: 8, p90: 80 }, { wall: 0.9, p50: 8, p90: 80 }];
  test("the line is the middle guess and the margin is the lowest and highest", () => expect(oddsAt(three, 8)).toEqual({ solve: 25, low: 5, high: 40, wall: 50 }));
  test("more budget helps but never gets past the wall", () => {
    expect(oddsAt(three, 64).solve).toBeGreaterThan(oddsAt(three, 8).solve);
    expect(oddsAt(three, 1e9).solve).toBeLessThanOrEqual(50);
  });
});

describe("finding problems", () => {
  test("a search on shares waits when a share is used up, and Add carries on", async () => {
    const s = setup((role, prompt) => (role === "scout" ? { problems: [card("Grid")] } : guess(prompt)));
    const app = s.open();
    short = "Your share of Claude Pro is used up.";
    const id = app.hunter.start({ ...solve, shares: [{ tool: "claude", window: "five_hour", percent: 8 }] });
    await app.hunter.settled(id);
    expect([s.roles(), phaseOf(app.hunt(id)), app.hunt(id).held]).toEqual([[], "parked", short]);
    short = null;
    app.hunter.addShare(id, 4);
    await app.hunter.settled(id);
    expect([app.hunt(id).problems.length, app.hunt(id).shares![0].percent, app.hunt(id).held]).toEqual([1, 12, null]);
  });
  test("the slider decides what the Scout looks for, and asking for more keeps it", async () => {
    const said: string[] = [];
    const s = setup((role, prompt) => (role === "scout" ? (said.push(prompt), { problems: [] }) : guess(prompt)));
    const app = s.open();
    const easy = app.hunter.start({ ...solve, aim: 0 });
    await app.hunter.settled(easy);
    app.hunter.more(easy);
    await app.hunter.settled(easy);
    for (const input of [{ ...solve, aim: 4 }, solve]) await app.hunter.settled(app.hunter.start(input));
    expect(said.map((p) => [p.includes("last pieces"), p.includes("working mathematicians would care about")])).toEqual([[true, false], [true, false], [false, true], [false, false]]);
    expect(said.join()).not.toMatch(/undefined|\{\{/);
    expect(() => app.hunter.start({ ...solve, aim: 9 })).toThrow();
  });
  test("hunts saved before the slider open as a mix", () => {
    const { aim: _aim, ...old } = newHunt("h1", startSchema.parse(solve), 0);
    expect(huntSchema.parse(old).aim).toBe(2);
  });
  test("cards get three separate guesses, and solved ones come off the board", async () => {
    const s = setup((role, prompt, n) => (role === "scout" ? { problems: [card("Grid"), card("Trees")] } : { guesses: guess(prompt, 40 + n).guesses.map((g) => ({ ...g, solved: g.id === "p2" && n === 2 ? "Smith, 2024" : null })) }));
    const app = s.open();
    const id = app.hunter.start(solve);
    await app.hunter.settled(id);
    expect(s.roles()).toEqual(["scout", "guesser", "guesser", "guesser"]);
    expect(new Set(s.world.begun.map((b) => b.threadId)).size).toBe(4);
    const [grid, trees] = app.hunt(id).problems;
    expect([grid.guesses.length, grid.gone, trees.gone]).toEqual([3, null, "Smith, 2024"]);
    expect([phaseOf(app.hunt(id)), app.hunt(id).spent]).toEqual(["ready", 400_000]);
  });
  test("looking again leaves out what's already there", async () => {
    const s = setup((role, prompt) => (role === "scout" ? { problems: [card("Grid"), card("grid ")] } : guess(prompt)));
    const app = s.open();
    const id = app.hunter.start(solve);
    await app.hunter.settled(id);
    app.hunter.more(id);
    await app.hunter.settled(id);
    expect(app.hunt(id).problems).toHaveLength(1);
    expect(s.world.begun.at(-1)!.prompt).toContain("- Grid");
  });
  test("a bad answer gets one more go, then needs you, and Try again works", async () => {
    let good = false;
    const s = setup((role, prompt) => (role === "scout" ? (good ? { problems: [card("Grid")] } : { problems: [{}] }) : guess(prompt)));
    const app = s.open();
    const id = app.hunter.start(solve);
    await app.hunter.settled(id);
    expect([s.roles().length, phaseOf(app.hunt(id))]).toEqual([2, "needs_you"]);
    expect(s.world.begun[1].prompt).toContain("sent back:");
    good = true;
    app.hunter.retry(id);
    await app.hunter.settled(id);
    expect(app.hunt(id).problems).toHaveLength(1);
  });
  test("a guess that skips a problem is sent back", async () => {
    const s = setup((role, prompt, n) => (role === "scout" ? { problems: [card("Grid")] } : n === 1 ? { guesses: [] } : guess(prompt)));
    const app = s.open();
    const id = app.hunter.start(solve);
    await app.hunter.settled(id);
    expect(app.hunt(id).problems[0].guesses).toHaveLength(3);
    expect(s.world.begun.at(-1)!.prompt).toContain("leaves out p1");
  });
  test("an empty budget parks it before anything else is sent, and Fund carries on", async () => {
    const s = setup((role, prompt) => (role === "scout" ? { problems: [card("Grid")] } : guess(prompt)));
    const app = s.open();
    const id = app.hunter.start({ ...solve, budget: 500_000 });
    s.spend(id, 600_000);
    await app.hunter.settled(id);
    expect([s.roles(), phaseOf(app.hunt(id))]).toEqual([["scout"], "parked"]);
    app.hunter.fund(id, M);
    await app.hunter.settled(id);
    expect([phaseOf(app.hunt(id)), app.hunt(id).budget]).toEqual(["ready", 1_700_000]);
  });
  test("a name that would break T3's command line is cleaned up", async () => {
    const s = setup((role, prompt) => (role === "scout" ? { problems: [card('The "100%" rule\n')] } : guess(prompt)));
    const app = s.open();
    const id = app.hunter.start({ ...solve, ask: 'say "hi" 100%' });
    await app.hunter.settled(id);
    expect([app.hunt(id).name, app.hunt(id).problems[0].name]).toEqual(["say hi 100", "The 100 rule"]);
  });
  test("reopening halfway sends nothing twice", async () => {
    const s = setup((role, prompt) => (role === "scout" ? { problems: [card("Grid")] } : guess(prompt)));
    const first = s.open(() => s.world.begun.length >= 4);
    const id = first.hunter.start(solve);
    await until(() => first.hunt(id).going.length === 3 && first.hunt(id).going.every((j) => j.run));
    const again = s.open();
    again.hunter.resumeAll();
    await again.hunter.settled(id);
    expect(s.roles()).toEqual(["scout", "guesser", "guesser", "guesser"]);
    expect(again.hunt(id).problems[0].guesses).toHaveLength(3);
  });
  test("an agent's question shows up, and answering it carries on", async () => {
    const s = setup((role, prompt) => (role === "scout" ? { problems: [] } : guess(prompt)));
    s.world.asking = true;
    const app = s.open();
    const id = app.hunter.start(solve);
    await until(() => app.hunt(id).going[0]?.asking === true);
    s.world.asking = false;
    await app.hunter.settled(id);
    expect(phaseOf(app.hunt(id))).toBe("ready");
  });
});

describe("launching", () => {
  test("a card becomes a dive that remembers where it came from, once", async () => {
    const s = setup((role, prompt) => (role === "scout" ? { problems: [card("Grid")] } : guess(prompt)));
    const app = s.open();
    const id = app.hunter.start(solve);
    await app.hunter.settled(id);
    const dive = app.hunter.dive(id, "p1", 8 * M);
    expect(() => app.hunter.dive(id, "p1", 8 * M)).toThrow("already launched");
    await app.runner.settled(dive);
    expect(app.library.get(dive)).toMatchObject({ huntId: id, from: "p1", auto: false, kind: "partial", source: "https://example.com/1", end: "solved", summary: expect.stringMatching(/^Partial step/) });
    expect(app.library.get(dive)!.guesses).toHaveLength(3);
    expect(app.library.get(dive)!.ask).toContain("For all n, it holds.");
  });
  test("a hunt with an open dive can't be closed", async () => {
    const s = setup((role, prompt) => (role === "scout" ? { problems: [card("Grid")] } : guess(prompt)), { lead: ["silent"] });
    const app = s.open();
    const id = app.hunter.start(solve);
    await app.hunter.settled(id);
    const dive = app.hunter.dive(id, "p1", 8 * M);
    await app.runner.settled(dive);
    expect(() => app.hunter.close(id)).toThrow("still open");
    app.runner.bury(dive);
    app.hunter.close(id);
    expect(app.hunt(id).closed).toBe(true);
  });
});

describe("sweeping papers", () => {
  const wrong = { result: "wrong", name: "Hull bound", finding: "Fails for 6 points", exact: "Theorem 2 says..." };
  const say =
    (holds: boolean): Say =>
    (role, prompt) =>
      role === "field" ? papers(10) : role === "reader" ? { papers: ids(prompt).map((id) => (id === "a2" || id === "a7" ? { id, ...wrong } : { id, result: id === "a3" ? "unreadable" : "fine" })) } : { holds_up: holds, why: "Checked it.", exact: "" };
  const count = (hunt: Hunt, state: string) => hunt.papers.filter((p) => p.state === state).length;

  test("every paper gets read, and suspects get a second opinion", async () => {
    const s = setup(say(false));
    const app = s.open();
    const id = app.hunter.start(sweep);
    await app.hunter.settled(id);
    const hunt = app.hunt(id);
    expect([count(hunt, "read"), count(hunt, "unreadable"), count(hunt, "suspect"), count(hunt, "todo")]).toEqual([7, 1, 2, 0]);
    expect(hunt.papers[1]).toMatchObject({ verdict: "misread", why: "Checked it.", exact: "Theorem 2 says..." });
    expect(app.library.dives()).toEqual([]);
  });
  test("suspects that hold up become dives only within the budget you gave", async () => {
    const s = setup(say(true));
    const app = s.open();
    const id = app.hunter.start({ ...sweep, promote: 7 * M });
    await app.hunter.settled(id);
    const [dive, ...others] = app.library.dives();
    expect([others.length, dive.auto, dive.kind, dive.budget]).toEqual([0, true, "disproof", 4 * M]);
    const left = app.hunt(id).papers.find((p) => p.verdict === "holds_up" && p.id !== dive.from)!;
    expect(app.library.get(app.hunter.dive(id, left.id, 2 * M))!.auto).toBe(false);
  });
  test("Stop finishes what's running and starts nothing new", async () => {
    const s = setup(say(false));
    const app = s.open(() => false);
    const id = app.hunter.start(sweep);
    app.hunter.stop(id);
    await app.hunter.settled(id);
    expect([s.roles(), phaseOf(app.hunt(id))]).toEqual([["field"], "parked"]);
  });
});

test("digging into a few papers makes cards marked as disproofs", async () => {
  const s = setup((role, prompt) => (role === "scout" ? { problems: [card("Hull bound", { kind: "full" })] } : guess(prompt)));
  const app = s.open();
  const id = app.hunter.start({ ...solve, kind: "deep" });
  await app.hunter.settled(id);
  expect(app.hunt(id).problems[0].kind).toBe("disproof");
  expect(s.world.begun[0].prompt).toContain("real mistake in a recent math paper");
});

test("no prompt has a hole in it", async () => {
  const s = setup((role, prompt) => (role === "field" ? papers(4) : role === "reader" ? { papers: ids(prompt).map((id) => ({ id, result: "wrong", name: "x", finding: "y", exact: "z" })) } : role === "scout" ? { problems: [card("Grid")] } : role === "rechecker" ? { holds_up: false, why: "no" } : guess(prompt)));
  const app = s.open();
  for (const input of [solve, sweep, { ...solve, kind: "deep" as const }]) await app.hunter.settled(app.hunter.start(input));
  expect(new Set(s.roles())).toEqual(new Set(["scout", "guesser", "field", "reader", "rechecker"]));
  for (const { prompt } of s.world.begun) expect(prompt).not.toMatch(/\{\{|undefined/);
});

test("links from agents have to be web links", () => expect(answers.scout.safeParse({ problems: [card("x", { source: "file:///C:/x" })] }).success).toBe(false));

describe("credit", () => {
  const written = { title: "Grids", explain: "It works.", already: null, where: "The Erdos site.", url: "https://example.com/submit", message: "I proved it." };
  async function won(gh?: Parameters<typeof setup>[2], said: unknown = written) {
    const s = setup((role) => (role === "writer" ? said : undefined), {}, gh);
    const app = s.open();
    const id = app.runner.launch({ name: "Odd sums", ask: "Prove it", kind: "full", budget: 8 * M });
    await app.runner.settled(id);
    return { ...s, ...app, id };
  }
  test("a win gets written up, and nothing is published by itself", async () => {
    const calls: string[][] = [];
    const a = await won(async (args) => (calls.push(args), { code: 0, out: "", err: "" }));
    a.credit.write(a.id);
    await a.credit.settled(a.id);
    expect(a.library.get(a.id)!.credit).toMatchObject({ state: "ready", title: "Grids", published: null });
    expect(calls).toEqual([]);
    expect(a.world.begun.at(-1)!.prompt).not.toMatch(/\{\{|undefined/);
  });
  test("a bad write-up says so and can be redone", async () => {
    const a = await won(undefined, { title: "x" });
    a.credit.write(a.id);
    await a.credit.settled(a.id);
    expect(a.library.get(a.id)!.credit!.state).toBe("failed");
    expect(() => a.credit.pack(a.id)).toThrow("isn't written up");
  });
  test("only wins can be written up", () => {
    const app = setup(() => ({})).open();
    expect(() => app.credit.write("nope")).toThrow("Only solved");
  });
  test("publishing makes the public repo, uploads three files and says AI did the math", async () => {
    const sent: { args: string[]; input?: string }[] = [];
    const a = await won(async (args, input) => {
      sent.push({ args, input });
      const missing = args[0] === "api" && args.length === 4 && args[1] !== "user";
      return args[1] === "user" ? { code: 0, out: "me\n", err: "" } : missing ? { code: 1, out: "", err: "HTTP 404: Not Found" } : { code: 0, out: "", err: "" };
    });
    a.credit.write(a.id);
    await a.credit.settled(a.id);
    await a.credit.publish(a.id);
    expect(sent.some((c) => c.args.slice(0, 4).join(" ") === "repo create me/math-results --public")).toBe(true);
    const puts = sent.filter((c) => c.args.includes("PUT"));
    expect(puts).toHaveLength(3);
    const text = Buffer.from(JSON.parse(puts.at(-1)!.input!).content, "base64").toString();
    expect(text).toContain("AI agents found and wrote this proof. Sam chose the problem");
    expect(a.library.get(a.id)!.credit!.published).toBe(`https://github.com/me/math-results/tree/HEAD/odd-sums-${a.id}`);
  });
  test("won't quietly publish to a private repo", async () => {
    const a = await won(async (args) => ({ code: 0, out: args[1] === "user" ? "me" : "true", err: "" }));
    a.credit.write(a.id);
    await a.credit.settled(a.id);
    await expect(a.credit.publish(a.id)).rejects.toThrow("is private");
  });
});

describe("ProjectOS reporting", () => {
  test("a search and a problem launched from it carry their ProjectOS box in every prompt", async () => {
    const seen: { role: string; prompt: string }[] = [];
    const s = setup((role, prompt) => {
      seen.push({ role, prompt });
      return role === "scout" ? { problems: [card("Grid")] } : guess(prompt);
    });
    const app = s.open();
    const id = app.hunter.start({ ...solve, projectosBox: "graph-theory" });
    await app.hunter.settled(id);
    expect(app.hunt(id).projectosBox).toBe("graph-theory");
    expect(seen.length).toBeGreaterThan(0);
    for (const { prompt } of seen) expect(prompt).toContain('hos update "graph-theory"');
    const diveId = app.hunter.dive(id, "p1", 8 * M, false, undefined, "grid-box");
    await app.runner.settled(diveId);
    expect(app.library.get(diveId)!.projectosBox).toBe("grid-box");
    const divePrompts = s.world.begun.filter((b) => b.role === "translator" || b.role === "lead" || b.role === "referee").map((b) => b.prompt);
    expect(divePrompts.length).toBeGreaterThan(0);
    for (const prompt of divePrompts) expect(prompt).toContain('hos update "grid-box"');
  });
});
