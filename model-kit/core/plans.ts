// What each plan can still buy, in dollars at API list price.
// Another tool can take this as it is: it needs only subsidies.ts beside it, and zod.
import { createReadStream, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { SUBSIDIES, SUBSIDIES_COPIED } from "./subsidies.ts";

export interface Spend {
  at: number;
  usd: number;
  model: string;
}
export interface Reading {
  at: number;
  limit: string;
  percent: number;
  resetsAt: number;
}
export interface Stretch {
  from: number;
  rose: number;
  usd: number;
  rate: number;
  top: string;
}
export interface Window {
  id: string;
  kind: "session" | "weekly" | "monthly";
  usedPercent: number;
  resetsAt?: string;
}
/** One tool's meters, as T3 last read them. */
export interface Meter {
  windows: Window[];
  readAt?: string;
  /** The plan's name, when the tool says. */
  plan?: string;
}
export interface Meters {
  claude?: Meter;
  opencode?: Meter;
  antigravity?: Meter;
}
export interface Scan {
  spend: Spend[];
  readings: Reading[];
}

/* What you can change */

const TOOLS = { claude: "Anthropic", google: "Google", opencode: "OpenCode" } as const;
export type Tool = keyof typeof TOOLS;
export const companyOf = (tool: Tool) => TOOLS[tool];
export const COMPANIES = [...new Set(SUBSIDIES.map((s) => s.company))];

const planName = z.string().refine((name) => SUBSIDIES.some((s) => s.plan === name), "That plan isn't on the list.");
const when = z.string().refine((s) => Number.isFinite(Date.parse(s)), "That date doesn't read.");
const promoSchema = z
  .object({ company: z.string().refine((c) => COMPANIES.includes(c)), times: z.number().min(0.1).max(20), from: when, to: when })
  .refine((p) => startOf(p.from) < endOf(p.to), "The offer ends before it starts.");
export type Promo = z.infer<typeof promoSchema>;

// Claude's holiday offer: usage counted half. https://support.claude.com/en/articles/19096155
export const HOLIDAY: Promo = { company: "Anthropic", times: 2, from: "2026-12-21T11:00:00-08:00", to: "2027-01-03T16:00:00-08:00" };

export const planSettingsSchema = z.object({
  /** Which plan you're on, where the tool doesn't say or says wrong. */
  chosen: z.object({ claude: planName.optional(), google: planName.optional(), opencode: planName.optional() }).default({}),
  /** OpenCode offers dozens of models. Off keeps to the two in OPENCODE_MODELS. */
  allOpenCode: z.boolean().default(false),
  /** Plans with no meter here, listed by what the chart says. */
  extra: z.array(planName).max(40).default([]),
  /** Your corrections, at the normal rate: the price a month, and the use it buys a month. */
  fixes: z.record(planName, z.object({ price: z.number().positive().max(100_000).optional(), monthly: z.number().positive().max(10_000_000).optional() })).default({}),
  promos: z.array(promoSchema).max(40).default([HOLIDAY]),
  share: z.boolean().default(false),
});
export type PlanSettings = z.infer<typeof planSettingsSchema>;

const settingsFile = (home: string) => join(home, "plans.json");
export function loadPlanSettings(home: string): PlanSettings {
  try {
    return planSettingsSchema.parse(JSON.parse(readFileSync(settingsFile(home), "utf8")));
  } catch {
    return planSettingsSchema.parse({});
  }
}
export function savePlanSettings(home: string, settings: unknown): PlanSettings {
  const clean = planSettingsSchema.parse(settings);
  writeFileSync(settingsFile(home), JSON.stringify(clean, null, 2));
  return clean;
}

// A day with no time starts at midnight and ends at the next one.
function startOf(date: string): number {
  return Date.parse(date.length === 10 ? `${date}T00:00:00` : date);
}
function endOf(date: string): number {
  return Date.parse(date.length === 10 ? `${date}T23:59:59` : date);
}
/** How many times further usage goes at a moment, with every offer running then. */
export const timesAt = (promos: Promo[], company: string, at: number) => promos.filter((p) => p.company === company && at >= startOf(p.from) && at < endOf(p.to)).reduce((n, p) => n * p.times, 1);

/* What a plan is worth */

// The chart's Claude figures were taken with the 2x offer counted.
const CHART_OFFER: Record<string, number> = { Anthropic: 2 };
const WEEKS_A_MONTH = 30.4 / 7;
// OpenCode's monthly dollars on DeepSeek V4.1 Flash and Hy4.1 flash, the two models used here, and each window's share of the month. https://opencode.ai/docs/go/
const GO_MONTH: Record<string, number> = { "OpenCode Go": 100, "OpenCode Go Plus": 200 };
const GO_SHARE = { session: 0.2, weekly: 0.5, monthly: 1 };

export const OPENCODE_MODELS = ["opencode-go/deepseek-v4.1-flash", "opencode-go/hy4-flash"];

/** A month's use on a plan at its normal rate: your correction, or else the chart. */
export function monthlyOf(name: string, fixes: PlanSettings["fixes"]): number | null {
  const fixed = fixes[name]?.monthly;
  if (fixed) return fixed;
  const found = SUBSIDIES.find((s) => s.plan === name);
  return found?.value ? (found.price * found.value) / (CHART_OFFER[found.company] ?? 1) : null;
}

/** The plan each tool is taken to be on. */
export function chosenPlans(settings: PlanSettings, meters: Meters): Record<Tool, string> {
  const said = SUBSIDIES.find((s) => s.plan === meters.claude?.plan)?.plan;
  return {
    claude: settings.chosen.claude ?? said ?? "Claude Pro",
    // Google and OpenCode don't tell T3 which plan it is, so the smallest is assumed.
    google: settings.chosen.google ?? "Google AI Pro",
    opencode: settings.chosen.opencode ?? "OpenCode Go",
  };
}

export interface PlanLine {
  plan: string;
  /** The most the tightest limit has left. Null when nothing says what 1% is worth. */
  upTo: number | null;
  note: string;
}

const KIND = { session: "5-hour", weekly: "weekly", monthly: "monthly" };
/** How far a meter must rise before a stretch says anything. */
export const AT_LEAST: Record<string, number> = { five_hour: 10, seven_day: 5 };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
/** A limit whose reset has passed since it was read is empty again. */
const usedNow = (w: Window, now: number) => (w.resetsAt && Date.parse(w.resetsAt) <= now ? 0 : w.usedPercent);
const ago = (ms: number) => (ms < 36e5 ? "" : ms < 864e5 ? `, meter read ${Math.floor(ms / 36e5)}h ago` : `, meter read ${Math.floor(ms / 864e5)} days ago`);

function line(plan: string, meter: Meter, now: number, worth: (w: Window) => number | null, about: string): PlanLine {
  const old = meter.readAt ? ago(now - Date.parse(meter.readAt)) : "";
  const full = meter.windows.find((w) => usedNow(w, now) >= 100);
  if (full) return { plan, upTo: 0, note: (full.resetsAt ? `Used up until ${day(full.resetsAt)}` : "Used up") + old };
  const left = meter.windows.flatMap((w) => {
    const rate = worth(w);
    return rate === null ? [] : [{ w, usd: (100 - usedNow(w, now)) * rate }];
  });
  if (!left.length) return { plan, upTo: null, note: "No figure yet" + old };
  const tightest = left.reduce((a, b) => (b.usd < a.usd ? b : a));
  return { plan, upTo: Math.round(tightest.usd), note: `${KIND[tightest.w.kind]} limit${about}${old}` };
}

/** Dollars 1% of each tool's limits is worth right now. `rates` is what was measured here for Claude, at the normal rate. */
export function worthOf(settings: PlanSettings, meters: Meters, rates: Record<string, number>, now: number): Record<Tool, (w: Window) => number | null> {
  const plans = chosenPlans(settings, meters);
  const offer = (company: string) => timesAt(settings.promos, company, now);
  return {
    claude: (w) => {
      // Your correction wins, then what was measured here, then the chart, which only gives a week.
      const monthly = monthlyOf(plans.claude, settings.fixes);
      const rate = measuredHere(settings, meters, rates) ? rates[w.id] : w.id === "seven_day" && monthly ? monthly / WEEKS_A_MONTH / 100 : undefined;
      return rate ? rate * offer("Anthropic") : null;
    },
    google: (w) => {
      const monthly = monthlyOf(plans.google, settings.fixes);
      return w.kind === "weekly" && monthly ? (monthly / WEEKS_A_MONTH / 100) * offer("Google") : null;
    },
    opencode: (w) => {
      const monthly = settings.fixes[plans.opencode]?.monthly ?? GO_MONTH[plans.opencode];
      return monthly ? (monthly * GO_SHARE[w.kind] * offer("OpenCode")) / 100 : null;
    },
  };
}

const measuredHere = (settings: PlanSettings, meters: Meters, rates: Record<string, number>) =>
  !settings.fixes[chosenPlans(settings, meters).claude]?.monthly && Boolean(meters.claude?.windows.some((w) => rates[w.id]));

export function planLines(settings: PlanSettings, meters: Meters, rates: Record<string, number>, now: number, measuredBy = ", measured here"): PlanLine[] {
  const { claude, opencode, antigravity } = meters;
  const plans = chosenPlans(settings, meters);
  const worth = worthOf(settings, meters, rates, now);
  const offer = (company: string) => timesAt(settings.promos, company, now);
  const withOffer = (company: string) => (offer(company) === 1 ? "" : `, with a ${offer(company)}x offer`);
  const from = (name: string) => (settings.fixes[name]?.monthly ? ", your figure" : ", from the chart");
  const lines: PlanLine[] = [];

  if (claude?.windows.length) {
    const about = measuredHere(settings, meters, rates) ? measuredBy : from(plans.claude);
    lines.push(line(plans.claude, claude, now, worth.claude, about + withOffer("Anthropic")));
  }
  if (opencode?.windows.length) lines.push(line(plans.opencode, opencode, now, worth.opencode, " on DeepSeek V4.1 Flash or Hy4.1 flash" + withOffer("OpenCode")));
  const pool = (prefix: string) => antigravity && { ...antigravity, windows: antigravity.windows.filter((w) => w.id.startsWith(prefix)) };
  const gemini = pool("gemini");
  const others = pool("3p");
  if (gemini?.windows.length) lines.push(line(plans.google, gemini, now, worth.google, from(plans.google) + withOffer("Google")));
  if (others?.windows.length) lines.push(line("Antigravity's Claude and GPT", others, now, () => null, ""));

  for (const name of settings.extra) {
    const { company } = SUBSIDIES.find((s) => s.plan === name)!;
    const monthly = monthlyOf(name, settings.fixes);
    lines.push({ plan: name, upTo: monthly === null ? null : Math.round(monthly * offer(company)), note: monthly === null ? "Not measured" : `a month${from(name)}${withOffer(company)}` });
  }
  return lines;
}

/* Measuring, from files on this computer */

const parse = (text: string): any => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

async function* linesOf(file: string) {
  yield* createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Infinity });
}

