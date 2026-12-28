// The demo: stand-in agents on fast-forward. The problem's name picks how it ends.
import type { RunnerParts } from "./runner.ts";
import { fakeWorld, type Script } from "./testing.ts";
import type { Report } from "./types.ts";

const PIECES = ["Dive.base", "Dive.step", "Dive.bound", "Dive.finish"];
const steps: Partial<Report>[] = [
  { now: "Checking small cases by computer", ideas: [{ text: "Check cases one by one", dead: null }], pieces: PIECES },
  { now: "Proving the step from n to n + 1", ideas: [{ text: "Check cases one by one", dead: "Never covers them all" }, { text: "Go from n to n + 1", dead: null }], pieces: PIECES },
  { now: "Putting the pieces together", ideas: [{ text: "Check cases one by one", dead: "Never covers them all" }, { text: "Go from n to n + 1", dead: null }], pieces: PIECES },
];

export function demo(divesDir: string): Pick<RunnerParts, "t3" | "lean" | "count" | "models" | "checkCommand" | "sleep"> {
  const plans = new Map<string, Script>();
  const fake = fakeWorld(divesDir, (id) => plans.get(id) ?? { lead: [...steps, { ...steps[2], state: "done" }], tokensPerShift: 900_000 }, { looks: 3 });
  const t3: typeof fake.t3 = {
    ...fake.t3,
    async begin(shift) {
      const id = /\[dive:(\S+)/.exec(shift.prompt)![1];
      const stuck = { ...steps[1], state: "stuck" as const, question: "How do I get past this?", why: "Every known method loses too much here.", reopen: "a sharper bound" };
      if (/wall/i.test(shift.title)) plans.set(id, { lead: [steps[0], stuck], tokensPerShift: 900_000 });
      if (/slow/i.test(shift.title)) plans.set(id, { lead: steps, tokensPerShift: 1_300_000 });
      if (/false/i.test(shift.title)) plans.set(id, { lead: [{ state: "misread", why: "It fails for n = 2." }], tokensPerShift: 400_000 });
      if (/known/i.test(shift.title)) plans.set(id, { translator: { means: "No three whole cubes fit a + b = c.", solved: true, why: "Proved by Wiles in 1995." }, tokensPerShift: 200_000 });
      if (/ask/i.test(shift.title)) plans.set(id, { lead: ["silent"], tokensPerShift: 200_000 });
      return fake.t3.begin(shift);
    },
  };
  const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  return {
    t3,
    count: fake.count,
    models: { translator: "demo", lead: "demo", oracle: "demo", referee: "demo" },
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
