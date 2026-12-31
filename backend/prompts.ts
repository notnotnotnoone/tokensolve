// Fills in the text files in prompts/, and reads back what the agents write.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { z } from "zod";
import { AT_ONCE, type Hunt, type Job } from "./hunt.ts";
import type { Dive, Role } from "./types.ts";

export const LEAN_VERSION = "4.37.1";

export interface PromptInfo {
  dir: string;
  shift: number;
  tag: string;
  history: Dive[];
  /** Command an agent can run to have its files checked. */
  checkCommand: string;
  /** Someone else led this before, in another thread. */
  takeover?: boolean;
}
export type MakePrompt = (role: Role | "writer", dive: Dive, info: PromptInfo) => string;

const ENDINGS = { solved: "solved", out_of_time: "ran out of time", hard_wall: "hard wall", beaten: "already solved by someone else", misread: "misread" };

const KINDS = { full: "a full solution", partial: "a partial step towards a bigger problem", disproof: "a disproof: show that a published claim is false" };

/** The paragraph that makes an agent report to ProjectOS with `hos`. Empty when there is no box. */
export function projectosNote(box: string | null | undefined, command = "hos"): string {
  const name = String(box ?? "").trim();
  if (!name) return "";
  return `\n\nProjectOS\nThis work reports to the ProjectOS box "${name}". After each major step, run this in a shell:\n  ${command || "hos"} update "${name}" --pct <0-100> "<what you did>" "<what is next>"\nKeep each line to 120 characters or fewer. ProjectOS shows the box moving on its map, and TokenSolve marks the box done when the work is finished.\n`;
}

const LAST_PIECE = `Look for last pieces: problems where nearly everything is already proved and one gap is left. For example, every case is done but one, a paper says its result "would follow if" something specific held, or only a limited number of cases remain. In "exact", say what is already proved, by whom, and the one thing missing. Check that the gap is really small, and not the hard part that everyone left behind.`;
const IMPACT = `Look for results working mathematicians would care about: questions that several papers ask, or that other results depend on. Worse odds are fine, but give each one a concrete reason it might give way now, such as a newer method nobody has tried on it. Leave out small leftover cases, and famous problems that have beaten everyone.`;
const LESSER_KNOWN = "Prefer lesser known problems with few serious tries over famous ones that beat everyone.";
/** What the Scout is told, for each step of the slider. */
const AIM_TEXT = [
  `${LAST_PIECE} ${LESSER_KNOWN}`,
  `About three in four should be last pieces, and the rest bigger.\n\n${LAST_PIECE} ${LESSER_KNOWN}`,
  `${LESSER_KNOWN} A partial step is as welcome as a full solve.`,
  `About three in four should be results that matter, and the rest easier.\n\n${IMPACT}`,
  IMPACT,
];

const pastOf = (past: Dive[], title: string) =>
  past.length ? `\n${title}\n${past.map((d) => `- ${d.name}: ${ENDINGS[d.end!]}. ${d.why}${d.reopen ? ` Worth another look if: ${d.reopen}` : ""}`).join("\n")}\n` : "";

function fill(folder: string, file: string, tag: string, values: Record<string, string>): string {
  const text = readFileSync(join(folder, `${file}.md`), "utf8").replace(/\r\n/g, "\n");
  // One pass, so a problem that happens to contain {{dir}} is left alone.
  return `${tag}\n${text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key])}`;
}