export const t3Home = () => process.env.T3CODE_HOME?.trim() || join(homedir(), ".t3");

/** Every Claude reply on this computer, priced with T3's price list. */
export async function claudeSpend(since = 0): Promise<Spend[]> {
  const prices = JSON.parse(readFileSync(join(t3Home(), "userdata", "usage-model-rates.json"), "utf8")).document;
  const root = join(homedir(), ".claude", "projects");
  const replies = new Map<string, Spend>();
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".jsonl")) continue;
    // A log last written before the first meter reading can't change any rate.
    if (statSync(join(entry.parentPath, entry.name)).mtimeMs < since) continue;
    for await (const line of linesOf(join(entry.parentPath, entry.name))) {
      if (!line.includes('"usage"')) continue;
      const row = parse(line);
      const u = row?.type === "assistant" && row.message?.usage;
      const p = u && prices[row.message.model];
      if (!p) continue;
      const hour = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
      const usd =
        (u.input_tokens ?? 0) * p.input_cost_per_token +
        (u.output_tokens ?? 0) * p.output_cost_per_token +
        (u.cache_read_input_tokens ?? 0) * (p.cache_read_input_token_cost ?? 0) +
        ((u.cache_creation_input_tokens ?? 0) - hour) * (p.cache_creation_input_token_cost ?? 0) +
        hour * (p.cache_creation_input_token_cost_above_1hr ?? p.cache_creation_input_token_cost ?? 0);
      const id = `${row.message.id}:${row.requestId ?? ""}`;
      // One reply is logged once per block, each time with the usage so far.
      if (usd > (replies.get(id)?.usd ?? -1)) replies.set(id, { at: Date.parse(row.timestamp), usd, model: row.message.model });
    }
  }
  return [...replies.values()].sort((a, b) => a.at - b.at);
}

