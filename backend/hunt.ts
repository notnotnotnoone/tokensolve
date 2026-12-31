// A hunt's shapes, and what happens next in one. No files, clocks or commands in here.
import { z } from "zod";
import { shareSchema } from "./shares.ts";

/** T3's command line can't take quotes or percent signs in a title. */
export const safeName = (text: string): string => text.replace(/["%\s]+/g, " ").trim().slice(0, 60).trim() || "Untitled";

export const HUNT_ROLES = ["scout", "guesser", "field", "reader", "rechecker"] as const;
export type HuntRole = (typeof HUNT_ROLES)[number];

/** Shifts running at once, papers per reader, and guesses per card. */
export const AT_ONCE = 3;
export const BATCH = 4;
export const GUESSES = 3;
/** What a suspect gets when the sweep promotes it by itself. */
export const PROMOTED = 4_000_000;

/** What a search is after, from easy wins (0) to research that matters (4). */
export const AIMS = [
  { name: "Easy wins", about: "Problems that are nearly proved, with one piece missing. Small, but new and yours." },
  { name: "Mostly easy", about: "Mainly problems with one piece missing, plus a few bigger ones." },
  { name: "A mix", about: "Small steps and full solves side by side." },
  { name: "Mostly ambitious", about: "Mainly results mathematicians would care about, plus a few easier ones." },
  { name: "Real impact", about: "Results mathematicians would care about. Most tries will fail, and they cost more." },
] as const;
const MIX = 2;
const aimSchema = z.number().int().min(0).max(AIMS.length - 1).default(MIX);

const guessSchema = z.object({ wall: z.number(), p50: z.number(), p90: z.number() });

const problemSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Plain words, for the card. */
  ask: z.string(),
  /** The precise wording, for the agents. */
  exact: z.string(),
  kind: z.enum(["full", "partial", "disproof"]),
  tries: z.number(),
  matters: z.string(),
  source: z.string(),
  guesses: z.array(guessSchema),
  /** Why it was taken off the board, such as someone having solved it. */
  gone: z.string().nullable(),
});
export type Problem = z.infer<typeof problemSchema>;

const paperSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  state: z.enum(["todo", "read", "unreadable", "suspect"]),
  /** Filled in for suspects. */
  name: z.string(),
  finding: z.string(),
  exact: z.string(),
  verdict: z.enum(["rechecking", "holds_up", "misread"]).nullable(),
  why: z.string(),
});
export type Paper = z.infer<typeof paperSchema>;

const jobSchema = z.object({
  shift: z.number(),
  role: z.enum(HUNT_ROLES),
  /** The problems or papers it's about. */
  about: z.array(z.string()),
  run: z.object({ threadId: z.string(), runId: z.string() }).nullable(),
  tries: z.number(),
  feedback: z.string().nullable(),
  /** It asked you something in T3. */
  asking: z.boolean(),
});
export type Job = z.infer<typeof jobSchema>;

export const huntSchema = z.object({
  id: z.string(),
  name: z.string(),
  ask: z.string(),
  kind: z.enum(["solve", "deep", "sweep"]),
  aim: aimSchema,
  /** Papers to look at in a sweep. */
  size: z.number(),
  /** Tokens a sweep may spend on suspects without asking. */
  promote: z.number(),
  createdAt: z.number(),
  budget: z.number(),
  spent: z.number(),
  shift: z.number(),
  going: z.array(jobSchema),
  queue: z.array(jobSchema),
  stuck: z.array(jobSchema),
  problems: z.array(problemSchema),
  papers: z.array(paperSchema),
  stopping: z.boolean(),
  /** The ProjectOS box this search reports to, when its agents report with `hos`. */
  projectosBox: z.string().max(200).nullable().default(null),
  /** The TokenShare entry this search borrows quota from (a T3 provider instance id), or null. */
  borrow: z.string().max(120).nullable().default(null),
  /** The flexrouter bucket the workers (every role but the judges) run on, or null for the usual picks. */
  workers: z.string().max(60).nullable().default(null),
  /** Set when the search spends shares of plans. Then `budget` is only a guess in tokens. */
  shares: z.array(shareSchema).nullable().default(null),
  cost: z.object({ usd: z.record(z.string(), z.number()), unpriced: z.array(z.string()) }).nullable().default(null),
  /** Why the shares can't pay for the next agent. */
  held: z.string().nullable().default(null),
  closed: z.boolean(),
  waitingOn: z.string().nullable(),
  link: z.string().nullable(),
});
export type Hunt = z.infer<typeof huntSchema>;

export const startSchema = z.object({
  ask: z.string().trim().max(5_000),
  kind: z.enum(["solve", "deep", "sweep"]),
  aim: aimSchema,
  size: z.number().int().min(4).max(200).default(40),
  promote: z.number().min(0).max(100_000_000).default(0),
  budget: z.number().min(500_000).max(200_000_000),
  shares: z.array(shareSchema).min(1).max(3).optional(),
  /** Set by the app after it makes a box for this search with `hos add`. */
  projectosBox: z.string().max(200).nullable().optional(),
  /** The TokenShare entry this search borrows quota from; checked against T3's entries by the app. */
  borrow: z.string().max(120).nullable().optional(),
  /** The flexrouter bucket for the search's workers; checked against flexrouter's advertised buckets by the app. */
  workers: z.string().max(60).nullable().optional(),
});
export type StartHunt = z.input<typeof startSchema>;

