// The hiring manager: the cheapest model that's smart enough for a job. A plain function, with no AI in it.
import { resolveEffort, type Effort, type ModelInfo, type Pick } from "./models.ts";
import type { Tool } from "./plans.ts";
import { rate } from "./scores.ts";
import { dollarsPerMillion, toolOf, type Price } from "./wallet.ts";

export interface Candidate {
  pick: Pick;
  name: string;
  tool: Tool;
  score: number;
  /** A rough price for a million budget tokens. */
  price: number;
}

/** Every model with a score, a price and a plan it can come out of. */
export function candidatesFrom(models: readonly ModelInfo[], wanted: Effort, kind: "research" | "general", prices: Record<string, Price>): Candidate[] {
  return models.flatMap((m) => {
    const tool = toolOf(m.provider, m.id);
    const effort = resolveEffort(m.id, wanted, m.provider);
    const rating = rate(m.id, effort, kind);
    const price = dollarsPerMillion(m.id, prices);
    return tool && rating && price !== null ? [{ pick: { provider: m.provider, model: m.id, effort }, name: m.name, tool, score: rating.score, price }] : [];
  });
}

export interface Job {
  /** How good it has to be, as a part of the best score among all your models. */
  bar: number;
  /** Plans that can pay right now. */
  tools: readonly Tool[];
  /** The score that wasn't enough last time. */
  above?: number;
  /** Rather not this plan, so a check comes from somewhere else. */
  not?: Tool;
  /** Take the strongest, whatever it costs. */
  best?: boolean;
}

export function hire(all: readonly Candidate[], { bar, tools, above, not, best }: Job): Candidate | null {
  const need = bar * Math.max(0, ...all.map((c) => c.score));
  let pool = all.filter((c) => tools.includes(c.tool) && c.score >= need);
  const prefer = (test: (c: Candidate) => boolean) => {
    const some = pool.filter(test);
    if (some.length) pool = some;
  };
  if (above !== undefined) prefer((c) => c.score > above);
  if (not) prefer((c) => c.tool !== not);
  const order = best ? (a: Candidate, b: Candidate) => b.score - a.score || a.price - b.price : (a: Candidate, b: Candidate) => a.price - b.price || b.score - a.score;
  return [...pool].sort(order)[0] ?? null;
}
