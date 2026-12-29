// Which model does each job here. The models themselves are in model-kit. No files or commands in here.
import { hire, type Candidate } from "../model-kit/core/hire.ts";
import { EFFORTS, providerOf, resolveEffort, type Effort, type Pick } from "../model-kit/core/models.ts";
import type { Tool } from "../model-kit/core/plans.ts";
import { toolOf, type Share } from "../model-kit/core/wallet.ts";
import { HUNT_ROLES } from "./hunt.ts";
import { ROLES, type AnyRole } from "./types.ts";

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

/** Without scores or prices, Auto goes by budget: up to this many tokens is light, then balanced, then strongest. */
export const LIGHT_UP_TO = 2_000_000;
export const BALANCED_UP_TO = 16_000_000;

export interface Situation {
  budget: number;
  /** The last try at this didn't work out, so it's worth a stronger one. */
  harder: boolean;
  /** Set when the budget is shares of plans. */
  shares?: Share[] | null;
  spent?: Partial<Record<string, number>>;
  /** The Lead's model so far. It keeps it, so it isn't rereading everything. */
  leadPick?: Pick | null;
}
/** What the hiring manager can see. */
export interface Market {
  candidates: (effort: Effort, kind: "research" | "general") => Candidate[];
  /** Plans that can pay for this job now. */
  tools: (situation: Situation, role: AnyRole) => Tool[];
  price: (model: string) => number | null;
}
export type Choose = (role: AnyRole, situation: Situation) => Pick;

const RESEARCH: readonly AnyRole[] = ["lead", "oracle", "referee", "rechecker"];
const kindOf = (role: AnyRole) => (RESEARCH.includes(role) ? "research" : "general");
/** How good each job's model has to be, as a part of the best score you have. */
export const BARS: Record<AnyRole, number> = { field: 0.6, reader: 0.6, scout: 0.75, guesser: 0.75, translator: 0.75, writer: 0.75, lead: 0.88, rechecker: 0.88, referee: 0.92, oracle: 0.75 };

function managed(role: AnyRole, situation: Situation, market: Market): Pick | null {
  const usual = LEVELS.balanced[role].effort;
  const effort = situation.harder ? EFFORTS[Math.min(EFFORTS.length - 1, EFFORTS.indexOf(usual) + 1)] : usual;
  const all = market.candidates(effort, kindOf(role));
  if (!all.length) return null;
  const tools = market.tools(situation, role);
  const lead = situation.leadPick;
  const leadTool = lead ? (toolOf(lead.provider, lead.model) ?? undefined) : undefined;
  if (role === "lead" && lead && !situation.harder && leadTool && tools.includes(leadTool)) return lead;

  // The Oracle is the lifeline, so it gets the strongest you can pay for.
  const job = { bar: BARS[role], tools, best: role === "oracle", not: role === "referee" ? leadTool : undefined };
  let found = hire(all, job);
  if (found && situation.harder && !job.best) found = hire(all, { ...job, above: hire(market.candidates(usual, kindOf(role)), job)?.score }) ?? found;
  if (!found) return { ...LEVELS.balanced[role], blocked: `Nothing on your shared plans is strong enough to be the ${role}.` };
  return { ...found.pick, why: job.best ? "the strongest you can pay for" : situation.harder ? "a step up after a failed try" : "the cheapest that's smart enough" };
}

export function choose({ mode, models }: { mode: Mode; models: Picks }, role: AnyRole, situation: Situation, market?: Market): Pick {
  const { budget, harder } = situation;
  if (mode === "own") return models[role];
  if (mode !== "auto") return LEVELS[mode][role];
  const hired = market && managed(role, situation, market);
  if (hired) return hired;
  const order: Level[] = ["light", "balanced", "strongest"];
  const base = budget <= LIGHT_UP_TO ? 0 : budget <= BALANCED_UP_TO ? 1 : 2;
  return LEVELS[order[Math.min(2, base + (harder ? 1 : 0))]][role];
}

export const samePick = (a: Pick, b: Pick): boolean => a.provider === b.provider && a.model === b.model && a.effort === b.effort;

export interface Outlook {
  /** Which plans' models can do each job. */
  can: Record<AnyRole, Tool[]>;
  /** A rough price for a million tokens on each plan, for guessing how far a share goes. */
  perMillion: Partial<Record<Tool, number>>;
}

export function outlook(settings: { mode: Mode; models: Picks }, market: Market): Outlook {
  const roles: AnyRole[] = [...ROLES, ...HUNT_ROLES, "writer"];
  const perMillion: Partial<Record<Tool, number>> = {};
  const can = Object.fromEntries(
    roles.map((role) => {
      const all = settings.mode === "auto" ? market.candidates(LEVELS.balanced[role].effort, kindOf(role)) : [];
      if (all.length) {
        const fit = (["claude", "google", "opencode"] as const).filter((tool) => {
          const found = hire(all, { bar: BARS[role], tools: [tool] });
          if (found && role === "lead") perMillion[tool] = found.price;
          return found !== null;
        });
        return [role, fit];
      }
      const pick = choose(settings, role, { budget: 8_000_000, harder: false });
      const tool = toolOf(pick.provider, pick.model);
      const price = market.price(pick.model);
      if (tool && price !== null && (role === "lead" || perMillion[tool] === undefined)) perMillion[tool] = price;
      return [role, tool ? [tool] : []];
    }),
  ) as Record<AnyRole, Tool[]>;
  // A plan that can't be the Lead still needs a price for its guess.
  for (const tool of new Set(Object.values(can).flat())) perMillion[tool] ??= market.candidates("high", "general").filter((c) => c.tool === tool).sort((a, b) => a.price - b.price)[0]?.price;
  return { can, perMillion };
}
