// Turns "40% of my 5-hour limit" into dollars of work, and tokens used into dollars spent. No files or commands in here.
import { chosenPlans, worthOf, type Meters, type PlanSettings, type Tool } from "./plans.ts";
import { PRICES } from "./prices.ts";

export interface TokenCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}
export type Price = TokenCounts;

/** At API list price. `known` is for prices read from T3, which win. Null when nobody lists one. */
export function costOf(model: string, tokens: TokenCounts, known: Record<string, Price> = {}): number | null {
  // T3 calls some Antigravity and OpenCode models what their maker does.
  const price = known[model] ?? PRICES[model] ?? known[model.replace(/^opencode(-go)?\//, "")];
  if (!price) return null;
  return (tokens.input * price.input + tokens.output * price.output + tokens.cacheRead * price.cacheRead + tokens.cacheWrite * price.cacheWrite) / 1_000_000;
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
