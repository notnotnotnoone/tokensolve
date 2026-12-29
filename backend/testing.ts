// Stand-ins for T3, the agents and Lean. Used by the tests and by the app's demo mode.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Lean, ProofCheck, Verdict } from "./lean.ts";
import type { Pick } from "./models.ts";
import { T3Error, type Seen, type T3 } from "./t3.ts";
import type { AnyRole, Report } from "./types.ts";

const DIVE = /\[dive:(\S+) role:(\S+) shift:(\d+)\]/;

export const report = (over: Partial<Report> = {}): Report => ({ now: "Trying small cases", ideas: [], pieces: [], question: null, state: "working", why: "", reopen: null, ...over });

export interface Script {
  translator?: { means: string; solved: boolean; why: string };
  /** One per Lead shift. The last one repeats. */
  lead?: (Partial<Report> | "silent")[];
  referee?: { agrees: boolean; why: string }[];
  tokensPerShift?: number;
}

export function fakeWorld(divesDir: string, script: (diveId: string) => Script, { looks = 1, answer }: { looks?: number; answer?: (role: AnyRole, id: string, shift: number, prompt: string) => unknown } = {}) {
  const threads: { threadId: string; tags: { tag: string; runId: string }[] }[] = [];
  const spent = new Map<string, number>();
  const counts = new Map<string, number>();
  const pending = new Map<string, number>();
  const cut = new Set<string>();
  const world = {
    begun: [] as { role: AnyRole; prompt: string; threadId: string; pick: Pick }[],
    /** Set these to make T3 misbehave. */
    closed: 0,
    loseNextAnswer: false,
    asking: false,
    /** Runs that get cut off by the plan's limit before doing anything. */
    limited: 0,
    leftovers: 0,
    /** Model switches asked for on threads that were already going. */
    configured: [] as { threadId: string; pick: Pick }[],
  };

  const nth = (key: string) => {
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    return n;
  };
  const pick = <T>(list: T[], n: number) => list[Math.min(n, list.length - 1)];

  function act(id: string, role: AnyRole, shift: number, prompt: string): void {
    if (role === "writer" || id.startsWith("h")) {
      spent.set(id, (spent.get(id) ?? 0) + 100_000);
      const said = answer?.(role, id, shift, prompt);
      if (said !== undefined) writeFileSync(join(divesDir, role === "writer" ? `${id}-credit` : `${id}-${shift}`, "answer.json"), JSON.stringify(said));
      return;
    }
    const plan = script(id);
    const dir = join(divesDir, id);
    spent.set(id, (spent.get(id) ?? 0) + (plan.tokensPerShift ?? 100_000));
    const write = (name: string, value: unknown, where = dir) => writeFileSync(join(where, name), typeof value === "string" ? value : JSON.stringify(value));
    if (role === "translator") {
      write("Statement.lean", "def Dive.Target : Prop := True\n");
      write("statement.json", plan.translator ?? { means: "The first n odd numbers add up to n squared.", solved: false, why: "" });
    }
    if (role === "referee") write("referee.json", pick(plan.referee ?? [{ agrees: true, why: "It says the same thing." }], nth(`${id} referee`)), join(divesDir, `${id}-referee`));
    if (role === "oracle") write("oracle.md", "Try induction.");
    if (role === "lead") {
      const turn = nth(`${id} lead`);
      const step = pick(plan.lead ?? [{ state: "done" }], turn);
      write("Proof.lean", `import Statement\n-- turn ${turn + 1} ${step === "silent" ? step : step.state}\n`);
      if (step !== "silent") write(`shift-${shift}.json`, report(step));
    }
  }

  const awake = () => {
    if (world.closed > 0) {
      world.closed--;
      throw new T3Error("not_running", "T3 Code isn't open.");
    }
  };
  const t3: T3 = {
    async ensureProject() {
      awake();
    },
    async configure(threadId, pick) {
      awake();
      world.configured.push({ threadId, pick });
    },
    async begin({ threadId, prompt, pick }) {
      awake();
      const [tag, id, role, shift] = DIVE.exec(prompt)!;
      const thread = threads.find((t) => t.threadId === threadId) ?? { threadId: `t${threads.length + 1}`, tags: [] };
      if (!threads.includes(thread)) threads.push(thread);
      const runId = `r${world.begun.length + 1}`;
      thread.tags.push({ tag, runId });
      world.begun.push({ role: role as AnyRole, prompt, threadId: thread.threadId, pick });
      pending.set(runId, looks);
      if (world.limited > 0) {
        world.limited--;
        cut.add(thread.threadId);
        return { threadId: thread.threadId, runId };
      }
      cut.delete(thread.threadId);
      act(id, role as AnyRole, Number(shift), prompt);
      if (world.loseNextAnswer) {
        world.loseNextAnswer = false;
        throw new T3Error("failed", "It took too long to answer.");
      }
      return { threadId: thread.threadId, runId };
    },
    async look({ threadId, runId }) {
      awake();
      const answer = (seen: Seen) => ({ seen, link: null, why: "" });
      if (cut.has(threadId)) return answer("limit");
      if (world.asking) return answer("waiting");
      const left = pending.get(runId) ?? 0;
      if (left > 0) {
        pending.set(runId, left - 1);
        return answer("running");
      }
      if (world.leftovers > 0) {
        world.leftovers--;
        return answer("running");
      }
      return answer("done");
    },
    async findByTag(_dir, tag) {
      awake();
      for (const t of threads) for (const sent of t.tags) if (sent.tag === tag) return { threadId: t.threadId, runId: sent.runId };
      return null;
    },
  };
  return { ...{ t3 }, world, spend: (id: string, more: number) => spent.set(id, (spent.get(id) ?? 0) + more), count: async (id: string) => ({ spent: spent.get(id) ?? 0 }) };
}

export function fakeLean(proofs: ((pieces: string[]) => ProofCheck)[] = [], statement: Verdict = { ok: true }): Lean & { checked: number } {
  const lean = {
    checked: 0,
    async checkStatement() {
      return statement;
    },
    async checkProof(_statement: string, _proof: string, pieces: string[]) {
      const make = proofs[Math.min(lean.checked++, proofs.length - 1)] ?? accept;
      return make(pieces);
    },
  };
  return lean;
}

export const accept = (pieces: string[]): ProofCheck => ({ main: { ok: true }, pieces: Object.fromEntries(pieces.map((p) => [p, { ok: true }])) });
export const gap =
  (done: number) =>
  (pieces: string[]): ProofCheck => ({
    main: { ok: false, kind: "rejected", why: "Dive.main still has a gap (sorry)" },
    pieces: Object.fromEntries(pieces.map((p, i) => [p, i < done ? { ok: true } : { ok: false, kind: "rejected", why: "gap" }])),
  });
