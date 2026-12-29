// Everything a desktop app needs to run the kit.
import { readCatalog } from "./catalog.ts";
import { candidatesFrom } from "./hire.ts";
import { allModels, MODELS, setCatalog, type Effort, type ModelInfo } from "./models.ts";
import { brokeWhy, dollarsPerMillion, leftIn, limitsOf, walletsOf, readPrices, spentOf, type Price, type Share, type Used } from "./wallet.ts";
import type { Tool } from "./plans.ts";
import { loadPlanSettings, readMeters, borrowed, chosenPlans, fetchFigures, OPENCODE_MODELS, ratesOf, savePlanSettings, scanLogs, sendReport, viewPlans, type Figure, type Meters, type Scan } from "./plans.ts";

/** `dir` is where your plan changes are kept. A demo gives made-up meters, and then no files of yours are read. */
export function createModelKit(dir: string, demo?: { meters: Meters; scan: Scan; prices: Record<string, Price> }) {
  let settings = demo ? savePlanSettings(dir, { promos: [] }) : loadPlanSettings(dir);
  let scan: Scan | null = demo?.scan ?? null;
  let listed: ModelInfo[] = demo ? [] : readCatalog();
  let catalog: ModelInfo[] = [];
  const show = () => setCatalog((catalog = (listed.length ? listed : MODELS).filter((m) => settings.allOpenCode || m.provider !== "opencode" || OPENCODE_MODELS.includes(m.id))));
  show();
  let figures: Figure[] = [];
  let prices = demo ? demo.prices : readPrices();
  let sentOn = "";
  const meters = () => demo?.meters ?? readMeters();
  const rates = () => ({ ...borrowed(figures, chosenPlans(settings, meters()).claude), ...ratesOf(scan, settings.promos) });
  const plans = () => viewPlans(settings, meters(), scan, Date.now(), figures);
  const limits = () => limitsOf(settings, meters(), rates(), Date.now());

  async function share() {
    const { report, settings } = plans();
    if (!settings.share || !report || report.day === sentOn) return;
    if (await sendReport(report).catch(() => false)) sentOn = report.day;
  }

  return {
    state: () => ({ plans: plans(), catalog, limits: limits() }),
    dollarsPerMillion: (model: string) => dollarsPerMillion(model, prices),
    /** Why a shared budget can't pay for another run. Null when it can. */
    broke: (shares: Share[], spent: Partial<Record<string, number>>, tool: Tool | null, model: string, keep = 0) => brokeWhy(shares, spent, settings, meters(), rates(), Date.now(), tool, model, prices, keep),
    /** The shared plans with more than `keep` of their share still to spend. */
    payable: (shares: Share[], spent: Partial<Record<string, number>>, keep = 0): Tool[] => {
      const now = Date.now();
      return walletsOf(shares, settings, meters(), rates(), now)
        .filter((w) => w.usd !== null && leftIn(w, spent[w.tool] ?? 0, meters(), now) > w.usd * keep)
        .map((w) => w.tool);
    },
    candidates: (effort: Effort, kind: "research" | "general") => candidatesFrom(allModels(), effort, kind, prices),
    /** Dollars per plan for tokens used, at API list price. */
    cost: (used: Used[]) => spentOf(used, prices),
    save: (next: unknown) => {
      settings = savePlanSettings(dir, next);
      show();
    },
    /** Reads T3's list and the logs again. Slow, so don't make the window wait for it. */
    async refresh(onChange: () => void) {
      if (demo) return;
      listed = readCatalog();
      show();
      // Only asked for by someone who shares.
      if (settings.share) figures = await fetchFigures().catch(() => figures);
      prices = readPrices();
      scan = await scanLogs();
      onChange();
      await share();
    },
  };
}
