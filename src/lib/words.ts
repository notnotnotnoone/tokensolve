// The app's words for each state.
import type { Dive, End } from "../../backend/types.ts";

export const ENDINGS: Record<End, string> = { solved: "Solved", out_of_time: "Out of time", hard_wall: "Hard wall", beaten: "Beaten to it", misread: "Misread" };

/** File names mean something to the agent, not to you. */
export const whyText = (dive: Dive): string => (dive.phase === "needs_you" && dive.why.endsWith(" is missing.") ? "The agent finished twice without handing in its work. Open it in T3 to see what happened, or try again." : dive.why);

export function phaseText(dive: Dive): string {
  const checking = dive.todo?.type === "check_proof";
  switch (dive.phase) {
    case "translating":
      return dive.todo?.type === "check_statement" ? "Lean is reading the problem" : "Writing the problem in Lean";
    case "checking_statement":
      return "Checking it means what you asked";
    case "working":
      return checking ? "Lean is checking the proof" : (dive.reports.at(-1)?.now ?? "Reading what others tried");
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
