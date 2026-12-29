// Which model does each job here. The models themselves are in model-kit. No files or commands in here.
import { providerOf, resolveEffort, type Effort, type Pick } from "../model-kit/core/models.ts";
import type { AnyRole } from "./types.ts";

export * from "../model-kit/core/models.ts";

export const MODES = ["auto", "light", "balanced", "strongest", "own"] as const;
export type Mode = (typeof MODES)[number];
type Level = Exclude<Mode, "auto" | "own">;

export type Picks = Record<AnyRole, Pick>;

const FABLE = "claude-fable-5-2";
const OPUS = "claude-opus-5-6";
const SONNET = "claude-sonnet-5-6";
const HAIKU = "claude-haiku-5-5";
const use = (model: string, effort: Effort): Pick => ({ provider: providerOf(model), model, effort: resolveEffort(model, effort) });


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

export const samePick = (a: Pick, b: Pick): boolean => a.provider === b.provider && a.model === b.model && a.effort === b.effort;
