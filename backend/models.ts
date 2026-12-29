// Which model does each job, and how hard it thinks. No files or commands in here.
import type { AnyRole } from "./types.ts";

export const PROVIDERS = ["claudeAgent", "antigravity", "opencode"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_NAMES: Record<Provider, string> = { claudeAgent: "Claude", antigravity: "Gemini", opencode: "OpenCode" };

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];
export const EFFORT_NAMES: Record<Effort, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };

/** Each model lives on one T3 provider and takes effort under its own option name. */
export interface ModelInfo {
  id: string;
  name: string;
  provider: Provider;
  option: string;
  /** Our effort names mapped to the values that provider actually accepts. */
  efforts: Partial<Record<Effort, string>>;
}

const same = (efforts: readonly Effort[]): Partial<Record<Effort, string>> => Object.fromEntries(efforts.map((e) => [e, e]));
const claude = (id: string, name: string): ModelInfo => ({ id, name, provider: "claudeAgent", option: "effort", efforts: same(EFFORTS) });
const gemini = (id: string, name: string, efforts: readonly Effort[]): ModelInfo => ({ id, name, provider: "antigravity", option: "thought_level", efforts: same(efforts) });
const deepseek = (id: string, name: string, efforts: readonly Effort[]): ModelInfo => ({ id, name, provider: "opencode", option: "variant", efforts: same(efforts) });

export const MODELS: readonly ModelInfo[] = [
  claude("claude-fable-5-2", "Fable 5.2"),
  claude("claude-fable-5-1", "Fable 5.1"),
  claude("claude-fable-5", "Fable 5"),
  claude("claude-opus-5-6", "Opus 5.6"),
  claude("claude-opus-5-5", "Opus 5.5"),
  claude("claude-opus-5", "Opus 5"),
  claude("claude-sonnet-5-6", "Sonnet 5.6"),
  claude("claude-sonnet-5-5", "Sonnet 5.5"),
  claude("claude-sonnet-5", "Sonnet 5"),
  claude("claude-haiku-5-5", "Haiku 5.5"),
  gemini("gemini-4-neon", "Gemini 4 Neon", ["low", "medium", "high", "xhigh"]),
  gemini("gemini-4-carbon", "Gemini 4 Carbon", ["low", "medium", "high"]),
  gemini("gemini-helium", "Gemini Helium", ["low", "medium", "high", "xhigh"]),
  gemini("gemini-4-hydrogen", "Gemini Hydrogen", ["low", "medium", "high", "xhigh"]),
  deepseek("opencode-go/deepseek-v4-pro", "DeepSeek V4 Pro", ["high", "max"]),
  deepseek("opencode-go/deepseek-v4.1-flash", "DeepSeek V4.1 Flash", ["low", "high", "max"]),
  deepseek("opencode-go/deepseek-v4.1-flash-fast", "DeepSeek V4.1 Flash Fast", ["low", "high", "max"]),
];

export const MODES = ["auto", "light", "balanced", "strongest", "own"] as const;
export type Mode = (typeof MODES)[number];
type Level = Exclude<Mode, "auto" | "own">;

export interface Pick {
  provider: Provider;
  model: string;
  effort: Effort;
}
export type Picks = Record<AnyRole, Pick>;

const FABLE = "claude-fable-5-2";
const OPUS = "claude-opus-5-6";
const SONNET = "claude-sonnet-5-6";
const HAIKU = "claude-haiku-5-5";
export const findModel = (model: string): ModelInfo | undefined => MODELS.find((m) => m.id === model);
export const providerOf = (model: string): Provider => findModel(model)?.provider ?? "claudeAgent";
const use = (model: string, effort: Effort): Pick => ({ provider: providerOf(model), model, effort: resolveEffort(model, effort) });

/** Efforts this model can take, strongest-last. Unknown models keep every choice. */
export const effortsFor = (model: string): Effort[] => {
  const info = findModel(model);
  return info ? EFFORTS.filter((e) => info.efforts[e] !== undefined) : [...EFFORTS];
};

/** The closest effort this model accepts. Missing middle steps lean towards High rather than the extremes. */
export function resolveEffort(model: string, wanted: Effort): Effort {
  const info = findModel(model);
  if (!info || info.efforts[wanted] !== undefined) return wanted;
  const valid = effortsFor(model);
  if (!valid.length) return wanted;
  const rank = (e: Effort) => EFFORTS.indexOf(e);
  const distance = (a: Effort, b: Effort) => Math.abs(rank(a) - rank(b));
  return [...valid].sort((a, b) => distance(a, wanted) - distance(b, wanted) || distance(a, "high") - distance(b, "high") || rank(a) - rank(b))[0];
}

/** The provider option to send: Claude calls it effort, Gemini thought_level, OpenCode variant. */
export function optionFor(pick: Pick): { id: string; value: string } {
  const info = findModel(pick.model);
  const effort = resolveEffort(pick.model, pick.effort);
  if (!info) return { id: "effort", value: effort };
  return { id: info.option, value: info.efforts[effort] ?? effort };
}

/** The shape T3's `t3_thread_configure` takes. */
export const selectionFor = (pick: Pick) => {
  const option = optionFor(pick);
  return { instanceId: pick.provider, model: pick.model, options: [{ id: option.id, value: option.value }] };
};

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
export const modelName = (model: string): string => findModel(model)?.name ?? model;
