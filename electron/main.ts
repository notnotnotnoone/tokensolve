// The desktop window around the engine. `--fake` runs a demo with stand-in agents, for free.
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { z } from "zod";
import { command } from "../backend/command.ts";
import { demo } from "../backend/demo.ts";
import { createLean, type Lean } from "../backend/lean.ts";
import { openLibrary } from "../backend/library.ts";
import { countDive } from "../backend/meter.ts";
import { loadPrompts } from "../backend/prompts.ts";
import { createRunner, type RunnerParts } from "../backend/runner.ts";
import { findCloud, loadSettings, T3_COMMAND } from "../backend/setup.ts";
import { createT3 } from "../backend/t3.ts";
import { launchSchema } from "../backend/types.ts";
import type { AppState, Reply } from "../src/lib/api.ts";

const fake = process.argv.includes("--fake");
const home = fake ? mkdtempSync(join(tmpdir(), "math-harness-demo-")) : (process.env.MATH_HARNESS_HOME ?? join(app.getPath("appData"), "Math Harness"));
mkdirSync(home, { recursive: true });
app.setPath("userData", join(home, "window"));

const one = z.object({ id: z.string() });
const funding = one.extend({ tokens: z.number().positive().max(200_000_000) });
const link = z.object({ url: z.string().url().startsWith("https://app.t3.codes/") });

async function start(): Promise<void> {
  const library = openLibrary(home);
  const divesDir = join(home, "dives");
  mkdirSync(divesDir, { recursive: true });
  let win: BrowserWindow | null = null;
  let problem: string | null = null;
  const state = (): AppState => ({ dives: library.dives(), problem, demo: fake });

  const shared = {
    library,
    divesDir,
    prompt: loadPrompts(join(app.getAppPath(), "prompts")),
    now: Date.now,
    onChange: () => win && !win.isDestroyed() && win.webContents.send("harness:state", state()),
  };
  let parts: RunnerParts;
  let connect = async (): Promise<void> => {};
  if (fake) {
    parts = { ...shared, ...demo(divesDir) };
  } else {
    const settings = loadSettings(home);
    const gh = command("gh");
    let lean: Promise<Lean> | null = null;
    let repo = settings.repo ?? "";
    // Found on first use and after a failure, so starting offline doesn't leave it broken.
    const cloud = () =>
      (lean ??= findCloud(gh, settings.repo).then((found) => {
        problem = "problem" in found ? found.problem : null;
        shared.onChange();
        if ("problem" in found) {
          lean = null;
          throw new Error(found.problem);
        }
        repo = found.repo;
        return createLean(gh, repo);
      }));
    const away = (error: unknown) => ({ ok: false as const, kind: "unchecked" as const, why: error instanceof Error ? error.message : String(error) });
    connect = () => cloud().then(() => {}, () => void setTimeout(connect, 30_000));
    parts = {
      ...shared,
      t3: createT3(command(T3_COMMAND)),
      lean: {
        checkStatement: (statement) => cloud().then((l) => l.checkStatement(statement), away),
        checkProof: (statement, proof, pieces) => cloud().then((l) => l.checkProof(statement, proof, pieces), (error) => ({ main: away(error), pieces: {} })),
      },
      count: async (id) => (await countDive(divesDir, id)).spent,
      models: settings.models,
      checkCommand: (dir) => `node "${join(app.getAppPath(), "dist-app", "check.cjs").replaceAll("\\", "/")}" ${repo} "${dir.replaceAll("\\", "/")}" Dive.your_piece Dive.another_piece`,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    };
  }
  const runner = createRunner(parts);

  const commands: Record<string, (args: unknown) => string | void> = {
    state: () => {},
    launch: (args) => runner.launch(launchSchema.parse(args)),
    stop: (args) => runner.stop(one.parse(args).id),
    fund: (args) => {
      const { id, tokens } = funding.parse(args);
      runner.fund(id, tokens);
    },
    bury: (args) => runner.bury(one.parse(args).id),
    retry: (args) => runner.retry(one.parse(args).id),
    open: (args) => void shell.openExternal(link.parse(args).url),
  };
  ipcMain.handle("harness:invoke", (event, name: string, args: unknown): Reply => {
    if (event.sender !== win?.webContents || !Object.hasOwn(commands, name)) return { ok: false, error: "The app didn't understand that." };
    try {
      const id = commands[name](args) || undefined;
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
    title: "Math Harness",
    backgroundColor: "#060607",
    autoHideMenuBar: true,
    show: !process.env.MATH_HARNESS_HIDDEN,
    // A hidden window only paints when drawn off-screen, which the click-through needs.
    webPreferences: { preload: join(app.getAppPath(), "dist-app", "preload.cjs"), offscreen: Boolean(process.env.MATH_HARNESS_HIDDEN) },
  });
  win.on("closed", () => (win = null));
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  app.on("second-instance", () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  await win.loadFile(join(app.getAppPath(), "dist", "index.html"));
  // Agents are told which repo to check with, so find it before they carry on.
  await connect();
  runner.resumeAll();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("window-all-closed", () => app.quit());
  void app
    .whenReady()
    .then(start)
    .catch((error) => {
      dialog.showErrorBox("Math Harness couldn't start", error instanceof Error ? error.message : String(error));
      app.exit(1);
    });
}
