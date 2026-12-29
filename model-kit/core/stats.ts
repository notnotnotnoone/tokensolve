// What's known about a model: how good it is, and how much of it your plan buys. No files or commands in here.
import { type Effort, type ModelInfo, type Provider } from "./models.ts";
import type { Tool } from "./plans.ts";
import { rate, type Rating } from "./scores.ts";
import { SUBSIDIES } from "./subsidies.ts";

const TOOL: Record<Provider, Tool> = { claudeAgent: "claude", antigravity: "google", opencode: "opencode" };

// T3 and the chart write the same names a little differently.
const plain = (name: string) =>
  name
    .toLowerCase()
    .replace(/^claude |contributor|free/g, "")
    .replace("gemini 4 ", "gemini ")
    .replace(/[^a-z0-9]/g, "")
    .replace(/^hy41flash$/, "hy41")
    .replace(/^kimik31pro$/, "kimik31")
    .replace(/^minimaxm31flash$/, "minimaxm31");

// Models the chart leaves out, from OpenCode Go's own monthly dollar limits. https://opencode.ai/docs/go/
const GO_LIMITS: Record<string, number> = { deepseekv41flash1214fast: 20, glm53fast: 20, kimik31profast: 20, longcat25: 60 };

export interface ModelStats {
  research: Rating | null;
  general: Rating | null;
  /** Dollars of this model a month on your plan, at API list price and with no offers. Null when not measured. */
  monthly: number | null;
  plan: string;
}

export function statsOf(model: ModelInfo, effort: Effort, chosen: Record<Tool, string>): ModelStats {
  const plan = chosen[TOOL[model.provider]];
  const found = SUBSIDIES.find((s) => s.plan === plan);
  const multiple = Object.entries(found?.models ?? {}).find(([name]) => plain(name) === plain(model.name))?.[1];
  // The chart's Claude figures count a 2x offer.
  const offer = found?.company === "Anthropic" ? 2 : 1;
  const fromChart = found && multiple ? Math.round((found.price * multiple) / offer) : null;
  return {
    research: rate(model.id, effort, "research"),
    general: rate(model.id, effort, "general"),
    monthly: fromChart ?? (plan === "OpenCode Go" ? (GO_LIMITS[plain(model.name)] ?? null) : null),
    plan,
  };
}
