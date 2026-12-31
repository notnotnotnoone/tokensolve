// Runs hunts: sends the scouts and readers, reads their answers, and saves after each step.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { addShare, answers, askOf, failed, finished, fund, gapIn, held, more, newHunt, PROMOTED, retry, startSchema, stop, toPromote, type Answer, type Hunt, type Job, type StartHunt } from "./hunt.ts";
import type { Library } from "./library.ts";
import type { Pick } from "../model-kit/core/models.ts";
import { FLEXROUTER_PROVIDER, isWorkerRole, workerPick } from "./flexrouter.ts";
import type { Choose } from "./models.ts";
import type { Count } from "./runner.ts";
import { readAnswer, type MakeHuntPrompt } from "./prompts.ts";
import type { Owner, Shifts } from "./shifts.ts";
import type { AnyRole, DiveOrigin, Launch } from "./types.ts";

export interface HunterParts {
  library: Library;
  divesDir: string;
  shifts: Shifts;
  count: Count;
  prompt: MakeHuntPrompt;
  choose: Choose;
  /** For searches on shared plans: why the next agent can't be paid for. */
  broke?: (hunt: Hunt, pick: Pick, role: Job["role"]) => string | null;
  launch: (input: Launch, origin: DiveOrigin, projectosBox?: string | null, borrow?: string | null, workers?: string | null) => string;
  /** The pick for a role when the search borrows quota from a TokenShare entry; null when the entry is gone. */
  borrowPick?: (id: string, role: AnyRole) => Pick | null;
  now: () => number;
  onChange: () => void;
}

