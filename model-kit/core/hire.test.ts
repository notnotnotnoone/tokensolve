import { expect, test } from "vitest";
import { hire, type Candidate } from "./hire.ts";

const one = (name: string, tool: Candidate["tool"], score: number, price: number): Candidate => ({ pick: { provider: "claudeAgent", model: name, effort: "high" }, name, tool, score, price });
const all = [one("big", "claude", 100, 20), one("mid", "claude", 90, 8), one("small", "claude", 65, 1), one("other", "google", 93, 12), one("cheap", "opencode", 70, 0.5)];
const hired = (job: Partial<Parameters<typeof hire>[1]>) => hire(all, { bar: 0.6, tools: ["claude", "google", "opencode"], ...job })?.name ?? null;

test("takes the cheapest that clears the bar, on a plan that can pay", () => {
  expect(hired({})).toBe("cheap");
  expect(hired({ bar: 0.88 })).toBe("mid");
  expect(hired({ bar: 0.88, tools: ["google"] })).toBe("other");
  expect(hired({ bar: 0.88, tools: ["opencode"] })).toBeNull();
});

test("moves up after a failed try, checks from another plan, and can take the best", () => {
  expect(hired({ bar: 0.88, above: 90 })).toBe("other");
  expect(hired({ bar: 0.92, not: "claude" })).toBe("other");
  expect(hired({ bar: 0.92, not: "google" })).toBe("big");
  expect(hired({ best: true })).toBe("big");
  // Nothing higher to move to, so the best that qualifies stays.
  expect(hired({ above: 100 })).toBe("cheap");
});
