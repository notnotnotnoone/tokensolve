// The demo: stand-in agents on fast-forward. Everything in it is made up.
import type { RunCommand } from "./command.ts";
import type { Lean } from "./lean.ts";
import type { T3 } from "./t3.ts";
import { fakeWorld, type Script } from "./testing.ts";
import type { Count } from "./runner.ts";
import type { AnyRole, Report } from "./types.ts";

const PIECES = ["Dive.base", "Dive.step", "Dive.bound", "Dive.finish"];
const first = { text: "Check cases one by one", dead: "Never covers them all" };
const steps: Partial<Report>[] = [
  { now: "Checking small cases by computer", count: { value: "3.4M", what: "cases checked, none break the rule" }, ideas: [{ ...first, dead: null }] },
  { now: "Proving the step from n to n + 1", ideas: [first, { text: "Go from n to n + 1", dead: null }], pieces: PIECES },
  { now: "Putting the pieces together", ideas: [first, { text: "Go from n to n + 1", dead: null }], pieces: PIECES },
];
const stuck: Partial<Report> = { ...steps[1], state: "stuck", question: "How do I get past this?", why: "Every known method loses too much here.", reopen: "a sharper bound" };

/** The problem's name picks how it ends. */
function scriptFor(title: string): Script {
  if (/wall|pairs/i.test(title)) return { lead: [steps[0], stuck], tokensPerShift: 900_000 };
  if (/slow|splits/i.test(title)) return { lead: steps, tokensPerShift: 1_300_000 };
  if (/false|tours/i.test(title)) return { lead: [{ state: "misread", why: "It fails for n = 2." }], tokensPerShift: 400_000 };
  if (/known/i.test(title)) return { translator: { means: "No three whole cubes fit a + b = c.", solved: true, why: "Proved by Wiles in 1995." }, tokensPerShift: 200_000 };
  if (/ask/i.test(title)) return { lead: ["silent"], tokensPerShift: 200_000 };
  return { lead: [...steps, { ...steps[2], state: "done" }], tokensPerShift: 900_000 };
}

