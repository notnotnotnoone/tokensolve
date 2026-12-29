// The app's words for each state.
import { phaseOf, type Hunt } from "../../backend/hunt.ts";
import type { Dive, End } from "../../backend/types.ts";

export const ENDINGS: Record<End, string> = { solved: "Solved", out_of_time: "Out of time", hard_wall: "Hard wall", beaten: "Beaten to it", misread: "Misread" };
export const KINDS: Record<Dive["kind"], string> = { full: "Full solve", partial: "Partial step", disproof: "Disproof" };

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the page";
  }
}

/** File names mean something to the agent, not to you. */
export const plainly = (why: string): string =>
  / is missing\.$|isn't valid JSON| has a problem: |^answer\.json/.test(why) ? "The agent finished twice without handing in proper work. Open it in T3 to see what happened, or try again." : why;

export const needsYou = (dive: Dive): boolean => dive.phase === "parked" || dive.phase === "needs_you";

export function huntNeeds(hunt: Hunt): string | null {
  if (hunt.going.some((j) => j.asking)) return "An agent asked a question. Answer it in T3 Code, and it carries on.";
  const phase = phaseOf(hunt);
  if (phase === "parked") return hunt.stopping ? "You stopped the search." : (hunt.held ?? "The search budget ran out.");
  return phase === "needs_you" ? plainly(hunt.stuck[0].feedback ?? "") : null;
}

export function huntStatus(hunt: Hunt, dives: Dive[]): string {
  if (hunt.waitingOn) return hunt.waitingOn;
  const running = dives.filter((d) => d.todo).length;
  const on = hunt.problems.filter((p) => !p.gone && !dives.some((d) => d.from === p.id)).length;
  const read = hunt.papers.filter((p) => p.state === "read" || p.state === "suspect").length;
  let status = `${on} ${on === 1 ? "proposal" : "proposals"}`;
  if (hunt.kind === "sweep") status = `${read} of ${hunt.papers.length || hunt.size} papers`;
  else if (!hunt.problems.length && hunt.going.length) status = "Looking for problems";
  return running ? `${status}, ${running} running` : status;
}

export function phaseText(dive: Dive): string {
  switch (dive.phase) {
    case "translating":
      return dive.todo?.type === "check_statement" ? "Lean is reading the problem" : "Writing the problem in Lean";
    case "checking_statement":
      return "Checking it means what you asked";
    case "working":
      return dive.todo?.type === "check_proof" ? "Lean is checking the proof" : (dive.reports.at(-1)?.now ?? "Reading what others tried");
    case "asking_oracle":
      return "Asking the Oracle for help";
    case "refereeing":
      return "The Referee is checking the result";
    case "parked":
      return "Parked";
    case "needs_you":
      return "Waiting for you";
    case "ended":
      return ENDINGS[dive.end!];
  }
}

export const PLAN_NAMES: Record<string, string> = { claude: "Claude", google: "Gemini", opencode: "OpenCode", other: "other plans" };

/** "30% of Claude". */
export const shareText = (shares: NonNullable<Dive["shares"]>): string => shares.map((s) => `${Math.round(s.percent * 10) / 10}% of ${PLAN_NAMES[s.tool]}`).join(" and ");

/** "$3.10 on Claude, $0.40 on OpenCode". Empty when nothing has been priced. */
export function workText(cost: Dive["cost"]): string {
  const parts = Object.entries(cost?.usd ?? {}).filter(([, usd]) => usd > 0);
  if (!parts.length) return "";
  const text = parts.map(([plan, usd]) => `$${usd.toFixed(2)} on ${PLAN_NAMES[plan] ?? plan}`).join(", ");
  return cost!.unpriced.length ? `${text}, not counting models with no price` : text;
}
