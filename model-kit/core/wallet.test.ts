import { expect, test } from "vitest";
import { planSettingsSchema, type Meters } from "./plans.ts";
import { brokeWhy, costOf, leftIn, limitsOf, spentOf, walletsOf, type Share, type Used } from "./wallet.ts";

const settings = planSettingsSchema.parse({ promos: [] });
const now = Date.parse("2027-01-10T00:00:00Z");
const later = "2027-02-01T00:00:00Z";
const meters: Meters = {
  claude: { windows: [{ id: "five_hour", kind: "session", usedPercent: 10, resetsAt: later }] },
  opencode: { windows: [{ id: "go_monthly", kind: "monthly", usedPercent: 0, resetsAt: later }] },
};
const million = { input: 1_000_000, output: 1_000_000, cacheRead: 0, cacheWrite: 0 };

test("tokens are priced from T3's list first, then the kit's, and an unlisted model has no price", () => {
  expect(costOf("claude-x", million, { "claude-x": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 } })).toBe(30);
  expect(costOf("opencode-go/hy4-flash", million)).toBeCloseTo(0.351);
  expect(costOf("gemini-4-neon", million)).toBe(18);
  expect(costOf("somebody-elses-model", million)).toBeNull();
});

test("a share is that part of what the limit is worth", () => {
  const shares: Share[] = [{ tool: "claude", window: "five_hour", percent: 40 }, { tool: "opencode", window: "go_monthly", percent: 10 }, { tool: "google", window: "gemini-weekly", percent: 20 }];
  const wallets = walletsOf(shares, settings, meters, { five_hour: 0.3 }, now);
  expect(wallets.map((w) => w.usd)).toEqual([12, 10, null]);
  expect(wallets.map((w) => w.plan)).toEqual(["Claude Pro", "OpenCode Go", "Google AI Pro"]);
});

test("what's left goes down as it's spent, and to nothing when the plan is nearly full", () => {
  const [claude] = walletsOf([{ tool: "claude", window: "five_hour", percent: 40 }], settings, meters, { five_hour: 0.3 }, now);
  expect(leftIn(claude, 5, meters, now)).toBe(7);
  expect(leftIn(claude, 50, meters, now)).toBe(0);
  const full: Meters = { claude: { windows: [{ id: "seven_day", kind: "weekly", usedPercent: 96, resetsAt: later }] } };
  expect(leftIn(claude, 0, full, now)).toBe(0);
  expect(leftIn(claude, 0, full, Date.parse("2027-03-01T00:00:00Z"))).toBe(12);
});

test("dollars are added per plan, and a model with no price is named", () => {
  const used = (tool: Used["tool"], model: string): Used => ({ tool, model, ...million });
  const cost = spentOf([used("google", "gemini-4-neon"), used("google", "gemini-helium"), used("opencode", "opencode-go/mystery")]);
  expect(cost).toEqual({ usd: { google: 27 }, unpriced: ["opencode-go/mystery"] });
  expect(costOf("m", { input: 0, output: 0, cacheRead: 0, cacheWrite: 2_000_000, cacheWriteLong: 1_000_000 }, { m: { input: 1, output: 1, cacheRead: 0, cacheWrite: 5, cacheWriteLong: 8 } })).toBe(13);
});

test("says why a share can't pay for another run", () => {
  const share: Share[] = [{ tool: "claude", window: "five_hour", percent: 40 }];
  const why = (spent: number, tool: "claude" | "google" = "claude", model = "gemini-4-neon") => brokeWhy(share, { claude: spent }, settings, meters, { five_hour: 0.3 }, now, tool, model);
  expect(why(11)).toBeNull();
  expect(why(12)).toBe("Your share of Claude Pro is used up.");
  expect(why(0, "google")).toContain("no share of");
  expect(why(0, "claude", "mystery")).toContain("lists a price");
  expect(limitsOf(settings, meters, { five_hour: 0.3 }, now).map((l) => [l.tool, l.name, l.usedPercent])).toEqual([["claude", "5-hour", 10], ["opencode", "monthly", 0]]);
});
