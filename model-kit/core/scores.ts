// How good each model is, copied from the public charts on Artificial Analysis (https://artificialanalysis.ai).
// Credit them wherever these are shown. No files or commands in here.
import { AVERAGED } from "./averaged.ts";
import { EFFORTS, type Effort } from "./models.ts";

export const SCORES_COPIED = "2026-12-28";

/**
 * General: Intelligence Index v5.1.1. Research: CritPt v2, research-level physics, the closest they have to proofs.
 * Null when the chart doesn't list one.
 */
type Score = [general: number | null, research: number | null];

/** Keys are T3's model names, without the "opencode-go/" part. Models listed without an effort are under max. */
export const SCORES: Record<string, Partial<Record<Effort, Score>>> = {
  "claude-fable-5-2": { low: [51, 76.3], medium: [54, 77.7], high: [58, 83.7], xhigh: [59, 84.9], max: [62, 86.3] },
  "claude-fable-5-1": { low: [null, 67.1], medium: [null, 73.4], high: [null, 77.7], xhigh: [null, 76.6], max: [null, 72.9] },
  "claude-opus-5-6": { low: [59, 83.4], medium: [59, 83.7], high: [61, 82.6], xhigh: [62, 84.9], max: [65, 83.1] },
  "claude-opus-5-5": { low: [32, 58.3], medium: [45, 72.3], high: [48, 76], xhigh: [54, 81.4], max: [55, 81.7] },
  "claude-opus-5": { max: [null, 71.4] },
  "claude-sonnet-5-6": { low: [46, 73.7], medium: [49, 74.9], high: [54, 78.3], xhigh: [57, 78.6], max: [59, 80.6] },
  "claude-sonnet-5-5": { low: [23, 45.1], medium: [28, 52.3], high: [38, 70], xhigh: [46, 75.1], max: [52, 75.7] },
  "claude-haiku-5-5": { low: [17, 38.9], medium: [22, 52.3], high: [26, 62.6], xhigh: [31, 66.3], max: [34, 64] },
  "gemini-4-neon": { low: [39, 78], medium: [51, 78], high: [57, 76.6], xhigh: [59, 77.4] },
  "gemini-4-carbon": { low: [50, 79.7], medium: [53, 82.3], high: [55, 82.3] },
  "gemini-helium": { low: [25, 74], medium: [40, 78.6], high: [50, 79.1], xhigh: [55, 78.9] },
  "gemini-4-hydrogen": { low: [22, 66], medium: [36, 77.7], high: [47, 78], xhigh: [51, 80.6] },
  "gemini-4-argon": { medium: [null, 71.7], high: [null, 72.9] },
  "deepseek-v4.1-flash": { low: [35, 64.3], high: [37, 66.3], max: [40, 66.3] },
  "glm-5.4": { low: [27, 66.6], high: [null, 68.3], max: [37, 70] },
  "glm-5.3": { low: [null, 45.7], max: [null, 57.4] },
  "glm-5.3-flash": { max: [26, 46.3] },
  "gpt-6-luna": { low: [9, 19.7], medium: [16, 47.1], high: [19, 53.4], xhigh: [21, 59.1], max: [24, 65.1] },
  "gpt-5.6-luna": { max: [null, 56.3] },
  "grok-4.7": { low: [28, 62.3], high: [34, 55.7], xhigh: [34, 51.4] },
  "kimi-k3": { low: [null, 13.7], max: [null, 62] },
  "kimi-k3.1-pro": { max: [43, 62.6] },
  "kimi-k3.2-flash": { low: [28, null], medium: [33, null], high: [39, null], xhigh: [41, null], max: [44, 58.9] },
  "minimax-m4": { low: [38, 58], medium: [null, 63.4], high: [null, 61.1], xhigh: [null, 62.3], max: [43, 68.9] },
  "minimax-m3.1-flash": { max: [null, 51.4] },
  "minimax-m3": { max: [null, 45.4] },
  "muse-ember-1.1": { high: [34, null], xhigh: [36, null], max: [37, 68] },
  "qwen4-max": { max: [39, 66] },
  "step-5": { max: [37, 67.1] },
  "subq-savant-1.5": { max: [38, null] },
  hy4: { max: [32, 59.7] },
  "mimo-v2.6-pro": { max: [27, 56.9] },
  "mimo-v2.6-flash": { max: [null, 50.3] },
};

// The charts list these under a slightly different name, or only their sibling. Always an estimate.
const NEARBY: Record<string, Partial<Record<Effort, Score>>> = {
  "hy4-flash": { max: [22, 52.3] },
  "qwen3.8-flash": { max: [null, 45.7] },
  "beam-contributor": { max: [15, 40] },
};
const SIBLING: Record<string, string> = {
  "subq-savant-1.4": "subq-savant-1.5",
  "glm-5.3-fast": "glm-5.3",
  "kimi-k3.1-pro-fast": "kimi-k3.1-pro",
  "deepseek-v4.1-flash-fast": "deepseek-v4.1-flash",
  "gemini-pro-orchestrator-neon": "gemini-4-neon",
  "gemini-pro-orchestrator": "gemini-4-carbon",
};

const GENERAL = 0;
const RESEARCH = 1;

/** Turns one score into the other, along the straight line through everything that has both. The scales differ, so neither can stand in as it is. */
function converter(from: 0 | 1, to: 0 | 1): (score: number) => number {
  const both = Object.values(SCORES).flatMap((efforts) => Object.values(efforts).filter((s): s is [number, number] => s[GENERAL] !== null && s[RESEARCH] !== null));
  const mean = (of: (s: [number, number]) => number) => both.reduce((sum, s) => sum + of(s), 0) / both.length;
  const x = mean((s) => s[from]);
  const y = mean((s) => s[to]);
  const slope = mean((s) => (s[from] - x) * (s[to] - y)) / mean((s) => (s[from] - x) ** 2);
  return (score) => Math.min(100, Math.max(0, y + slope * (score - x)));
}
const toResearch = converter(GENERAL, RESEARCH);
const toGeneral = converter(RESEARCH, GENERAL);

export interface Rating {
  score: number;
  /** Averaged from other benchmarks, or worked out from the other test, because this one isn't listed. */
  estimate: boolean;
}

/** The listed effort nearest to the one wanted. A tie goes to the lower one, so a model is never flattered. */
function nearest(efforts: Partial<Record<Effort, Score>>, wanted: Effort): Score {
  const away = (e: Effort) => Math.abs(EFFORTS.indexOf(e) - EFFORTS.indexOf(wanted));
  const [best] = EFFORTS.filter((e) => efforts[e]).sort((a, b) => away(a) - away(b));
  return efforts[best]!;
}

/** How good a model is, on the research test or the general one. Null when nothing is known. */
export function rate(model: string, effort: Effort, kind: "research" | "general"): Rating | null {
  const name = model.replace(/^opencode-go\//, "");
  const listedAs = SIBLING[name] ?? name;
  const efforts = SCORES[listedAs] ?? AVERAGED[listedAs] ?? NEARBY[listedAs];
  if (!efforts) return null;
  const firsthand = Boolean(SCORES[name]);
  const [general, research] = nearest(efforts, effort);
  const hard = kind === "research";
  const listed = hard ? research : general;
  if (listed !== null) return { score: listed, estimate: !firsthand };
  return { score: hard ? toResearch(general!) : toGeneral(research!), estimate: true };
}
