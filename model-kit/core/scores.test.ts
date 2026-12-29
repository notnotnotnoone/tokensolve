import { expect, test } from "vitest";
import { EFFORTS } from "./models.ts";
import { rate, SCORES } from "./scores.ts";

test("a model has a research score and a general one", () => {
  expect(rate("claude-opus-5-5", "max", "research")).toEqual({ score: 81.7, estimate: false });
  expect(rate("claude-opus-5-5", "max", "general")).toEqual({ score: 55, estimate: false });
  expect(rate("opencode-go/claude-haiku-5-5", "low", "research")).toEqual({ score: 38.9, estimate: false });
});

test("an effort that isn't listed uses the nearest one, and the lower one on a tie", () => {
  expect(rate("gemini-4-carbon", "max", "research")).toEqual(rate("gemini-4-carbon", "high", "research"));
  expect(rate("opencode-go/deepseek-v4.1-flash", "medium", "research")).toEqual(rate("opencode-go/deepseek-v4.1-flash", "low", "research"));
});

test("a missing score is estimated from the other test, on the right scale", () => {
  const subq = rate("opencode-go/subq-savant-1.5", "max", "research")!;
  expect(subq.estimate).toBe(true);
  expect(subq.score).toBeGreaterThan(55);
  expect(subq.score).toBeLessThan(80);
  const argon = rate("gemini-4-argon", "high", "general")!;
  expect(argon.estimate).toBe(true);
  expect(argon.score).toBeGreaterThan(30);
  expect(argon.score).toBeLessThan(60);
});

test("a model the charts leave out is rated from other benchmarks, and marked as an estimate", () => {
  const older = rate("claude-opus-4-8", "max", "research")!;
  expect(older.estimate).toBe(true);
  expect(older.score).toBeLessThan(rate("claude-opus-5-5", "max", "research")!.score);
});

test("every listed model can be rated both ways, and unknown ones stay unknown", () => {
  for (const model of Object.keys(SCORES)) for (const effort of EFFORTS) for (const kind of ["research", "general"] as const) {
    const { score } = rate(model, effort, kind)!;
    // Zero is allowed: Kimi K3 on low does so badly that its estimate hits the floor.
    expect(score >= 0 && score <= 100, `${model} ${effort} ${kind}: ${score}`).toBe(true);
  }
  expect(rate("somebody-elses-model", "max", "research")).toBeNull();
});
