// The free Cloudflare server that collects shared plan figures and returns the middle one.
import { SUBSIDIES } from "../core/subsidies.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
}
export interface Env {
  DB: { prepare(sql: string): Statement };
  /** Secret. Scrambles addresses, so they can't be worked back out. */
  SALT?: string;
}

const PLANS = new Set(SUBSIDIES.map((s) => s.plan));
const LIMITS = new Set(["five_hour", "seven_day"]);
const BIGGEST = 20_000;
const DAYS_COUNTED = 30;

const within = (n: unknown, low: number, high: number): n is number => typeof n === "number" && n >= low && n <= high;
const today = (ago = 0) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);

/** Keeps only what's on the list and believable. Everything else in a report is dropped. */
export function accepted(report: any) {
  const rates = (Array.isArray(report?.measured) ? report.measured.slice(0, 10) : []).filter(
    (m: any) => PLANS.has(m?.plan) && LIMITS.has(m.limit) && within(m.dollarsPerPercent, 0.001, 1000) && within(m.stretches, 1, 100_000),
  ) as { plan: string; limit: string; dollarsPerPercent: number }[];
  const fixes = Object.entries<any>(report?.fixes ?? {}).slice(0, 40).flatMap(([plan, fix]) => {
    const price = within(fix?.price, 0.01, 100_000) ? fix.price : null;
    const monthly = within(fix?.monthly, 0.01, 10_000_000) ? fix.monthly : null;
    return PLANS.has(plan) && (price ?? monthly) !== null ? [{ plan, price, monthly }] : [];
  });
  return { rates, fixes };
}

/** One sender counts once a day, and can't be followed from one day to the next. */
async function senderOf(address: string, salt: string, day: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}|${day}|${address}`));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

async function figures(db: Env["DB"]) {
  const { results } = await db.prepare("SELECT plan, kind, value FROM figures WHERE day >= ? ORDER BY day DESC LIMIT 20000").bind(today(DAYS_COUNTED)).all<{ plan: string; kind: string; value: number }>();
  const groups = new Map<string, number[]>();
  for (const r of results) groups.set(`${r.plan}|${r.kind}`, [...(groups.get(`${r.plan}|${r.kind}`) ?? []), r.value]);
  return [...groups].map(([key, values]) => {
    const [plan, kind] = key.split("|");
    return { plan, kind, value: median(values), reports: values.length };
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === "GET" && pathname === "/figures") return Response.json(await figures(env.DB));
    if (request.method !== "POST" || pathname !== "/report") return new Response("Not found", { status: 404 });
    if (!env.SALT) return new Response("Not set up", { status: 503 });

    const text = await request.text();
    if (text.length > BIGGEST) return new Response("Too big", { status: 413 });
    let report: unknown;
    try {
      report = JSON.parse(text);
    } catch {
      return new Response("Not JSON", { status: 400 });
    }
    const { rates, fixes } = accepted(report);
    const day = today();
    const sender = await senderOf(request.headers.get("cf-connecting-ip") ?? "", env.SALT, day);
    const rows = [
      ...rates.map((r) => [r.plan, r.limit, r.dollarsPerPercent] as const),
      ...fixes.flatMap((f) => [...(f.price === null ? [] : [[f.plan, "price", f.price] as const]), ...(f.monthly === null ? [] : [[f.plan, "monthly", f.monthly] as const])]),
    ];
    for (const [plan, kind, value] of rows) await env.DB.prepare("INSERT OR REPLACE INTO figures (day, sender, plan, kind, value) VALUES (?, ?, ?, ?, ?)").bind(day, sender, plan, kind, value).run();
    return Response.json({ kept: rows.length });
  },
};