const card = (name: string, kind: "full" | "partial", ask: string, tries: number, matters: string) => ({ name, kind, ask, tries, matters, exact: `${ask} (The precise wording would be here.)`, source: "https://example.com/open-problem" });
const CARDS = [
  card("Grid coloring", "partial", "Prove the 9-wide case. Two more cases would finish the whole thing.", 1, "People who study grid puzzles. It could go on the problem's own page."),
  card("Closed tours", "full", "Find one board that breaks a guess published this year.", 0, "The authors of the guess, who asked for examples."),
  card("Tree labels", "partial", "Prove it for trees with one long branch. Trees with two would be left.", 2, "Graph theorists working on the full version."),
  card("Fair splits", "full", "Prove a fair split always exists for three people.", 6, "Economists use this rule already without a proof."),
  card("Short walks", "full", "Find a network where the shortcut rule fails.", 3, "Anyone who relies on the shortcut rule."),
  card("Perfect pairs", "full", "Prove every big enough network can be paired up.", 41, "It's a well-known question in graph theory."),
  card("Old question", "full", "Prove the first case of an old question.", 4, "Number theorists."),
];
/** Middle guess for each card: wall %, then millions for half and for nine in ten. */
const GUESSES = [[10, 20, 300], [20, 110, 1400], [16, 34, 420], [35, 200, 2500], [28, 90, 1500], [86, 60, 900], [60, 50, 500]];
const NUMBER = /(?:### |- )([pa])(\d+): /g;

function answer(role: AnyRole, prompt: string, nth: number): unknown {
  const about = [...prompt.matchAll(NUMBER)].map((m) => ({ id: m[1] + m[2], n: Number(m[2]) - 1 }));
  switch (role) {
    case "scout":
      return prompt.includes("real mistake") ? { problems: [card("Hull bound", "full", "A paper says 5 points are always enough. Six points may break it.", 0, "Two later papers build on this claim.")] } : { problems: prompt.includes("leave these out:\n- Grid") ? [] : CARDS };
    case "guesser": {
      const lean = [1, 0.6, 1.9][nth % 3];
      return { guesses: about.map(({ id, n }) => ({ id, wall: Math.min(97, GUESSES[n % 7][0] * (0.7 + 0.3 * lean)), p50: GUESSES[n % 7][1] * lean, p90: GUESSES[n % 7][2] * lean, solved: n === 6 ? "Solved last month by someone else" : null })) };
    }
    case "field":
      return { papers: Array.from({ length: Number(/up to (\d+) papers/.exec(prompt)?.[1] ?? 40) }, (_, i) => ({ title: `Sample paper ${i + 1}`, url: `https://example.com/paper/${i + 1}` })) };
    case "reader": {
      const wrong: Record<number, [string, string]> = { 5: ["Convex hull bound", "Fails for one set of 6 points"], 17: ["Equal distances", "Breaks at n = 4"], 26: ["Corner packing", "One extra ball fits"] };
      return { papers: about.map(({ id, n }) => (wrong[n] ? { id, result: "wrong", name: wrong[n][0], finding: wrong[n][1], exact: "The full claim would be here." } : { id, result: n % 13 === 12 ? "unreadable" : "fine" })) };
    }
    case "rechecker":
      return { holds_up: !prompt.includes("n = 4"), why: prompt.includes("n = 4") ? "The paper says n is at least 5, so n = 4 doesn't count." : "The newest version still has the mistake." };
    default:
      return {
        title: "A sample result",
        explain: "This is where a beginner-friendly explanation goes. It says what the problem was and what's now known.\n\nThen it gives the idea of the proof in a few plain sentences.",
        already: null,
        where: "Post it as a comment on the problem's own page. AI-made work is allowed there if you say so.",
        url: "https://example.com/open-problem",
        message: "Hello! I have a proof of this problem, checked by Lean. The files are linked below.",
      };
  }
}

export function demo(divesDir: string): { t3: T3; gh: RunCommand; lean: Lean; count: Count; checkCommand: () => string; sleep: (ms: number) => Promise<void> } {
  const plans = new Map<string, Script>();
  let guessers = 0;
  const fake = fakeWorld(divesDir, (id) => plans.get(id)!, { looks: 3, answer: (role, _id, _shift, prompt) => answer(role, prompt, role === "guesser" ? guessers++ : 0) });
  const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  return {
    t3: {
      ...fake.t3,
      async begin(shift) {
        const id = /\[dive:(\S+)/.exec(shift.prompt)![1];
        if (!plans.has(id)) plans.set(id, scriptFor(shift.title));
        return fake.t3.begin(shift);
      },
    },
    // Nothing in the demo ever reaches GitHub.
    gh: async (args) => ({ code: 0, out: args[1] === "user" ? "demo" : "", err: "" }),
    // Made-up dollars, so the demo shows where they go.
    count: async (id) => {
      const { spent } = await fake.count(id);
      return { spent, cost: { usd: { claude: spent / 2_000_000 }, unpriced: [] } };
    },
    checkCommand: () => "demo",
    sleep: (ms) => pause(Math.min(ms, 500)),
    lean: {
      async checkStatement() {
        await pause(400);
        return { ok: true };
      },
      async checkProof(_statement, proof, pieces) {
        await pause(400);
        const finished = proof.includes(" done");
        const done = finished ? pieces.length : Math.min(Number(/turn (\d+)/.exec(proof)?.[1]), pieces.length - 1);
        return {
          main: finished ? { ok: true } : { ok: false, kind: "rejected", why: "Dive.main still has a gap (sorry)" },
          pieces: Object.fromEntries(pieces.map((p, i) => [p, i < done ? { ok: true } : { ok: false, kind: "rejected", why: "gap" }])),
        };
      },
    },
  };
}
