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
