// The desktop window around the engine. `--fake` runs a demo with stand-in agents, for free.
import { existsSync, mkdirSync, mkdtempSync, renameSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { z } from "zod";
import { createComa } from "../backend/coma.ts";
import { command } from "../backend/command.ts";
import { createCredit } from "../backend/credit.ts";
import { demo } from "../backend/demo.ts";
import { FLEXROUTER_PROVIDER, NO_FLEXROUTER, readFlexrouter } from "../backend/flexrouter.ts";
import { startSchema } from "../backend/hunt.ts";
import { createHunter } from "../backend/hunter.ts";
import { createLean, type Lean } from "../backend/lean.ts";
import { openLibrary } from "../backend/library.ts";
import { createLynxpace, diveEtas, findLynxpace, launchLynxpace } from "../backend/lynxpace.ts";
import { countDive } from "../backend/meter.ts";
import { choose, outlook, type Choose, type Market, type Situation } from "../backend/models.ts";
import type { AnyRole } from "../backend/types.ts";
import type { Pick } from "../model-kit/core/models.ts";
import type { Share } from "../model-kit/core/wallet.ts";
import { createModelKit } from "../model-kit/core/host.ts";
import type { Meters } from "../model-kit/core/plans.ts";
import { createProjectos } from "../backend/projectos.ts";
import { loadHuntPrompts, loadPrompts } from "../backend/prompts.ts";
import { createRunner } from "../backend/runner.ts";
import { findCloud, loadSettings, saveSettings, settingsSchema, T3_COMMAND } from "../backend/setup.ts";
import { createShifts } from "../backend/shifts.ts";
import { createT3 } from "../backend/t3.ts";
import { borrowPickFor, readBorrowEntries } from "../backend/tokenshare.ts";
import { launchSchema, shareSchema } from "../backend/types.ts";
import { toolOf } from "../model-kit/core/wallet.ts";
import { MODELS } from "../backend/models.ts";
import type { AppState, Commands, Reply } from "../src/lib/api.ts";

// A Mac app opened from the Dock doesn't get your terminal's PATH, so gh, t3 and node go missing.
if (process.platform === "darwin") process.env.PATH = [process.env.PATH, "/opt/homebrew/bin", "/usr/local/bin", join(homedir(), ".local", "bin")].join(":");

const fake = process.argv.includes("--fake");
const home = fake ? mkdtempSync(join(tmpdir(), "tokensolve-demo-")) : (process.env.TOKENSOLVE_HOME ?? join(app.getPath("appData"), "TokenSolve"));
// Saved work from before the app was renamed. TODO: drop once nobody has the old folder.
const before = join(app.getPath("appData"), "Math Harness");
if (!fake && !process.env.TOKENSOLVE_HOME && !existsSync(home) && existsSync(before)) renameSync(before, home);
mkdirSync(home, { recursive: true });
app.setPath("userData", join(home, "window"));

const one = z.object({ id: z.string() });
const tokens = z.number().positive().max(200_000_000);
const funding = one.extend({ tokens });
const cards = funding.extend({ items: z.array(z.string()).min(1).max(20), shares: launchSchema.shape.shares });
const sharing = one.extend({ percent: shareSchema.shape.percent });
const chosen = settingsSchema.omit({ repo: true });

async function start(): Promise<void> {
  const library = openLibrary(home);
  const divesDir = join(home, "dives");
  mkdirSync(divesDir, { recursive: true });
  let settings = loadSettings(home);
  let win: BrowserWindow | null = null;
  let problem: string | null = null;
  // ProjectOS is reached only through its `hos` command. The demo never touches it.
  const projectos = createProjectos();
  let projectosReady = false;
  // coma only gets asked to keep awake when the owner ticks that option on a start.
  const coma = createComa();
  let comaStatus: AppState["power"] = null;
  let comaShown = "none";
  // LynxPace is a read-only feed: its ETA for each running dive, and whether it can be started from here.
  const lynx = createLynxpace();
  let lynxInfo: AppState["lynx"] = { running: false, canStart: false, etas: {}, allDoneByIso: null };
  let lynxShown = "";
  // flexrouter as the worker provider: only offered when T3 Code has its ACP agent and the service answers.
  let flexInfo: AppState["flexrouter"] = NO_FLEXROUTER;
  let flexShown = "";
  const refreshFlexrouter = async () => {
    if (fake) return;
    const next = await readFlexrouter();
    const text = JSON.stringify(next);
    if (text === flexShown) return;
    flexShown = text;
    flexInfo = next;
    onChange();
  };
  // The demo shows made-up meters and leaves your files alone.
  const pretend: Meters = {
    claude: { windows: [{ id: "five_hour", kind: "session", usedPercent: 20 }] },
    antigravity: { windows: [{ id: "gemini-weekly", kind: "weekly", usedPercent: 0 }] },
  };
  const readings = [0, 1].map((i) => ({ at: i + 1, limit: "five_hour", percent: i * 50, resetsAt: 600 }));
  // Cheap on purpose, so a whole demo plan comes to a sensible number of tokens.
  const prices = Object.fromEntries(MODELS.filter((m) => m.provider === "claudeAgent").map((m) => [m.id, { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.6 }]));
  const kit = createModelKit(home, fake ? { meters: pretend, scan: { readings, spend: [{ at: 2, usd: 15, model: "demo" }] }, prices } : undefined);
  // A tenth of each share is held back for the jobs that check the answer.
  const keep = (role: AnyRole) => (role === "referee" || role === "rechecker" ? 0 : 0.1);
  const market: Market = {
    candidates: kit.candidates,
    // A token budget stays on Claude, so nothing you didn't share gets spent.
    tools: ({ shares, spent }: Situation, role) => (shares ? kit.payable(shares, spent ?? {}, keep(role)) : ["claude"]),
    price: kit.dollarsPerMillion,
  };
  function cantPay(shares: Share[], spent: Partial<Record<string, number>>, hired: Pick, role: AnyRole): string | null {
    if (!hired.blocked) return kit.broke(shares, spent, toolOf(hired.provider, hired.model), hired.model, keep(role));
    // Nothing to hire usually means the money ran out, so say that if it did.
    const reasons = shares.map((s) => kit.broke(shares, spent, s.tool, hired.model, keep(role)));
    return reasons.every((r) => r?.startsWith("Your ") || r?.startsWith("The rest")) ? reasons[0] : hired.blocked;
  }
  const state = (): AppState => ({ hunts: library.hunts(), dives: library.dives(), settings: { name: settings.name, mode: settings.mode, models: settings.models }, problem, demo: fake, projectos: { available: !fake && projectosReady }, coma: { available: !fake && coma.available() }, power: comaStatus, borrow: { entries: fake ? [] : readBorrowEntries() }, flexrouter: flexInfo, lynx: lynxInfo, ...kit.state(), outlook: outlook(settings, market) });
  const onChange = () => win && !win.isDestroyed() && win.webContents.send("tokensolve:state", state());
  // `coma check` is cheap and local. Only send a new state to the window when something changed.
  const refreshComa = async () => {
    if (fake) return;
    const next = await coma.status();
    const text = JSON.stringify(next);
    if (text === comaShown) return;
    comaShown = text;
    comaStatus = next ? { mode: next.mode, battery: next.battery, why: next.why } : null;
    onChange();
  };
  // Polls LynxPace's local feed. Only sends a new state to the window when the numbers change.
  const refreshLynx = async () => {
    if (fake) return;
    const snap = await lynx.state();
    const running = library.dives().filter((d) => !d.end).map((d) => d.id);
    const next: AppState["lynx"] = {
      running: Boolean(snap),
      canStart: Boolean(findLynxpace()),
      etas: snap ? diveEtas(snap, running) : {},
      allDoneByIso: snap?.allDoneByIso ?? null,
    };
    const text = JSON.stringify(next);
    if (text === lynxShown) return;
    lynxShown = text;
    lynxInfo = next;
    onChange();
  };
  const refreshProjectos = () => {
    if (fake) return;
    void projectos.available().then((ok) => {
      if (ok === projectosReady) return;
      projectosReady = ok;
      onChange();
    }, () => {});
  };

  const gh = command("gh");
  let connect = async (): Promise<void> => {};
  function real() {
    let lean: Promise<Lean> | null = null;
    let repo = settings.repo ?? "";
    // Found on first use and after a failure, so starting offline doesn't leave it broken.
    const cloud = () =>
      (lean ??= findCloud(gh, settings.repo).then((found) => {
        problem = "problem" in found ? found.problem : null;
        onChange();
        if ("problem" in found) {
          lean = null;
          throw new Error(found.problem);
        }
        repo = found.repo;
        return createLean(gh, repo);
      }));
    const away = (error: unknown) => ({ ok: false as const, kind: "unchecked" as const, why: error instanceof Error ? error.message : String(error) });
    connect = () => cloud().then(() => {}, () => void setTimeout(connect, 30_000));
    const checker: Lean = {
      checkStatement: (statement) => cloud().then((l) => l.checkStatement(statement), away),
      checkProof: (statement, proof, pieces) => cloud().then((l) => l.checkProof(statement, proof, pieces), (error) => ({ main: away(error), pieces: {} })),
    };
    return {
      t3: createT3(command(T3_COMMAND)),
      gh,
      lean: checker,
      count: async (id: string) => {
        const { spent, used } = await countDive(divesDir, id);
        return { spent, cost: kit.cost(used) };
      },
      checkCommand: (dir: string) => `node "${join(app.getAppPath(), "dist-app", "check.cjs").replaceAll("\\", "/")}" ${repo} "${dir.replaceAll("\\", "/")}" Dive.your_piece Dive.another_piece`,
      sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    };
  }
  const world = fake ? demo(divesDir) : real();
  const prompts = join(app.getAppPath(), "prompts");
  // Read each time the app starts or edits: says how an agent calls `hos` on this computer.
  const hosCommand = () => projectos.command();
  const prompt = loadPrompts(prompts, hosCommand);
  const shifts = createShifts(world.t3, divesDir, world.sleep);
  // Read each time, so a new choice applies from the next shift.
  const pick: Choose = (role, situation) => choose(settings, role, situation, market);
  const shared = { library, divesDir, shifts, count: world.count, now: Date.now, choose: pick, onChange, borrowPick: (id: string, role: AnyRole) => borrowPickFor(id, role) };
  const runner = createRunner({
    ...shared,
    prompt,
    lean: world.lean,
    checkCommand: world.checkCommand,
    sleep: world.sleep,
    // Workers on flexrouter spend free-tier quota, not a share of your plans.
    broke: (dive, hired, role) => (hired.provider === FLEXROUTER_PROVIDER ? null : cantPay(dive.shares!, dive.cost?.usd ?? {}, hired, role)),
    // The dive is over: `hos done` turns the box green when a proof won, otherwise the box says how it ended.
    projectosEnd: (dive) => {
      const box = dive.projectosBox;
      if (!box) return;
      if (dive.end === "solved") {
        void projectos.done(box).catch(() => {});
        return;
      }
      const word = dive.end === "out_of_time" ? "ran out of time" : dive.end === "hard_wall" ? "hit a hard wall" : dive.end === "beaten" ? "already solved by someone else" : dive.end === "misread" ? "misread" : String(dive.end);
      const next = dive.summary || dive.why || "";
      void projectos.update(box, next ? [`Ended: ${word}`, next] : [`Ended: ${word}`]).catch(() => {});
    },
  });
  const hunter = createHunter({ ...shared, prompt: loadHuntPrompts(prompts, hosCommand), launch: runner.launch, broke: (hunt, hired, role) => (hired.provider === FLEXROUTER_PROVIDER ? null : cantPay(hunt.shares!, hunt.cost?.usd ?? {}, hired, role)) });
  const credit = createCredit({ ...shared, prompt, gh: world.gh, name: () => settings.name });

  const known = (url: string) =>
    url.startsWith("https://app.t3.codes/") ||
    library.dives().some((d) => [d.source, d.credit?.url, d.credit?.published].includes(url)) ||
    library.hunts().some((h) => h.problems.some((p) => p.source === url) || h.papers.some((p) => p.url === url));

  const commands: { [K in keyof Commands]: (args: unknown) => string | void | Promise<string | void> } = {
    state: () => {},
    startHunt: async (args) => {
      const { projectos: report, coma: awake, borrow: borrowId, workers: workerBucket, ...rest } = (args ?? {}) as Record<string, unknown>;
      const input = startSchema.parse(rest);
      // Borrowing only from an entry T3 Code really has, chosen from what the window was shown.
      const borrowed = typeof borrowId === "string" && borrowId ? readBorrowEntries().find((entry) => entry.id === borrowId) : null;
      if (borrowId && !borrowed) throw new Error("That TokenShare quota is no longer offered. Pick another entry or Off.");
      // Workers only on a bucket flexrouter advertised and the window was shown.
      const workers = typeof workerBucket === "string" && workerBucket ? workerBucket : null;
      if (workers && !(flexInfo.available && flexInfo.buckets.includes(workers))) throw new Error("That flexrouter bucket isn't offered right now. Pick another or Off.");
      // One click on "Report progress to ProjectOS" makes the box first, so every prompt can name it.
      const box = report ? await projectos.addBox(input.ask.trim() || (input.kind === "solve" ? "Problem search" : "Paper search")) : null;
      if (awake && !fake) coma.wake();
      return hunter.start({ ...input, projectosBox: box, borrow: borrowed?.id ?? null, workers });
    },
    moreHunt: (args) => hunter.more(one.parse(args).id),
    stopHunt: (args) => hunter.stop(one.parse(args).id),
    fundHunt: (args) => {
      const { id, tokens } = funding.parse(args);
      hunter.fund(id, tokens);
    },
    retryHunt: (args) => hunter.retry(one.parse(args).id),
    closeHunt: (args) => {
      const { id } = one.parse(args);
      hunter.close(id);
      const box = library.hunt(id)?.projectosBox;
      if (box) void projectos.done(box).catch(() => {});
    },
    launchCards: async (args) => {
      const { id, items, tokens, shares } = cards.parse(args);
      const hunt = library.hunt(id);
      let boxes: (string | null)[] = items.map(() => null);
      // A search that reports to ProjectOS gives each problem launched from it its own box.
      if (hunt?.projectosBox) {
        boxes = await Promise.all(
          items.map((item) => {
            const found = hunt.problems.find((p) => p.id === item) ?? hunt.papers.find((p) => p.id === item);
            const title = found?.name || (found && "title" in found ? found.title : item);
            return projectos.addBox(title);
          }),
        );
      }
      return items.map((item, i) => hunter.dive(id, item, tokens, false, shares, boxes[i], hunt?.borrow ?? null, hunt?.workers ?? null))[0];
    },
    launch: async (args) => {
      const { projectos: report, coma: awake, borrow: borrowId, workers: workerBucket, ...rest } = (args ?? {}) as Record<string, unknown>;
      const input = launchSchema.parse(rest);
      const borrowed = typeof borrowId === "string" && borrowId ? readBorrowEntries().find((entry) => entry.id === borrowId) : null;
      if (borrowId && !borrowed) throw new Error("That TokenShare quota is no longer offered. Pick another entry or Off.");
      const workers = typeof workerBucket === "string" && workerBucket ? workerBucket : null;
      if (workers && !(flexInfo.available && flexInfo.buckets.includes(workers))) throw new Error("That flexrouter bucket isn't offered right now. Pick another or Off.");
      const box = report ? await projectos.addBox(input.name) : null;
      if (awake && !fake) coma.wake();
      return runner.launch(input, undefined, box, borrowed?.id ?? null, workers);
    },
    stop: (args) => runner.stop(one.parse(args).id),
    fund: (args) => {
      const { id, tokens } = funding.parse(args);
      runner.fund(id, tokens);
    },
    addShare: (args) => {
      const { id, percent } = sharing.parse(args);
      if (library.hunt(id)) hunter.addShare(id, percent);
      else runner.addShare(id, percent);
    },
    bury: (args) => runner.bury(one.parse(args).id),
    retry: (args) => runner.retry(one.parse(args).id),
    writeUp: (args) => credit.write(one.parse(args).id),
    publish: (args) => credit.publish(one.parse(args).id),
    showFiles: (args) => void shell.openPath(credit.pack(one.parse(args).id)),
    saveSettings: (args) => {
      settings = saveSettings(home, { ...settings, ...chosen.parse(args) });
      onChange();
    },
    savePlans: (args) => {
      kit.save(args);
      onChange();
    },
    open: (args) => {
      const { url } = z.object({ url: z.string() }).parse(args);
      if (!/^https?:\/\//.test(url) || !known(url)) throw new Error("That link isn't one of yours.");
      void shell.openExternal(url);
    },
    startLynxpace: () => {
      if (fake) throw new Error("LynxPace isn't part of the demo.");
      const program = findLynxpace();
      if (!program) throw new Error("LynxPace isn't on PATH. Install its `lynxpace` command first.");
      launchLynxpace(program);
      // Its feed comes up a moment after the process starts.
      for (const ms of [1_500, 4_000, 8_000]) setTimeout(() => void refreshLynx(), ms);
    },
  };
  ipcMain.handle("tokensolve:invoke", async (event, name: string, args: unknown): Promise<Reply> => {
    if (event.sender !== win?.webContents || !Object.hasOwn(commands, name)) return { ok: false, error: "The app didn't understand that." };
    try {
      const id = (await commands[name as keyof Commands](args)) || undefined;
      return { ok: true, state: state(), id };
    } catch (error) {
      return { ok: false, error: error instanceof z.ZodError ? error.issues[0].message : error instanceof Error ? error.message : String(error) };
    }
  });

  win = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 720,
    minHeight: 560,
    title: "TokenSolve",
    backgroundColor: "#060607",
    autoHideMenuBar: true,
    show: !process.env.TOKENSOLVE_HIDDEN,
    // A hidden window only paints when drawn off-screen, which the click-through needs.
    webPreferences: { preload: join(app.getAppPath(), "dist-app", "preload.cjs"), offscreen: Boolean(process.env.TOKENSOLVE_HIDDEN) },
  });
  win.on("closed", () => (win = null));
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  app.on("second-instance", () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  await win.loadFile(join(app.getAppPath(), "dist", "index.html"));
  // ProjectOS may be started after TokenSolve; re-check now and then so the option appears when it is.
  refreshProjectos();
  if (!fake) setInterval(refreshProjectos, 20_000);
  // LynxPace's ETAs change fast; poll them while the window exists. coma's battery changes slowly.
  void refreshLynx();
  if (!fake) setInterval(() => void refreshLynx(), 1_500);
  void refreshComa();
  if (!fake) setInterval(() => void refreshComa(), 20_000);
  // flexrouter's buckets and T3 Code's provider entry can come and go; re-check slowly.
  void refreshFlexrouter();
  if (!fake) setInterval(() => void refreshFlexrouter(), 20_000);
  // Reading the logs takes a while, so nothing waits for it. The demo leaves your files alone.
  if (!fake) (void kit.refresh(onChange), setInterval(() => void kit.refresh(onChange), 30 * 60_000));
  // Agents are told which repo to check with, so find it before they carry on.
  await connect();
  runner.resumeAll();
  hunter.resumeAll();
  credit.resumeAll();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("window-all-closed", () => app.quit());
  void app
    .whenReady()
    .then(start)
    .catch((error) => {
      dialog.showErrorBox("TokenSolve couldn't start", error instanceof Error ? error.message : String(error));
      app.exit(1);
    });
}
