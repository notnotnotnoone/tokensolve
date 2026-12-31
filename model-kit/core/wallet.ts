// Turns "40% of my 5-hour limit" into dollars of work, and tokens used into dollars spent. Only readPrices touches a file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chosenPlans, t3Home, worthOf, type Meters, type PlanSettings, type Tool } from "./plans.ts";
import { PRICES } from "./prices.ts";

export interface TokenCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** The part of cacheWrite kept for an hour, which costs more. */
  cacheWriteLong?: number;
}
export type Price = TokenCounts;
/** Tokens one model used, and whose plan they came out of. "other" is a plan nothing can be shared from. */
export interface Used extends TokenCounts {
  tool: Tool | "other";
  model: string;
}
export interface Cost {
  usd: Partial<Record<Tool | "other", number>>;
  /** Models nobody lists a price for, so the dollars are short by their share. */
  unpriced: string[];
}

/** At API list price. `known` is for prices read from T3, which win. Null when nobody lists one. */
export function costOf(model: string, tokens: TokenCounts, known: Record<string, Price> = {}): number | null {
  // T3 calls some Antigravity and OpenCode models what their maker does.
  const price = known[model] ?? PRICES[model] ?? known[model.replace(/^opencode(-go)?\//, "")];
  if (!price) return null;
  const long = tokens.cacheWriteLong ?? 0;
  return (tokens.input * price.input + tokens.output * price.output + tokens.cacheRead * price.cacheRead + (tokens.cacheWrite - long) * price.cacheWrite + long * (price.cacheWriteLong ?? price.cacheWrite)) / 1_000_000;
}

export function spentOf(used: Used[], known: Record<string, Price> = {}): Cost {
  const cost: Cost = { usd: {}, unpriced: [] };
  for (const u of used) {
    const usd = costOf(u.model, u, known);
    if (usd === null) cost.unpriced = [...new Set([...cost.unpriced, u.model])];
    else cost.usd[u.tool] = (cost.usd[u.tool] ?? 0) + usd;
  }
  return cost;
}

/** T3's price list, in dollars per million. Empty when T3 has none here. */
export function readPrices(file = join(t3Home(), "userdata", "usage-model-rates.json")): Record<string, Price> {
  try {
    const list: Record<string, any> = JSON.parse(readFileSync(file, "utf8")).document;
    return Object.fromEntries(
      Object.entries(list).flatMap(([model, p]) => {
        if (!(p?.input_cost_per_token > 0)) return [];
        const million = (n: number | undefined, or: number) => (n ?? or) * 1_000_000;
        const write = p.cache_creation_input_token_cost ?? p.input_cost_per_token;
        return [[model, { input: million(p.input_cost_per_token, 0), output: million(p.output_cost_per_token, 0), cacheRead: million(p.cache_read_input_token_cost, 0), cacheWrite: million(write, 0), cacheWriteLong: million(p.cache_creation_input_token_cost_above_1hr, write) }]];
      }),
    );
  } catch {
    return {};
  }
}

/** One total of one limit. It doesn't start again when the limit refills. */
export interface Share {
  tool: Tool;
  /** The meter's own name for the limit, such as five_hour. */
  window: string;
  percent: number;
}
/** A limit a share can be taken of, and what 1% of it is worth right now. */
export interface Limit {
  tool: Tool;
  plan: string;
  window: string;
  name: "5-hour" | "weekly" | "monthly";
  usedPercent: number;
  perPercent: number;
}
export interface Wallet extends Share {
  plan: string;
  /** Null until something says what 1% is worth. */
  usd: number | null;
}

/** A plan this full gets nothing more, which also keeps paid extra use from starting. */
export const FULL_AT = 95;

/** The meters that go with one tool. Antigravity's Claude and GPT models have a limit of their own, so only Gemini's count. */
const windowsOf = (meters: Meters, tool: Tool) => (tool === "google" ? (meters.antigravity?.windows ?? []).filter((w) => w.id.startsWith("gemini")) : (meters[tool]?.windows ?? []));

export function walletsOf(shares: Share[], settings: PlanSettings, meters: Meters, rates: Record<string, number>, now: number): Wallet[] {
  const worth = worthOf(settings, meters, rates, now);
  const plans = chosenPlans(settings, meters);
  return shares.map((share) => {
    const window = windowsOf(meters, share.tool).find((w) => w.id === share.window);
    const perPercent = window ? worth[share.tool](window) : null;
    return { ...share, plan: plans[share.tool], usd: perPercent === null ? null : share.percent * perPercent };
  });
}

/** Dollars still to spend. Nothing once any limit on that plan is nearly full. */
export function leftIn(wallet: Wallet, spentUsd: number, meters: Meters, now: number): number {
  const full = windowsOf(meters, wallet.tool).some((w) => w.usedPercent >= FULL_AT && !(w.resetsAt && Date.parse(w.resetsAt) <= now));
  return full || wallet.usd === null ? 0 : Math.max(0, wallet.usd - spentUsd);
}

const NAMES = { session: "5-hour", weekly: "weekly", monthly: "monthly" } as const;

/** Every limit with a dollar figure. */
export function limitsOf(settings: PlanSettings, meters: Meters, rates: Record<string, number>, now: number): Limit[] {
  const worth = worthOf(settings, meters, rates, now);
  const plans = chosenPlans(settings, meters);
  return (["claude", "google", "opencode"] as const).flatMap((tool) =>
    windowsOf(meters, tool).flatMap((w) => {
      const perPercent = worth[tool](w);
      const usedPercent = w.resetsAt && Date.parse(w.resetsAt) <= now ? 0 : w.usedPercent;
      return perPercent === null ? [] : [{ tool, plan: plans[tool], window: w.id, name: NAMES[w.kind], usedPercent, perPercent }];
    }),
  );
}

/** Whose plan a model comes out of. Null for one nothing can be shared from, such as Antigravity's Claude. */
/** Which of the owner's own plans a pick draws on. A borrowed provider (TokenShare) isn't one of them. */
export function toolOf(provider: string, model: string): Tool | null {
  if (provider === "claudeAgent") return "claude";
  if (provider === "opencode") return model.startsWith("opencode-go/") ? "opencode" : null;
  if (provider === "antigravity") return model.startsWith("gemini") ? "google" : null;
  return null;
}

/**
 * A rough price for a million budget tokens: cache reads count a tenth, so most of what's counted is writing to the cache, with some replies.
 * That comes to about 2.2 times the input price. Only for guessing how far a share goes; spending is counted exactly.
 */
export function dollarsPerMillion(model: string, known: Record<string, Price> = {}): number | null {
  const input = costOf(model, { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 }, known);
  return input === null ? null : input * 2.2;
}

/** Why a shared budget can't pay for another run of this model. Null when it can. */
export function brokeWhy(shares: Share[], spent: Partial<Record<string, number>>, settings: PlanSettings, meters: Meters, rates: Record<string, number>, now: number, tool: Tool | null, model: string, known: Record<string, Price> = {}, keep = 0): string | null {
  if (dollarsPerMillion(model, known) === null) return `Nobody lists a price for ${model}, so a share can't be counted. Pick another model.`;
  const wallet = walletsOf(shares.filter((s) => s.tool === tool), settings, meters, rates, now)[0];
  if (!wallet) return `${model} comes out of a plan you gave no share of. Pick another model.`;
  if (wallet.usd === null) return `Nothing says what 1% of your ${wallet.plan} limit is worth right now.`;
  if (wallet.usd > 0 && leftIn(wallet, 0, meters, now) === 0) return `Your ${wallet.plan} limit is nearly full. Add more once it refills.`;
  const left = leftIn(wallet, spent[wallet.tool] ?? 0, meters, now);
  if (left <= 0) return `Your share of ${wallet.plan} is used up.`;
  return left > (wallet.usd ?? 0) * keep ? null : `The rest of your share of ${wallet.plan} is kept for the final check.`;
}