/* What each agent writes in its answer.json */

const words = z.string().trim().min(1);
const name = words.transform(safeName);
const link = z.string().trim().refine((url) => /^https?:\/\/\S+$/.test(url), "has to be a web link");

export const answers = {
  scout: z.object({
    problems: z.array(z.object({ name, ask: words, exact: words, kind: z.enum(["full", "partial"]), tries: z.number().int().min(0), matters: words, source: link })).max(20),
  }),
  guesser: z.object({
    guesses: z.array(z.object({ id: z.string(), wall: z.number().min(0).max(100), p50: z.number().positive(), p90: z.number().positive(), solved: z.string().nullable() })),
  }),
  field: z.object({ papers: z.array(z.object({ title: words, url: link })).max(200) }),
  reader: z.object({
    papers: z.array(z.object({ id: z.string(), result: z.enum(["fine", "wrong", "unreadable"]), name: z.string().default(""), finding: z.string().default(""), exact: z.string().default("") })),
  }),
  rechecker: z.object({ holds_up: z.boolean(), why: words, exact: z.string().default("") }),
};
export type Answers = { [R in HuntRole]: z.output<(typeof answers)[R]> };
export type Answer = { [R in HuntRole]: { role: R; said: Answers[R] } }[HuntRole];

/* Decisions */

export type HuntPhase = "looking" | "needs_you" | "parked" | "ready";
export function phaseOf(hunt: Hunt): HuntPhase {
  if (hunt.going.length) return "looking";
  if (hunt.stuck.length) return "needs_you";
  return hunt.queue.length ? "parked" : "ready";
}

const job = (role: HuntRole, about: string[] = []): Job => ({ shift: 0, role, about, run: null, tries: 0, feedback: null, asking: false });
const first = (kind: Hunt["kind"]) => job(kind === "sweep" ? "field" : "scout");

/** Starts whatever fits, unless you pressed Stop or the budget is gone. */
export function refill(hunt: Hunt): Hunt {
  if (hunt.stopping || hunt.held || (!hunt.shares && hunt.spent >= hunt.budget)) return hunt;
  const now = { ...hunt, going: [...hunt.going], queue: [...hunt.queue] };
  while (now.queue.length && now.going.length < AT_ONCE) now.going.push({ ...now.queue.shift()!, shift: ++now.shift, run: null });
  return now;
}

export function newHunt(id: string, input: z.output<typeof startSchema>, createdAt: number): Hunt {
  return refill({
    ...input,
    id,
    name: safeName(input.ask || (input.kind === "solve" ? "Anything good" : "Recent papers")),
    projectosBox: input.projectosBox ?? null,
    borrow: input.borrow ?? null,
    workers: input.workers ?? null,
    createdAt,
    spent: 0,
    cost: null,
    held: null,
    shares: input.shares ?? null,
    shift: 0,
    going: [],
    queue: [first(input.kind)],
    stuck: [],
    problems: [],
    papers: [],
    stopping: false,
    closed: false,
    waitingOn: null,
    link: null,
  });
}

export const more = (hunt: Hunt): Hunt => (phaseOf(hunt) === "ready" ? refill({ ...hunt, stopping: false, held: null, queue: [first(hunt.kind)] }) : hunt);
export const stop = (hunt: Hunt): Hunt => (hunt.going.length ? { ...hunt, stopping: true } : hunt);
export const retry = (hunt: Hunt): Hunt => refill({ ...hunt, stopping: false, held: null, stuck: [], queue: [...hunt.stuck.map((j) => ({ ...j, tries: 0 })), ...hunt.queue] });
export const fund = (hunt: Hunt, tokens: number): Hunt =>
  phaseOf(hunt) === "parked" && tokens > 0 ? refill({ ...hunt, stopping: false, budget: Math.max(hunt.budget, hunt.spent) + tokens }) : hunt;

export const addShare = (hunt: Hunt, percent: number): Hunt =>
  phaseOf(hunt) === "parked" && hunt.shares && percent > 0 ? refill({ ...hunt, stopping: false, held: null, shares: hunt.shares.map((s) => ({ ...s, percent: s.percent + percent })) }) : hunt;

/** The shares can't pay, so the job goes back to the front of the line. */
export function held(hunt: Hunt, shift: number, why: string): Hunt {
  const mine = hunt.going.find((j) => j.shift === shift);
  return mine ? { ...hunt, held: why, going: hunt.going.filter((j) => j !== mine), queue: [{ ...mine, run: null }, ...hunt.queue] } : hunt;
}

