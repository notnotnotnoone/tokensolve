// What is 1% of each plan worth in dollars, and does that hold steady? Reads files on this computer. Runs no agents.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { asCounted, AT_LEAST, claudeReadings, claudeSpend, HOLIDAY, measure, median, t3Home } from "../core/plans.ts";

const t3 = t3Home();
const userdata = join(t3, "userdata");

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const spentBetween = (spend, from, to) => spend.filter((r) => r.at > from && r.at <= to);
const sum = (list) => list.reduce((total, r) => total + r.usd, 0);
const money = (n) => `$${n.toFixed(2)}`;
const day = (ms) => new Date(ms).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

function report(title, rows) {
  console.log(`
${title}`);
  if (!rows.length) return console.log("  not enough readings");
  for (const r of rows) {
    console.log(`  ${day(r.from).padEnd(16)} meter +${String(Math.round(r.rose)).padStart(3)}%  ${money(r.usd).padStart(9)}  1% = ${money(r.rate).padStart(6)}  mostly ${r.top}`);
  }
  const rates = rows.map((r) => r.rate);
  const middle = median(rates);
  const near = rates.filter((r) => r >= middle * 0.75 && r <= middle * 1.25).length;
  console.log(`  middle: 1% = ${money(middle)}. ${near} of ${rows.length} stretches are within a quarter of that. Low ${money(Math.min(...rates))}, high ${money(Math.max(...rates))}.`);
}

/* OpenCode: T3's priced daily totals. OpenCode's own cost field is zero in newer versions. */

function openCode() {
  const file = join(userdata, "usage-summary-cache-v1.json");
  if (!existsSync(file)) return;
  const buckets = parse(readFileSync(file, "utf8"))?.entries.at(-1)?.summary.buckets ?? [];
  // A whole day counts from noon, so the day a window began counts only if it began before noon.
  return buckets.filter((b) => b.provider === "opencode").map((b) => ({ at: Date.parse(`${b.day}T12:00:00`), usd: b.costUsd, model: b.model }));
}

// Go's monthly dollar limit for a model, if it were the only one used. All share one meter. From opencode.ai/docs/go, 2026-12-29.
const GO_LIMITS = { "deepseek-v4.1-flash": 100, "deepseek-v4.1-flash-fast": 20, "kimi-k3.1-pro": 60, "gpt-6-luna": 15, "claude-haiku-5-5": 15 };

/** What the monthly meter should read, going by the logs and those limits. */
function predictOpenCode(spend) {
  const month = snapshot("opencode").windows.find((w) => w.kind === "monthly");
  const began = new Date(month.resetsAt);
  began.setUTCMonth(began.getUTCMonth() - 1);
  let percent = 0;
  const left = new Set();
  for (const r of spentBetween(spend, began.getTime(), Infinity)) {
    if (GO_LIMITS[r.model]) percent += (r.usd / GO_LIMITS[r.model]) * 100;
    else if (r.usd > 0) left.add(r.model);
  }
  console.log(`  Monthly, worked out from each model's published limit: ${Math.round(percent)}%. The meter says ${month.usedPercent}%.`);
  if (left.size) console.log(`  Left out, limit not listed here: ${[...left].join(", ")}`);
}

const snapshot = (name) => parse(readFileSync(join(t3, "caches", `${name}.json`), "utf8"))?.usageLimits;
const LENGTH_MINS = { monthly: 30 * 24 * 60 };

/** Only one reading is kept, so this divides everything spent since the window began by how full it is. */
function sinceReset(name, spend) {
  const limits = snapshot(name);
  console.log(`\n${name}: one reading only, from ${day(Date.parse(limits.checkedAt))}`);
  for (const w of limits.windows) {
    const mins = w.windowDurationMins ?? LENGTH_MINS[w.kind];
    let began = Date.parse(w.resetsAt) - mins * 60_000;
    if (w.kind === "monthly") {
      const start = new Date(w.resetsAt);
      start.setUTCMonth(start.getUTCMonth() - 1);
      began = start.getTime();
    }
    const label = `  ${w.label.padEnd(32)} ${String(w.usedPercent).padStart(3)}% used`;
    if (!spend) console.log(label);
    else if (!(w.usedPercent >= 5)) console.log(`${label}  too little used to work out a rate`);
    else {
      const usd = sum(spentBetween(spend, began, Date.parse(limits.checkedAt)));
      console.log(`${label}  ${money(usd)} logged here  1% = ${money(usd / w.usedPercent)}`);
    }
  }
}

const spend = asCounted(await claudeSpend(), [HOLIDAY]);
const readings = await claudeReadings();
const limit = (name) => readings.filter((r) => r.limit === name);
console.log(`Claude: ${spend.length} priced replies, ${readings.length} meter readings since ${day(readings[0]?.at ?? Date.now())}`);
report("Claude 5-hour limit", measure(spend, limit("five_hour"), AT_LEAST.five_hour));
report("Claude weekly limit", measure(spend, limit("seven_day"), AT_LEAST.seven_day));
const go = openCode();
sinceReset("opencode", go);
if (go) predictOpenCode(go);
sinceReset("antigravity");
