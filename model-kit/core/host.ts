// Everything a desktop app needs to run the kit.
import { readCatalog } from "./catalog.ts";
import { setCatalog } from "./models.ts";
import { loadPlanSettings, readMeters, savePlanSettings, scanLogs, sendReport, viewPlans, type Meters, type Scan } from "./plans.ts";

/** `dir` is where your plan changes are kept. A demo gives made-up meters, and then no files of yours are read. */
export function createModelKit(dir: string, demo?: { meters: Meters; scan: Scan }) {
  let settings = demo ? savePlanSettings(dir, { promos: [] }) : loadPlanSettings(dir);
  let scan: Scan | null = demo?.scan ?? null;
  let catalog = demo ? [] : readCatalog();
  setCatalog(catalog);
  let sentOn = "";
  const plans = () => viewPlans(settings, demo?.meters ?? readMeters(), scan);

  async function share() {
    const { report, settings } = plans();
    if (!settings.share || !report || report.day === sentOn) return;
    if (await sendReport(report).catch(() => false)) sentOn = report.day;
  }

  return {
    state: () => ({ plans: plans(), catalog }),
    save: (next: unknown) => void (settings = savePlanSettings(dir, next)),
    /** Reads T3's list and the logs again. Slow, so don't make the window wait for it. */
    async refresh(onChange: () => void) {
      if (demo) return;
      setCatalog((catalog = readCatalog()));
      scan = await scanLogs();
      onChange();
      await share();
    },
  };
}