/** What's wrong with an answer that has the right shape, or null. */
export function gapIn(job: Job, { role, said }: Answer): string | null {
  const ids = role === "guesser" ? said.guesses.map((g) => g.id) : role === "reader" ? said.papers.map((p) => p.id) : job.about;
  const missing = job.about.filter((id) => !ids.includes(id));
  if (missing.length) return `answer.json leaves out ${missing.join(", ")}.`;
  if (role === "reader" && said.papers.some((p) => p.result === "wrong" && !(p.name.trim() && p.finding.trim() && p.exact.trim()))) return `answer.json needs "name", "finding" and "exact" for every paper marked wrong.`;
  return null;
}

/** One more go, told what went wrong. After that it's your call. */
export function failed(hunt: Hunt, shift: number, why: string): Hunt {
  const mine = hunt.going.find((j) => j.shift === shift);
  if (!mine) return hunt;
  const now = { ...hunt, going: hunt.going.filter((j) => j !== mine) };
  const again = { ...mine, tries: mine.tries + 1, feedback: why, run: null, asking: false };
  return refill(again.tries > 1 ? { ...now, stuck: [...now.stuck, again] } : { ...now, queue: [again, ...now.queue] });
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function finished(hunt: Hunt, shift: number, answer: Answer): Hunt {
  const mine = hunt.going.find((j) => j.shift === shift);
  if (!mine) return hunt;
  const now: Hunt = { ...hunt, going: hunt.going.filter((j) => j !== mine), queue: [...hunt.queue] };
  switch (answer.role) {
    case "scout": {
      const fresh = answer.said.problems
        .filter((p, i, all) => !hunt.problems.some((old) => same(old.name, p.name)) && all.findIndex((other) => same(other.name, p.name)) === i)
        .map((p, i): Problem => ({ ...p, kind: hunt.kind === "deep" ? "disproof" : p.kind, id: `p${hunt.problems.length + i + 1}`, guesses: [], gone: null }));
      now.problems = [...hunt.problems, ...fresh];
      // Separate agents, so one's guess can't sway another's.
      if (fresh.length) for (let i = 0; i < GUESSES; i++) now.queue.push(job("guesser", fresh.map((p) => p.id)));
      break;
    }
    case "guesser":
      now.problems = hunt.problems.map((p) => {
        const said = mine.about.includes(p.id) && answer.said.guesses.find((g) => g.id === p.id);
        if (!said) return p;
        const guess = { wall: Math.min(0.99, said.wall / 100), p50: said.p50, p90: Math.max(said.p90, said.p50 * 1.5) };
        return { ...p, guesses: [...p.guesses, guess], gone: p.gone ?? (said.solved?.trim() || null) };
      });
      break;
    case "field": {
      const fresh = answer.said.papers
        .filter((p, i, all) => !hunt.papers.some((old) => old.url === p.url) && all.findIndex((other) => other.url === p.url) === i)
        .slice(0, hunt.size)
        .map((p, i): Paper => ({ ...p, id: `a${hunt.papers.length + i + 1}`, state: "todo", name: "", finding: "", exact: "", verdict: null, why: "" }));
      now.papers = [...hunt.papers, ...fresh];
      for (let i = 0; i < fresh.length; i += BATCH) now.queue.push(job("reader", fresh.slice(i, i + BATCH).map((p) => p.id)));
      break;
    }
    case "reader":
      now.papers = hunt.papers.map((p) => {
        const said = mine.about.includes(p.id) && answer.said.papers.find((r) => r.id === p.id);
        if (!said) return p;
        if (said.result !== "wrong") return { ...p, state: said.result === "fine" ? "read" : "unreadable" };
        // Suspects go first, so you hear about them before the sweep is over.
        now.queue.unshift(job("rechecker", [p.id]));
        return { ...p, state: "suspect", name: safeName(said.name), finding: said.finding, exact: said.exact, verdict: "rechecking" };
      });
      break;
    case "rechecker": {
      const { holds_up, why, exact } = answer.said;
      now.papers = hunt.papers.map((p) => (p.id === mine.about[0] ? { ...p, verdict: holds_up ? "holds_up" : "misread", why, exact: exact.trim() || p.exact } : p));
      break;
    }
  }
  return refill(now);
}

/** Suspects the sweep may turn into dives by itself, given the ones that already are. */
export function toPromote(hunt: Hunt, dives: { from: string | null; auto: boolean }[]): Paper[] {
  if (hunt.closed) return [];
  const room = Math.floor(hunt.promote / PROMOTED) - dives.filter((d) => d.auto).length;
  return hunt.papers.filter((p) => p.verdict === "holds_up" && !dives.some((d) => d.from === p.id)).slice(0, Math.max(0, room));
}

/** What a dive is told to do, for a card or a suspect. */
export function askOf(item: Problem | Paper): { name: string; ask: string; kind: Problem["kind"]; source: string } {
  if ("state" in item) return { name: item.name, kind: "disproof", source: item.url, ask: `Show that a claim in the paper "${item.title}" is false: ${item.finding}\n\n${item.exact}\n\nPaper: ${item.url}` };
  return { name: item.name, kind: item.kind, source: item.source, ask: `${item.ask}\n\n${item.exact}\n\nSource: ${item.source}` };
}
