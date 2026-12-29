import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { choose, LEVELS, optionFor, resolveEffort, selectionFor, providerOf } from "./models.ts";
import { loadSettings, saveSettings } from "./setup.ts";

const M = 1_000_000;
const own = { ...LEVELS.light, lead: { provider: "claudeAgent" as const, model: "claude-opus-5", effort: "max" as const } };
const auto = (budget: number, harder = false) => choose({ mode: "auto", models: own }, "lead", { budget, harder });

test("auto goes by budget, and up a level when a try failed", () => {
  expect([auto(1 * M), auto(4 * M), auto(40 * M)]).toEqual([LEVELS.light.lead, LEVELS.balanced.lead, LEVELS.strongest.lead]);
  expect([auto(1 * M, true), auto(4 * M, true), auto(40 * M, true)]).toEqual([LEVELS.balanced.lead, LEVELS.strongest.lead, LEVELS.strongest.lead]);
});
test("a set you chose stays put, whatever the budget", () => {
  expect(choose({ mode: "light", models: own }, "lead", { budget: 100 * M, harder: true })).toEqual(LEVELS.light.lead);
  expect(choose({ mode: "own", models: own }, "lead", { budget: 100 * M, harder: true })).toEqual(own.lead);
});
test("settings start on auto, come back as saved, and still open from the older format", () => {
  const dir = mkdtempSync(join(tmpdir(), "settings-"));
  const fresh = loadSettings(dir);
  expect(fresh).toMatchObject({ mode: "auto", models: LEVELS.balanced });
  saveSettings(dir, { ...fresh, mode: "own", models: own });
  expect(loadSettings(dir)).toMatchObject({ mode: "own", models: own });
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ repo: null, name: "Sam", models: { lead: "claude-opus-5-5" } }));
  expect(loadSettings(dir).models).toMatchObject({ lead: { provider: "claudeAgent", model: "claude-opus-5-5", effort: "medium" }, scout: LEVELS.balanced.scout });
});
test("each provider gets its own option name and real effort values", () => {
  expect(optionFor({ provider: "claudeAgent", model: "claude-opus-5-6", effort: "max" })).toEqual({ id: "effort", value: "max" });
  expect(optionFor({ provider: "antigravity", model: "gemini-4-neon", effort: "high" })).toEqual({ id: "thought_level", value: "high" });
  expect(optionFor({ provider: "antigravity", model: "gemini-4-carbon", effort: "max" })).toEqual({ id: "thought_level", value: "high" });
  expect(optionFor({ provider: "opencode", model: "opencode-go/deepseek-v4-pro", effort: "low" })).toEqual({ id: "variant", value: "high" });
  expect(optionFor({ provider: "opencode", model: "opencode-go/deepseek-v4.1-flash", effort: "xhigh" })).toEqual({ id: "variant", value: "high" });
  expect(selectionFor({ provider: "opencode", model: "opencode-go/deepseek-v4.1-flash", effort: "max" })).toEqual({ instanceId: "opencode", model: "opencode-go/deepseek-v4.1-flash", options: [{ id: "variant", value: "max" }] });
  expect([providerOf("gemini-4-neon"), resolveEffort("gemini-4-neon", "max")]).toEqual(["antigravity", "xhigh"]);
  expect([resolveEffort("opencode-go/deepseek-v4.1-flash", "medium"), resolveEffort("opencode-go/deepseek-v4.1-flash", "xhigh")]).toEqual(["high", "high"]);
});
