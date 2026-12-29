import { expect, test } from "vitest";
import { catalogFrom } from "./catalog.ts";
import { optionFor, selectionFor, setCatalog } from "./models.ts";
import { statsOf } from "./stats.ts";

const chosen = { claude: "Claude Pro", google: "Google AI Pro", opencode: "OpenCode Go" };
const effort = (id: string, ...values: string[]) => ({ optionDescriptors: [{ id, options: values.map((v) => ({ id: v })) }] });

test("T3's list keeps the efforts we know, and a model with none is sent none", () => {
  const list = catalogFrom("opencode", { models: [{ slug: "opencode-go/minimax-m3", name: "MiniMax-M3", capabilities: effort("variant", "t3:default", "none", "thinking") }, { slug: "opencode-go/glm-5.3", name: "GLM-5.3", capabilities: effort("variant", "low", "max") }] });
  setCatalog(list);
  const pick = { provider: "opencode" as const, model: "opencode-go/minimax-m3", effort: "high" as const };
  expect(optionFor(pick)).toBeNull();
  expect(selectionFor(pick).options).toEqual([]);
  expect(optionFor({ ...pick, model: "opencode-go/glm-5.3", effort: "max" })).toEqual({ id: "variant", value: "max" });
  setCatalog([]);
});

test("a model shows its scores and what a month of it comes to on your plan", () => {
  const [hy] = catalogFrom("opencode", { models: [{ slug: "opencode-go/hy4-flash", name: "Hy4.1 flash" }] });
  expect(statsOf(hy, "high", chosen)).toMatchObject({ monthly: 100, research: { score: 52.3, estimate: true } });
  const [opus] = catalogFrom("antigravity", { models: [{ slug: "claude-opus-5-5", name: "Claude Opus 5.5" }] });
  expect(statsOf(opus, "high", chosen)).toMatchObject({ monthly: null, plan: "Google AI Pro", research: { estimate: false } });
});