/** How full Claude's plan was, and when. T3 logs the meter with each reply. */
export async function claudeReadings(): Promise<Reading[]> {
  const dir = join(t3Home(), "userdata", "logs", "provider");
  const readings: Reading[] = [];
  for (const name of readdirSync(dir)) {
    for await (const line of linesOf(join(dir, name))) {
      if (!line.includes('"rate_limit_event"')) continue;
      const at = Date.parse(line.slice(1, line.indexOf("]")));
      const payload = parse(line.slice(line.indexOf("{")))?.event?.payload;
      if (payload?.type !== "rate_limit_event") continue;
      for (const [limit, w] of Object.entries<any>(payload.rate_limit_info?.unifiedWindows ?? {})) {
        if (typeof w.utilization === "number" && w.resetsAt) readings.push({ at, limit, percent: w.utilization * 100, resetsAt: w.resetsAt });
      }
    }
  }
  return readings.sort((a, b) => a.at - b.at);
}

/** The slow part, apart so that changing a setting doesn't redo it. */
export async function scanLogs(): Promise<Scan> {
  try {
    const readings = await claudeReadings();
    return { readings, spend: await claudeSpend(readings[0]?.at) };
  } catch {
    // No Claude logs or price list on this computer.
    return { readings: [], spend: [] };
  }
}

