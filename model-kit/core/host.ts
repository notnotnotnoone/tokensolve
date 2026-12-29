// Everything a desktop app needs to run the kit.
import { readCatalog } from "./catalog.ts";
import { setCatalog } from "./models.ts";
import { brokeWhy, dollarsPerMillion, limitsOf, readPrices, spentOf, type Price, type Share, type Used } from "./wallet.ts";
import type { Tool } from "./plans.ts";
import { loadPlanSettings, readMeters, ratesOf, savePlanSettings, scanLogs, sendReport, viewPlans, type Meters, type Scan } from "./plans.ts";

/** `dir` is where your plan changes are kept. A demo gives made-up meters, and then no files of yours are read. */
export function createModelKit(dir: string, demo?: { meters: Meters; scan: Scan; prices: Record<string, Price> }) {
  let settings = demo ? savePlanSettings(dir, { promos: [] }) : loadPlanSettings(dir);
  let scan: Scan | null = demo?.scan ?? null;
  let catalog = demo ? [] : readCatalog();
  setCatalog(catalog);
  let prices = demo ? demo.prices : readPrices();
  let sentOn = "";
  const meters = () => demo?.meters ?? readMeters();
  const plans = () => viewPlans(settings, meters(), scan);
  const limits = () => limitsOf(settings, meters(), ratesOf(scan, settings.promos), Date.now());

  async function share() {
    const { report, settings } = plans();
    if (!settings.share || !report || report.day === sentOn) return;
    if (await sendReport(report).catch(() => false)) sentOn = report.day;
  }

  return {
    state: () => ({ plans: plans(), catalog, limits: limits() }),
    dollarsPerMillion: (model: string) => dollarsPerMillion(model, prices),
    /** Why a shared budget can't pay for another run. Null when it can. */
    broke: (shares: Share[], spent: Partial<Record<string, number>>, tool: Tool | null, model: string) => brokeWhy(shares, spent, settings, meters(), ratesOf(scan, settings.promos), Date.now(), tool, model, prices),
    /** Dollars per plan for tokens used, at API list price. */
    cost: (used: Used[]) => spentOf(used, prices),
    save: (next: unknown) => void (settings = savePlanSettings(dir, next)),
    /** Reads T3's list and the logs again. Slow, so don't make the window wait for it. */
    async refresh(onChange: () => void) {
      if (demo) return;
      setCatalog((catalog = readCatalog()));
      prices = readPrices();
      scan = await scanLogs();
      onChange();
      await share();
    },
  };
}
