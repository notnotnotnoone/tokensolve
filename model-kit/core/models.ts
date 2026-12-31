// The models you have, the efforts each takes, and what T3 is told. No files or commands in here.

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

export interface Pick {
  /** A built-in provider (claudeAgent, antigravity, opencode) or a T3 provider instance id, like TokenShare's squad entry. */
  provider: Provider | (string & {});
  model: string;
  effort: Effort;
  /** Why the hiring manager took it, in a few words. */
  why?: string;
  /** Set instead when nothing would do, so the run shouldn't be sent. */
  blocked?: string;
}
// What T3 lists right now. Until it's read, the models above.
let catalog: readonly ModelInfo[] = MODELS;
export const setCatalog = (list: readonly ModelInfo[]) => void (catalog = list.length ? list : MODELS);
export const allModels = () => catalog;
/** Some models are on two providers, so say which when it matters. */
export const findModel = (model: string, provider?: string): ModelInfo | undefined => {
  const named = (list: readonly ModelInfo[]) => list.find((m) => m.id === model && (!provider || m.provider === provider));
  return named(catalog) ?? named(MODELS);
};
export const providerOf = (model: string): Provider => findModel(model)?.provider ?? "claudeAgent";
/** Efforts this model can take, strongest-last. Unknown models keep every choice, and some take none. */
export const effortsFor = (model: string, provider?: string): Effort[] => {
  const info = findModel(model, provider);
  return info ? EFFORTS.filter((e) => info.efforts[e] !== undefined) : [...EFFORTS];
};

/** The closest effort this model accepts. Missing middle steps lean towards High rather than the extremes. */
export function resolveEffort(model: string, wanted: Effort, provider?: string): Effort {
  const info = findModel(model, provider);
  if (!info || info.efforts[wanted] !== undefined) return wanted;
  const valid = effortsFor(model, provider);
  if (!valid.length) return wanted;
  const rank = (e: Effort) => EFFORTS.indexOf(e);
  const distance = (a: Effort, b: Effort) => Math.abs(rank(a) - rank(b));
  return [...valid].sort((a, b) => distance(a, wanted) - distance(b, wanted) || distance(a, "high") - distance(b, "high") || rank(a) - rank(b))[0];
}

/** The provider option to send: Claude calls it effort, Gemini thought_level, OpenCode variant. Null when the model takes none. */
export function optionFor(pick: Pick): { id: string; value: string } | null {
  const info = findModel(pick.model, pick.provider);
  const effort = resolveEffort(pick.model, pick.effort, pick.provider);
  // Only the built-in providers take an effort-style option. A provider instance such as
  // flexrouter (ACP buckets) or a TokenShare entry has its own slugs and no such option.
  if (!info) return (PROVIDERS as readonly string[]).includes(pick.provider) ? { id: "effort", value: effort } : null;
  if (!Object.keys(info.efforts).length) return null;
  return { id: info.option, value: info.efforts[effort] ?? effort };
}

/** The shape T3's `t3_thread_configure` takes. */
export const selectionFor = (pick: Pick) => {
  const option = optionFor(pick);
  return { instanceId: pick.provider, model: pick.model, options: option ? [{ id: option.id, value: option.value }] : [] };
};

export const modelName = (model: string): string => findModel(model)?.name ?? model;