export function createHunter(parts: HunterParts) {
  const { library, shifts } = parts;
  const busy = new Map<string, Promise<void>>();

  function change(id: string, make: (hunt: Hunt) => Hunt): Hunt {
    const before = library.hunt(id);
    if (!before) throw new Error("That hunt isn't in the library.");
    const after = make(before);
    library.saveHunt(after);
    parts.onChange();
    return after;
  }
  const setJob = (id: string, shift: number, over: Partial<Job>) => change(id, (h) => ({ ...h, going: h.going.map((j) => (j.shift === shift ? { ...j, ...over } : j)) }));

  async function perform(id: string, job: Job, reopened: boolean): Promise<(hunt: Hunt) => Hunt> {
    const { shift, role } = job;
    const tag = `[dive:${id} role:${role} shift:${shift}]`;
    // Each agent gets its own folder, so it can't see what the others said.
    const dir = join(parts.divesDir, `${id}-${shift}`);
    const owner: Owner = { waitingOn: () => library.hunt(id)?.waitingOn ?? null, wait: (waitingOn) => void change(id, (h) => ({ ...h, waitingOn })) };
    const hunt = library.hunt(id)!;
    const usual = (hunt.borrow && parts.borrowPick?.(hunt.borrow, role)) || parts.choose(role, { budget: hunt.budget, harder: job.tries > 0, shares: hunt.shares, spent: hunt.cost?.usd });
    // Workers run on the flexrouter bucket this search picked; the judges stay on the strongest plans.
    const pick = hunt.workers && isWorkerRole(role) ? workerPick(hunt.workers, role) : usual;
    const why = !job.run && hunt.shares && pick.provider !== FLEXROUTER_PROVIDER ? parts.broke?.(hunt, pick, role) : null;
    if (why) return (h) => held(h, shift, why);
    try {
      let started = job.run;
      if (!started) {
        mkdirSync(dir, { recursive: true });
        const prompt = parts.prompt(hunt, job, { dir, tag, history: library.history() });
        started = await shifts.send(owner, { tag, prompt, title: `${hunt.name}: ${role}`, pick, threadId: null, maybeSent: reopened });
        setJob(id, shift, { run: { threadId: started.threadId, runId: started.runId } });
      }
      for (;;) {
        const { seen, why } = await shifts.finish(owner, started, tag, pick, (link) => library.hunt(id)!.link !== link && change(id, (h) => ({ ...h, link })));
        if (seen === "failed") return (h) => failed(h, shift, why);
        if (seen === "done") break;
        const asking = seen === "waiting";
        if (asking !== library.hunt(id)!.going.find((j) => j.shift === shift)?.asking) setJob(id, shift, { asking });
        await shifts.rest();
      }
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return (h) => failed(h, shift, why);
    }
    const said = readAnswer<unknown>(join(dir, "answer.json"), answers[role]);
    if ("bad" in said) return (h) => failed(h, shift, said.bad);
    const answer = { role, said: said.value } as Answer;
    const gap = gapIn(job, answer);
    return (h) => (gap ? failed(h, shift, gap) : finished(h, shift, answer));
  }

  function pump(id: string, reopened = false): void {
    for (const job of library.hunt(id)?.going ?? []) {
      const key = `${id} ${job.shift}`;
      if (busy.has(key)) continue;
      const done = perform(id, job, reopened)
        .then(async (settle) => {
          const { spent, cost } = await parts.count(id);
          busy.delete(key);
          change(id, (h) => settle({ ...h, spent: Math.max(spent, h.spent), cost: cost ?? h.cost }));
          promote(id);
          pump(id);
        })
        .catch((error) => {
          busy.delete(key);
          // Never retried by itself: a fault in the app would only spend more.
          change(id, (h) => ({ ...h, going: h.going.filter((j) => j.shift !== job.shift), stuck: [...h.stuck, { ...job, run: null, asking: false, tries: 2, feedback: `Something went wrong in the app: ${error instanceof Error ? error.message : error}` }] }));
        });
      busy.set(key, done);
    }
  }

  const divesOf = (id: string) => library.dives().filter((d) => d.huntId === id);
  function promote(id: string): void {
    const hunt = library.hunt(id);
    const borrow = hunt?.borrow ?? null;
    const workers = hunt?.workers ?? null;
    for (const paper of toPromote(hunt!, divesOf(id))) dive(id, paper.id, PROMOTED, true, undefined, null, borrow, workers);
  }
  function dive(id: string, item: string, budget: number, auto = false, shares?: Launch["shares"], projectosBox?: string | null, borrow?: string | null, workers?: string | null): string {
    const hunt = library.hunt(id);
    const found = hunt?.problems.find((p) => p.id === item) ?? hunt?.papers.find((p) => p.id === item && p.state === "suspect");
    if (!found) throw new Error("That one isn't on the board any more.");
    if (divesOf(id).some((d) => d.from === item)) throw new Error("That one is already launched.");
    const { source, ...input } = askOf(found);
    // A dig into a paper takes a quarter as much as the search was given.
    const dig = "verdict" in found || "url" in found ? hunt!.shares?.map((s) => ({ ...s, percent: s.percent / 4 })) : undefined;
    return parts.launch({ ...input, budget, shares: shares ?? dig }, { huntId: id, from: item, auto, source, guesses: "guesses" in found ? found.guesses : [] }, projectosBox ?? null, borrow ?? null, workers ?? null);
  }
  function press(id: string, make: (hunt: Hunt) => Hunt): void {
    change(id, make);
    pump(id);
  }

  return {
    start(input: StartHunt): string {
      const id = `h${parts.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      library.saveHunt(newHunt(id, startSchema.parse(input), parts.now()));
      parts.onChange();
      pump(id);
      return id;
    },
    more: (id: string) => press(id, more),
    stop: (id: string) => press(id, stop),
    retry: (id: string) => press(id, retry),
    fund: (id: string, tokens: number) => press(id, (h) => fund(h, tokens)),
    addShare: (id: string, percent: number) => press(id, (h) => addShare(h, percent)),
    /** Takes the tab away. Its dives and History stay. */
    close(id: string): void {
      if (library.hunt(id)?.going.length || divesOf(id).some((d) => !d.end)) throw new Error("Something in this hunt is still open. Stop or bury it first.");
      change(id, (h) => ({ ...h, closed: true }));
    },
    dive,
    resumeAll(): void {
      for (const hunt of library.hunts()) {
        promote(hunt.id);
        pump(hunt.id, true);
      }
    },
    /** Resolves once a hunt has nothing left to do. */
    async settled(id: string): Promise<void> {
      for (;;) {
        const mine = [...busy].filter(([key]) => key.startsWith(`${id} `));
        if (!mine.length) return;
        await Promise.all(mine.map(([, job]) => job));
      }
    },
  };
}