/** `hosCommand` says how an agent should call `hos` here (`hos`, or `node "<script>"`). */
export function loadPrompts(folder: string, hosCommand?: () => string): MakePrompt {
  return (role, dive, info) => {
    const file = role === "referee" ? (dive.phase === "checking_statement" ? "referee-statement" : "referee-proof") : role;
    // With shared plans the token figure is only a guess, so it never reads as used up.
    const left = Math.max(dive.shares ? 500_000 : 0, dive.budget - dive.spent);
    const past = info.history.filter((d) => d.id !== dive.id).slice(0, 20);
    const oracle = role === "lead" && dive.lifelineUsed && existsSync(join(info.dir, "oracle.md"));
    const values: Record<string, string> = {
      ask: dive.ask,
      means: dive.means,
      kind: KINDS[dive.kind],
      dir: info.dir,
      shift: String(info.shift),
      lean: LEAN_VERSION,
      tokens: left.toLocaleString("en-US"),
      last: left < Math.max(300_000, dive.budget * 0.15) ? "This is probably your last shift, so save anything worth keeping." : "",
      feedback: dive.feedback ? `Last time it was sent back:\n${dive.feedback}\n\n` : "",
      question: dive.reports.at(-1)?.question ?? dive.reports.at(-1)?.why ?? "What would you try?",
      lifeline: dive.lifelineUsed ? "The one lifeline is used, so this ends the attempt." : "You get one lifeline: a fresh expert answers your question.",
      oracle: oracle ? "\nThe Oracle answered your question. Read `oracle.md` first.\n" : "",
      takeover: info.takeover ? "Another Lead worked on this before you. Start with `notes.md` and `Proof.lean` in the folder below.\n\n" : "",
      history: pastOf(past, "Earlier problems, so nothing gets tried twice:"),
      source: dive.source || "The user typed it in.",
      check: `To check your Lean, run this in a shell:\n${info.checkCommand}\nLean isn't installed here, so it runs on another computer. It takes about 5 minutes and the free time is limited, so check several things at once.`,
    };
    return fill(folder, file, info.tag, values) + projectosNote(dive.projectosBox, hosCommand?.());
  };
}

export type MakeHuntPrompt = (hunt: Hunt, job: Job, info: Pick<PromptInfo, "dir" | "tag" | "history">) => string;

export function loadHuntPrompts(folder: string, hosCommand?: () => string): MakeHuntPrompt {
  return (hunt, job, info) => {
    const file = job.role === "scout" && hunt.kind === "deep" ? "scout-papers" : job.role;
    const problems = hunt.problems.filter((p) => job.about.includes(p.id));
    const papers = hunt.papers.filter((p) => job.about.includes(p.id));
    const have = [...hunt.problems.map((p) => p.name), ...hunt.papers.map((p) => p.url)];
    return fill(folder, file, info.tag, {
      ask: hunt.ask || "Anything good. Pick the area yourself.",
      dir: info.dir,
      aim: AIM_TEXT[hunt.aim],
      size: String(hunt.size),
      // Others may be running at the same time, on the same budget.
      tokens: Math.max(hunt.shares ? 500_000 : 100_000, Math.round((hunt.budget - hunt.spent) / (job.role === "scout" || job.role === "field" ? 2 : AT_ONCE))).toLocaleString("en-US"),
      feedback: job.feedback ? `Last time it was sent back:\n${job.feedback}\n\n` : "",
      history: pastOf(info.history.slice(0, 40), "Already tried. Leave these out, unless what would reopen one has really happened:"),
      have: have.length ? `\nAlready found, so leave these out:\n${have.map((h) => `- ${h}`).join("\n")}\n` : "",
      problems: problems.map((p) => `### ${p.id}: ${p.name} (${KINDS[p.kind]})\n${p.ask}\n\n${p.exact}\n\nFailed tries known: ${p.tries}. Source: ${p.source}`).join("\n\n"),
      papers: papers.map((p) => `- ${p.id}: ${p.title}\n  ${p.url}${p.finding ? `\n  Suspected mistake: ${p.finding}\n  ${p.exact}` : ""}`).join("\n"),
    }) + projectosNote(hunt.projectosBox, hosCommand?.());
  };
}

/** Reads a file an agent wrote. Anything wrong comes back as words the agent can act on. */
export function readAnswer<T>(path: string, schema: z.ZodType<T>): { value: T } | { bad: string } {
  const name = path.split(/[\\/]/).at(-1);
  if (!existsSync(path)) return { bad: `${name} is missing.` };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));
  } catch {
    return { bad: `${name} isn't valid JSON.` };
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { value: parsed.data };
  return { bad: `${name} has a problem: ${parsed.error.issues.map((i) => `"${i.path.join(".")}" ${i.message}`).join("; ")}` };
}
