// Decides what happens next. No files, clocks or commands in here.
import type { ProofCheck, Verdict } from "./lean.ts";
import type { Action, Dive, End, Phase, Report, Role } from "./types.ts";

export type Event =
  | { type: "stop" }
  | { type: "fund"; tokens: number }
  | { type: "add_share"; percent: number }
  /** The shares can't pay for the next run. */
  | { type: "broke"; why: string }
  | { type: "bury" }
  | { type: "retry" }
  | { type: "translated"; solved: boolean; why: string; means: string }
  | { type: "statement"; source: string; verdict: Verdict }
  | { type: "shift_done"; report: Report }
  | { type: "checked"; result: ProofCheck }
  | { type: "oracle_done" }
  | { type: "referee"; agrees: boolean; why: string }
  | { type: "bad_report"; role: Role; why: string }
  | { type: "waiting"; role: Role };

const send = (role: Role): Action => ({ type: "send", role });

/** Do something that costs tokens, unless you pressed Stop or the budget is gone. */
function spend(dive: Dive, phase: Phase, todo: Action): Dive {
  if (dive.stopping || (!dive.shares && dive.spent >= dive.budget)) {
    const why = dive.stopping ? "You stopped it." : "The budget ran out.";
    return { ...dive, phase: "parked", todo: null, later: { phase, todo }, stopping: false, why };
  }
  return { ...dive, phase, todo };
}

const needsYou = (dive: Dive, why: string, todo: Action): Dive => ({ ...dive, phase: "needs_you", todo: null, later: { phase: dive.phase, todo }, retries: 0, refusals: 0, why });
const finish = (dive: Dive, end: End, why: string, reopen: string | null = null): Dive => ({ ...dive, phase: "ended", todo: null, later: null, stopping: false, end, why, reopen });

/** One more go, told what went wrong. After that it's your call. */
function again(dive: Dive, why: string, todo: Action): Dive {
  if (dive.retries >= 1) return needsYou(dive, why, todo);
  return spend({ ...dive, retries: dive.retries + 1, feedback: why }, dive.phase, todo);
}

export function next(dive: Dive, event: Event): Dive {
  switch (event.type) {
    case "stop":
      return dive.todo ? { ...dive, stopping: true } : dive;

    case "fund":
      if (dive.phase !== "parked" || !dive.later || !(event.tokens > 0)) return dive;
      return { ...dive, budget: Math.max(dive.budget, dive.spent) + event.tokens, ...dive.later, later: null, why: "" };

    case "add_share": {
      if (dive.phase !== "parked" || !dive.later || !dive.shares || !(event.percent > 0)) return dive;
      const shares = dive.shares.map((s) => ({ ...s, percent: s.percent + event.percent }));
      const grown = shares.reduce((n, s) => n + s.percent, 0) / dive.shares.reduce((n, s) => n + s.percent, 0);
      return { ...dive, shares, budget: Math.round(dive.budget * grown), ...dive.later, later: null, why: "" };
    }

    case "broke":
      return dive.todo ? { ...dive, phase: "parked", todo: null, later: { phase: dive.phase, todo: dive.todo }, why: event.why } : dive;

    case "retry":
      if (dive.phase !== "needs_you" || !dive.later) return dive;
      return spend({ ...dive, stopping: false, later: null, why: "" }, dive.later.phase, dive.later.todo);

    case "bury":
      return dive.phase === "parked" || dive.phase === "needs_you" ? finish(dive, "out_of_time", "Buried by you.") : dive;

    case "translated":
      if (event.solved) return finish(dive, "beaten", event.why);
      return { ...dive, means: event.means, todo: { type: "check_statement" } };

    case "statement":
      if (event.verdict.ok) return spend({ ...dive, statement: event.source, retries: 0, feedback: null }, "checking_statement", send("referee"));
      if (event.verdict.kind === "unchecked") return dive.retries >= 1 ? needsYou(dive, event.verdict.why, { type: "check_statement" }) : { ...dive, retries: dive.retries + 1, todo: { type: "check_statement" } };
      return again(dive, event.verdict.why, send("translator"));

    case "shift_done": {
      const { report } = event;
      const known = new Map(dive.pieces.map((p) => [p.name, p.accepted]));
      const now: Dive = {
        ...dive,
        reports: [...dive.reports, report],
        pieces: [...new Set(report.pieces)].map((name) => ({ name, accepted: known.get(name) ?? false })),
        retries: 0,
        feedback: null,
      };
      if (report.state === "hard_wall" || report.state === "beaten" || report.state === "misread") return finish(now, report.state, report.why, report.reopen);
      if (report.state === "stuck") {
        if (dive.lifelineUsed) return finish(now, "hard_wall", report.why, report.reopen);
        return spend(now, "asking_oracle", send("oracle"));
      }
      // Checks take minutes, so skip one when there's nothing new to look at.
      if (report.state === "working" && !report.pieces.length) return spend(now, "working", send("lead"));
      return { ...now, todo: { type: "check_proof" } };
    }

    case "checked": {
      const { main, pieces } = event.result;
      // A file that doesn't compile says nothing about the pieces, so the last real answer stands.
      const now = { ...dive, pieces: dive.pieces.map((p) => (pieces[p.name] ? { ...p, accepted: pieces[p.name].ok } : p)) };
      // Checking a finished proof is worth going slightly over budget.
      if (main.ok) return { ...now, phase: "refereeing", todo: send("referee"), retries: 0, feedback: null };
      const finished = dive.reports.at(-1)?.state === "done";
      if (main.kind === "unchecked" && !/time or memory/.test(main.why) && finished) {
        if (dive.retries >= 1) return needsYou(now, main.why, { type: "check_proof" });
        return { ...now, retries: dive.retries + 1, todo: { type: "check_proof" } };
      }
      const told = main.kind === "unchecked" ? `The proof wasn't checked. ${main.why}` : main.why;
      return spend({ ...now, retries: 0, feedback: told }, "working", send("lead"));
    }

    case "oracle_done":
      return spend({ ...dive, lifelineUsed: true, retries: 0 }, "working", send("lead"));

    case "referee": {
      if (dive.phase === "checking_statement") {
        if (event.agrees) return spend({ ...dive, retries: 0, refusals: 0, feedback: null }, "working", send("lead"));
        if (dive.refusals >= 1) return needsYou({ ...dive, statement: null, phase: "translating" }, event.why, send("translator"));
        return spend({ ...dive, statement: null, refusals: 1, retries: 0, feedback: event.why }, "translating", send("translator"));
      }
      if (event.agrees) {
        const summary = `${dive.kind === "partial" ? "Partial step: " : ""}${dive.means}`;
        return { ...finish(dive, "solved", event.why), summary };
      }
      const back: Dive = { ...dive, retries: 0, feedback: `The Referee didn't accept the result. ${event.why}` };
      if (dive.refusals >= 1) return needsYou({ ...back, phase: "working" }, event.why, send("lead"));
      return spend({ ...back, refusals: 1 }, "working", send("lead"));
    }

    case "bad_report":
      return again(dive, event.why, send(event.role));

    case "waiting":
      return needsYou(dive, "The agent asked a question. Answer it in T3 Code, then press Try again.", { type: "watch", role: event.role });
  }
}
