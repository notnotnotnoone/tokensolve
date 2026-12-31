// Carries out what the engine decides, one step at a time, saving before and after each.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { next, type Event } from "./engine.ts";
import { isWorkerRole, workerPick } from "./flexrouter.ts";
import type { Lean } from "./lean.ts";
import type { Library } from "./library.ts";
import { samePick, type Choose, type Pick } from "./models.ts";
import { readAnswer, type MakePrompt } from "./prompts.ts";
import type { Owner, Shifts } from "./shifts.ts";
import type { Started } from "./t3.ts";
import { launchSchema, newDive, reportSchema, type Action, type AnyRole, type Dive, type DiveOrigin, type Launch, type Role } from "./types.ts";

/** What a dive or hunt has used: budget tokens, and the same in dollars when prices are known. */
export type Count = (id: string) => Promise<{ spent: number; cost?: Dive["cost"] }>;

export interface RunnerParts {
  library: Library;
  divesDir: string;
  shifts: Shifts;
  lean: Lean;
  count: Count;
  prompt: MakePrompt;
  choose: Choose;
  /** For dives on shared plans: why the next run can't be paid for. */
  broke?: (dive: Dive, pick: Pick, role: Role) => string | null;
  checkCommand: (dir: string) => string;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  onChange: () => void;
  /** Called once when a dive ends, so a ProjectOS box can be marked done. */
  projectosEnd?: (dive: Dive) => void;
  /** The pick for a role when the dive borrows quota from a TokenShare entry; null when the entry is gone. */
  borrowPick?: (id: string, role: AnyRole) => Pick | null;
}

const RECOUNT_MS = 10 * 60_000;

const translatedSchema = z.object({ means: z.string().min(1), solved: z.boolean(), why: z.string() });
const refereeSchema = z.object({ agrees: z.boolean(), why: z.string() });

export type Runner = ReturnType<typeof createRunner>;