export const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Dollars as Claude's meter counted them, so every rate is the normal one. */
export const asCounted = (spend: Spend[], promos: Promo[]) => spend.map((r) => ({ ...r, usd: r.usd / timesAt(promos, "Anthropic", r.at) }));

/** One measurement per window where the meter rose far enough to read. */
export function measure(spend: Spend[], readings: Reading[], atLeast: number): Stretch[] {
  const windows = new Map<number, Reading[]>();
  for (const r of readings) {
    // Reset times wobble by a few seconds between readings.
    const key = Math.round(r.resetsAt / 600);
    windows.set(key, [...(windows.get(key) ?? []), r]);
  }
  return [...windows.values()].flatMap((list) => {
    const first = list[0];
    const last = list.reduce((top, r) => (r.percent >= top.percent ? r : top), first);
    const rose = last.percent - first.percent;
    if (rose < atLeast) return [];
    const byModel = new Map<string, number>();
    let usd = 0;
    for (const r of spend) {
      if (r.at <= first.at || r.at > last.at) continue;
      usd += r.usd;
      byModel.set(r.model, (byModel.get(r.model) ?? 0) + r.usd);
    }
    const top = [...byModel].sort((a, b) => b[1] - a[1])[0];
    return [{ from: first.at, rose, usd, rate: usd / rose, top: top ? `${top[0]} ${Math.round((top[1] / usd) * 100)}%` : "nothing logged" }];
  });
}

