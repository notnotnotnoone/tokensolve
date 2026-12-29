// Which model does each job, and how hard it thinks. No files or commands in here.
import type { AnyRole } from "./types.ts";

/** Claude only, because the app can count what Claude uses. Without that a budget means nothing. */
export const MODELS = [
  ["claude-fable-5-2", "Fable 5.2"],
  ["claude-fable-5-1", "Fable 5.1"],
  ["claude-fable-5", "Fable 5"],
  ["claude-opus-5-6", "Opus 5.6"],
  ["claude-opus-5-5", "Opus 5.5"],
  ["claude-opus-5", "Opus 5"],
  ["claude-sonnet-5-6", "Sonnet 5.6"],
  ["claude-sonnet-5-5", "Sonnet 5.5"],
  ["claude-sonnet-5", "Sonnet 5"],
  ["claude-haiku-5-5", "Haiku 5.5"],
] as const;
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];
export const MODES = ["auto", "light", "balanced", "strongest", "own"] as const;
export type Mode = (typeof MODES)[number];
type Level = Exclude<Mode, "auto" | "own">;

export interface Pick {
  model: string;
  effort: Effort;
}
export type Picks = Record<AnyRole, Pick>;

const FABLE = "claude-fable-5-2";
const OPUS = "claude-opus-5-6";
const SONNET = "claude-sonnet-5-6";
const HAIKU = "claude-haiku-5-5";
const use = (model: string, effort: Effort): Pick => ({ model, effort });

/** The judges stay strong at every level, since a wrong yes costs more than it saves. */
export const LEVELS: Record<Level, Picks> = {
  light: {
    lead: use(SONNET, "high"),
    oracle: use(OPUS, "high"),
    referee: use(OPUS, "medium"),
    translator: use(SONNET, "medium"),
    writer: use(SONNET, "medium"),
    scout: use(SONNET, "medium"),
    guesser: use(SONNET, "medium"),
    field: use(HAIKU, "medium"),
    reader: use(HAIKU, "high"),
    rechecker: use(OPUS, "medium"),
  },
  balanced: {
    lead: use(OPUS, "high"),
    oracle: use(FABLE, "high"),
    referee: use(OPUS, "high"),
    translator: use(SONNET, "high"),
    writer: use(OPUS, "medium"),
    scout: use(OPUS, "medium"),
    guesser: use(OPUS, "medium"),
    field: use(SONNET, "medium"),
    reader: use(SONNET, "medium"),
    rechecker: use(OPUS, "high"),
  },
  strongest: {
    lead: use(FABLE, "high"),
    oracle: use(FABLE, "max"),
    referee: use(OPUS, "xhigh"),
    translator: use(OPUS, "high"),
    writer: use(OPUS, "high"),
    scout: use(OPUS, "high"),
    guesser: use(OPUS, "high"),
    field: use(SONNET, "high"),
    reader: use(OPUS, "medium"),
    rechecker: use(OPUS, "xhigh"),
  },
};

/** Auto goes by budget: up to this many tokens is light, then balanced, then strongest. */
export const LIGHT_UP_TO = 2_000_000;
export const BALANCED_UP_TO = 16_000_000;

export interface Situation {
  budget: number;
  /** The last try at this didn't work out, so it's worth a stronger one. */
  harder: boolean;
}
export type Choose = (role: AnyRole, situation: Situation) => Pick;

export function choose({ mode, models }: { mode: Mode; models: Picks }, role: AnyRole, { budget, harder }: Situation): Pick {
  if (mode === "own") return models[role];
  if (mode !== "auto") return LEVELS[mode][role];
  const order: Level[] = ["light", "balanced", "strongest"];
  const base = budget <= LIGHT_UP_TO ? 0 : budget <= BALANCED_UP_TO ? 1 : 2;
  return LEVELS[order[Math.min(2, base + (harder ? 1 : 0))]][role];
}

export const samePick = (a: Pick, b: Pick): boolean => a.model === b.model && a.effort === b.effort;
export const modelName = (model: string): string => MODELS.find(([id]) => id === model)?.[1] ?? model;
export const EFFORT_NAMES: Record<Effort, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };
