import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { borrowed, HOLIDAY, loadPlanSettings, measure, monthlyOf, planLines, planSettingsSchema, reportOf, savePlanSettings, sendReport, type Meters, type Window } from "./plans.ts";

const at = (iso: string) => Date.parse(iso);
const window = (id: string, kind: Window["kind"], usedPercent: number, resetsAt = "2027-02-01T00:00:00Z"): Window => ({ id, kind, usedPercent, resetsAt });
const settings = (over: object = {}) => planSettingsSchema.parse(over);
// The chart refreshes, so what's expected is worked out from it.
const week = (plan: string) => Math.round(monthlyOf(plan, {})! / (30.4 / 7));
const later = at("2027-01-10T00:00:00Z");
const during = at("2026-12-29T00:00:00Z");

test("1% is worth what was spent while the meter rose", () => {
  const spend = [{ at: 5, usd: 4, model: "a" }, { at: 15, usd: 2, model: "a" }, { at: 99, usd: 50, model: "a" }];
  const readings = [{ at: 1, limit: "five_hour", percent: 10, resetsAt: 600 }, { at: 20, limit: "five_hour", percent: 30, resetsAt: 601 }];
  expect(measure(spend, readings, 10)).toMatchObject([{ rose: 20, usd: 6, rate: 0.3 }]);
});

test("a plan shows what its tightest limit has left, and more while an offer runs", () => {
  const meters = { claude: { windows: [window("five_hour", "session", 50), window("seven_day", "weekly", 0)] } };
  const rates = { five_hour: 0.3, seven_day: 2.5 };
  expect(planLines(settings(), meters, rates, later)[0]).toMatchObject({ plan: "Claude Pro", upTo: 15, note: "5-hour limit, measured here" });
  expect(planLines(settings(), meters, rates, during)[0]).toMatchObject({ upTo: 30, note: "5-hour limit, measured here, with a 2x offer" });
  expect(planLines(settings({ promos: [] }), meters, rates, during)[0].upTo).toBe(15);
});

test("a full limit says until when, one that has reset is empty, and an old reading says so", () => {
  const full = { antigravity: { windows: [window("3p-weekly", "weekly", 100), window("gemini-weekly", "weekly", 50)], readAt: "2027-01-09T21:00:00Z" } };
  expect(planLines(settings(), full, {}, later)).toMatchObject([{ plan: "Google AI Pro", upTo: Math.round(monthlyOf("Google AI Pro", {})! / (30.4 / 7) / 2), note: "weekly limit, from the chart, meter read 3h ago" }, { upTo: 0, note: "Used up until Jan 31, meter read 3h ago" }]);
  const reset = { opencode: { windows: [window("go_monthly", "monthly", 90, "2027-01-01T00:00:00Z")] } };
  expect(planLines(settings(), reset, {}, later)[0].upTo).toBe(100);
});

test("the chart fills in without logs, and your own figure beats both", () => {
  const meters: Meters = { claude: { windows: [window("seven_day", "weekly", 0)], plan: "Claude Pro" } };
  expect(planLines(settings(), meters, {}, later)[0]).toMatchObject({ upTo: week("Claude Pro"), note: "weekly limit, from the chart" });
  const fixed = settings({ fixes: { "Claude Pro": { monthly: 434 } } });
  expect(planLines(fixed, meters, { seven_day: 2.5 }, later)[0]).toMatchObject({ upTo: 100, note: "weekly limit, your figure" });
});

test("any plan can be picked or added, and an added one shows a month of use", () => {
  const meters = { antigravity: { windows: [window("gemini-weekly", "weekly", 0)] } };
  const lines = planLines(settings({ chosen: { google: "Google AI Ultra 20x" }, extra: ["ChatGPT Plus"] }), meters, {}, later);
  expect(lines).toMatchObject([{ plan: "Google AI Ultra 20x", upTo: week("Google AI Ultra 20x") }, { plan: "ChatGPT Plus", upTo: Math.round(monthlyOf("ChatGPT Plus", {})!), note: "a month, from the chart" }]);
});

test("your changes are kept, and nonsense is refused", () => {
  const home = mkdtempSync(join(tmpdir(), "plans-"));
  expect(loadPlanSettings(home)).toMatchObject({ share: false, promos: [HOLIDAY] });
  savePlanSettings(home, { extra: ["ChatGPT Plus"], promos: [] });
  expect(loadPlanSettings(home)).toMatchObject({ extra: ["ChatGPT Plus"], promos: [] });
  expect(() => savePlanSettings(home, { extra: ["My plan"] })).toThrow();
  expect(() => savePlanSettings(home, { promos: [{ company: "Google", times: 2, from: "2027-02-02", to: "2027-02-01" }] })).toThrow();
});

test("a shared report holds figures and listed names only, and goes nowhere without an address", async () => {
  const report = reportOf(settings({ fixes: { "Claude Pro": { price: 25 } } }), {}, { spend: [], readings: [] }, later);
  expect(Object.keys(report)).toEqual(["version", "day", "chart", "measured", "fixes", "offers"]);
  // Never the real address, so a test run sends nothing.
  expect(await sendReport(report, "")).toBe(false);
  expect(await sendReport(report, "http://example.com")).toBe(false);
});

test("other people's figures are used only once enough of them agree there's something to use", () => {
  const figure = (kind: string, reports: number, plan = "Claude Pro") => ({ plan, kind, value: 0.3, reports });
  expect(borrowed([figure("five_hour", 3), figure("seven_day", 2), figure("price", 9), figure("five_hour", 9, "Claude Max 5x")], "Claude Pro")).toEqual({ five_hour: 0.3 });
});