export function ratesFrom({ spend, readings }: Scan, promos: Promo[]) {
  const counted = asCounted(spend, promos);
  return Object.entries(AT_LEAST).flatMap(([limit, atLeast]) => {
    const stretches = measure(counted, readings.filter((r) => r.limit === limit), atLeast);
    return stretches.length ? [{ limit, rate: median(stretches.map((s) => s.rate)), stretches: stretches.length }] : [];
  });
}

export function readMeters(): Meters {
  const snapshot = (name: string): Meter | undefined => {
    try {
      const { usageLimits, auth } = JSON.parse(readFileSync(join(t3Home(), "caches", `${name}.json`), "utf8"));
      return usageLimits?.windows && { windows: usageLimits.windows, readAt: usageLimits.checkedAt, plan: auth?.type };
    } catch {
      return undefined;
    }
  };
  return { claude: snapshot("claudeAgent"), opencode: snapshot("opencode"), antigravity: snapshot("antigravity") };
}

/* Sharing */

export interface Figure {
  plan: string;
  /** five_hour and seven_day are dollars for 1% of that limit. */
  kind: string;
  value: number;
  reports: number;
}
/** A figure from fewer senders than this is too easy to fake. */
const ENOUGH = 3;

/** What others measured for your Claude plan, to use until you've measured your own. */
export function borrowed(figures: readonly Figure[], plan: string): Record<string, number> {
  return Object.fromEntries(figures.filter((f) => f.plan === plan && f.reports >= ENOUGH && f.kind in AT_LEAST && f.value > 0).map((f) => [f.kind, f.value]));
}

export async function fetchFigures(url = REPORT_URL.replace(/report$/, "figures")): Promise<Figure[]> {
  if (!url.startsWith("https://")) return [];
  const reply = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const list = reply.ok ? await reply.json() : [];
  return Array.isArray(list) ? list.filter((f) => typeof f?.plan === "string" && typeof f.kind === "string" && Number.isFinite(f.value) && Number.isFinite(f.reports)) : [];
}

/** Where shared numbers go, and only while sharing is on. The server is in ../server. Empty sends nothing. */
export const REPORT_URL: string = "https://model-kit-reports.lidaniel645.workers.dev/report";

/** Everything sharing would send: figures and names from the chart's list. No account, paths, prompts or ids. */
export function reportOf(settings: PlanSettings, meters: Meters, scan: Scan, now: number) {
  const plans = chosenPlans(settings, meters);
  return {
    version: 1,
    day: new Date(now).toISOString().slice(0, 10),
    chart: SUBSIDIES_COPIED,
    measured: ratesFrom(scan, settings.promos).map(({ limit, rate, stretches }) => ({ plan: plans.claude, limit, dollarsPerPercent: Math.round(rate * 1000) / 1000, stretches })),
    fixes: settings.fixes,
    offers: settings.promos,
  };
}

export async function sendReport(report: object, url = REPORT_URL): Promise<boolean> {
  if (!url.startsWith("https://")) return false;
  const reply = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report), signal: AbortSignal.timeout(15_000) });
  return reply.ok;
}

export interface PlanView {
  lines: PlanLine[];
  settings: PlanSettings;
  chosen: Record<Tool, string>;
  /** Null until the logs have been read. */
  report: ReturnType<typeof reportOf> | null;
}

/** What 1% of each Claude limit was measured at here. */
export const ratesOf = (scan: Scan | null, promos: Promo[]): Record<string, number> => Object.fromEntries((scan ? ratesFrom(scan, promos) : []).map((r) => [r.limit, r.rate]));

export function viewPlans(settings: PlanSettings, meters: Meters, scan: Scan | null, now = Date.now(), figures: readonly Figure[] = []): PlanView {
  const mine = ratesOf(scan, settings.promos);
  const rates = { ...borrowed(figures, chosenPlans(settings, meters).claude), ...mine };
  return {
    lines: planLines(settings, meters, rates, now, Object.keys(mine).length ? ", measured here" : ", as others measured it"),
    settings,
    chosen: chosenPlans(settings, meters),
    report: scan && reportOf(settings, meters, scan, now),
  };
}