export function createRunner(parts: RunnerParts) {
  const { library, shifts, lean } = parts;
  const working = new Map<string, Promise<void>>();

  function change(id: string, make: (dive: Dive) => Dive): Dive {
    const before = library.get(id);
    if (!before) throw new Error("That problem isn't in the library.");
    let after = make(before);
    if (after.end && !after.endedAt) after = { ...after, endedAt: parts.now() };
    library.save(after);
    parts.onChange();
    // One call when the dive ends this way for the first time.
    if (!before.end && after.end && after.projectosBox) parts.projectosEnd?.(after);
    return after;
  }
  const apply = (id: string, event: Event) => change(id, (dive) => ({ ...next(dive, event), run: null }));

  const folder = (id: string) => join(parts.divesDir, id);
  /** The Referee works apart, so it never sees how the result was made. */
  const refereeFolder = (id: string) => join(parts.divesDir, `${id}-referee`);

  const ownerOf = (id: string): Owner => ({ waitingOn: () => library.get(id)?.waitingOn ?? null, wait: (waitingOn) => void change(id, (d) => ({ ...d, waitingOn })) });

  function prepare(dive: Dive, role: Role): string {
    const dir = role === "referee" ? refereeFolder(dive.id) : folder(dive.id);
    mkdirSync(dir, { recursive: true });
    // Answers from an earlier try must not be mistaken for new ones.
    if (role === "referee") rmSync(join(dir, "referee.json"), { force: true });
    if (role === "translator") for (const f of ["statement.json", "Statement.lean"]) rmSync(join(dir, f), { force: true });
    if (role === "oracle") rmSync(join(dir, "oracle.md"), { force: true });
    if (dive.statement && role !== "translator") writeFileSync(join(dir, "Statement.lean"), dive.statement);
    return dir;
  }

  /** The Lead only moves up after the lifeline. Swapping it for every slip would throw away what it knows. */
  const pickFor = (dive: Dive, role: Role) => {
    // Workers run on the flexrouter bucket this dive picked; the judges stay on the strongest plans.
    if (dive.workers && isWorkerRole(role)) return workerPick(dive.workers, role);
    return (
      (dive.borrow && parts.borrowPick?.(dive.borrow, role)) ||
      parts.choose(role, { budget: dive.budget, harder: role === "lead" ? dive.lifelineUsed : dive.retries + dive.refusals > 0, shares: dive.shares, spent: dive.cost?.usd, leadPick: dive.leadPick })
    );
  };

  async function sendShift(id: string, role: Role): Promise<Started> {
    let dive = library.get(id)!;
    const reopened = dive.run !== null;
    if (dive.run?.threadId && dive.run.runId) return { threadId: dive.run.threadId, runId: dive.run.runId };
    if (!dive.run) {
      const shift = dive.shift + 1;
      const pick = pickFor(dive, role);
      dive = change(id, (d) => ({ ...d, shift, run: { role, shift, tag: `[dive:${id} role:${role} shift:${shift}]`, threadId: null, runId: null, pick } }));
      prepare(dive, role);
    }
    const run = dive.run!;
    const pick = run.pick ?? pickFor(dive, role);
    // The Lead keeps its thread. When the pick changes, T3 switches that thread's model in place.
    // A thread stays with one provider, so a Lead from another starts a new one.
    const thread = role === "lead" && (!dive.leadPick || dive.leadPick.provider === pick.provider) ? dive.leadThread : null;
    if (role === "lead" && thread && !(dive.leadPick && samePick(dive.leadPick, pick))) await shifts.configure(ownerOf(id), thread, pick);
    const dir = role === "referee" ? refereeFolder(id) : folder(id);
    const prompt = parts.prompt(role, dive, { dir, shift: run.shift, tag: run.tag, history: library.history(), checkCommand: parts.checkCommand(dir) });
    const started = await shifts.send(ownerOf(id), {
      tag: run.tag,
      prompt,
      title: `${dive.name}: ${role}`,
      pick,
      threadId: thread,
      maybeSent: reopened,
    });
    change(id, (d) => ({ ...d, run: { ...run, ...started }, ...(role === "lead" ? { leadThread: started.threadId, leadPick: pick } : {}) }));
    return started;
  }

  async function shiftDone(id: string, role: Role): Promise<Event> {
    const dive = library.get(id)!;
    // A run already sent is watched to its end, paid for or not.
    const why = !dive.run && dive.shares && parts.broke?.(dive, pickFor(dive, role), role);
    if (why) return { type: "broke", why };
    let started: Started;
    try {
      started = await sendShift(id, role);
      const { seen, why } = await shifts.finish(ownerOf(id), started, library.get(id)!.run!.tag, library.get(id)!.run!.pick ?? pickFor(library.get(id)!, role), (link) => library.get(id)!.link !== link && change(id, (d) => ({ ...d, link })));
      if (seen === "waiting") return { type: "waiting", role };
      if (seen === "failed") return await counted(id, { type: "bad_report", role, why });
    } catch (error) {
      return await counted(id, { type: "bad_report", role, why: error instanceof Error ? error.message : String(error) });
    }
    return counted(id, answer(id, role));
  }

  async function counted(id: string, event: Event): Promise<Event> {
    await recount(id);
    return event;
  }

  async function recount(id: string): Promise<void> {
    const { spent, cost = null } = await parts.count(id);
    change(id, (d) => (spent > d.spent ? { ...d, spent, cost } : d));
  }

  function answer(id: string, role: Role): Event {
    const dive = library.get(id)!;
    const bad = (why: string): Event => ({ type: "bad_report", role, why });
    if (role === "translator") {
      const said = readAnswer(join(folder(id), "statement.json"), translatedSchema);
      if ("bad" in said) return bad(said.bad);
      if (!said.value.solved && !existsSync(join(folder(id), "Statement.lean"))) return bad("Statement.lean is missing.");
      return { type: "translated", ...said.value };
    }
    if (role === "referee") {
      const said = readAnswer(join(refereeFolder(id), "referee.json"), refereeSchema);
      return "bad" in said ? bad(said.bad) : { type: "referee", ...said.value };
    }
    if (role === "oracle") return existsSync(join(folder(id), "oracle.md")) ? { type: "oracle_done" } : bad("oracle.md is missing.");
    const said = readAnswer(join(folder(id), `shift-${dive.run!.shift}.json`), reportSchema);
    return "bad" in said ? bad(said.bad) : { type: "shift_done", report: said.value };
  }

  async function perform(id: string, todo: Action): Promise<Event> {
    const dive = library.get(id)!;
    switch (todo.type) {
      case "send":
      case "watch":
        return shiftDone(id, todo.role);
      case "check_statement": {
        const source = readFileSync(join(folder(id), "Statement.lean"), "utf8");
        return { type: "statement", source, verdict: await lean.checkStatement(source) };
      }
      case "check_proof": {
        const path = join(folder(id), "Proof.lean");
        if (!existsSync(path)) return { type: "checked", result: { main: { ok: false, kind: "rejected", why: "Proof.lean is missing." }, pieces: {} } };
        // The checked copy is kept, so what won is exactly what you see afterwards.
        copyFileSync(path, join(folder(id), "Checked.lean"));
        const proof = readFileSync(join(folder(id), "Checked.lean"), "utf8");
        return { type: "checked", result: await lean.checkProof(dive.statement!, proof, dive.pieces.map((p) => p.name)) };
      }
    }
  }

  function drive(id: string): void {
    if (working.has(id)) return;
    const job = (async () => {
      for (let todo = library.get(id)?.todo; todo; todo = library.get(id)?.todo) {
        const event = await perform(id, todo);
        // A question leaves the run going, so keep hold of it.
        if (event.type === "waiting") change(id, (d) => next(d, event));
        else apply(id, event);
      }
    })()
      .catch((error) => {
        const why = `Something went wrong in the app: ${error instanceof Error ? error.message : error}`;
        change(id, (d) => ({ ...d, phase: "needs_you", later: d.todo ? { phase: d.phase, todo: d.todo } : d.later, todo: null, why }));
      })
      .finally(() => {
        working.delete(id);
        // An agent can wake itself up and spend a little more after it's done.
        void parts.sleep(RECOUNT_MS).then(() => recount(id)).catch(() => {});
        if (library.get(id)?.todo) drive(id);
      });
    working.set(id, job);
  }

  function press(id: string, event: Event): void {
    change(id, (dive) => next(dive, event));
    if (library.get(id)?.todo) drive(id);
  }

  return {
    launch(input: Launch, origin?: DiveOrigin, projectosBox?: string | null, borrow?: string | null, workers?: string | null): string {
      const checked = launchSchema.parse(input);
      const id = `${parts.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      library.save({ ...newDive(id, checked, parts.now(), origin), projectosBox: projectosBox ?? null, borrow: borrow ?? null, workers: workers ?? null });
      parts.onChange();
      drive(id);
      return id;
    },
    stop: (id: string) => press(id, { type: "stop" }),
    fund: (id: string, tokens: number) => press(id, { type: "fund", tokens }),
    addShare: (id: string, percent: number) => press(id, { type: "add_share", percent }),
    bury: (id: string) => press(id, { type: "bury" }),
    retry: (id: string) => press(id, { type: "retry" }),
    resumeAll(): void {
      for (const dive of library.dives()) if (dive.todo) drive(dive.id);
    },
    /** Resolves once a dive has nothing left to do. */
    async settled(id: string): Promise<void> {
      while (working.has(id)) await working.get(id);
    },
  };
}
