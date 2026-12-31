// Reports work to ProjectOS through its `hos` command line. `hos init` (run once
// by the owner) writes ~/.hos.json, which says where the ProjectOS server is and
// where the `hos` script lives. Nothing here calls ProjectOS's own API directly:
// every step is a `hos` command an agent could run too.
import { spawn } from "node:child_process";
import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export interface HosConfig {
  url: string;
  key: string;
  /** The hos script recorded by `hos init`, when it is known. */
  exe?: string;
}

export interface HosResult {
  code: number;
  out: string;
  err: string;
}
/** Runs `hos` with these arguments. Tests pass a stand-in. */
export type HosRun = (args: string[], timeoutMs: number) => Promise<HosResult>;
/** Asks whether the ProjectOS server is answering. Tests pass a stand-in. */
export type HosProbe = (config: HosConfig) => Promise<boolean>;

export interface ProjectosOptions {
  env?: NodeJS.ProcessEnv;
  home?: string;
  platform?: NodeJS.Platform;
  run?: HosRun;
  probe?: HosProbe;
}

export interface Projectos {
  /** True when `hos` is on PATH or recorded in ~/.hos.json, set up, and the ProjectOS server answers. */
  available(): Promise<boolean>;
  /** How an agent should call `hos` here: `hos`, or `node "<script>"` when it isn't on PATH. */
  command(): string;
  /** Creates a box for this work and returns its path. Throws when ProjectOS can't take it. */
  addBox(title: string): Promise<string>;
  update(box: string, lines: [string] | [string, string], pct?: number): Promise<void>;
  done(box: string): Promise<void>;
}

const TIMEOUT_MS = 15_000;
const MAX_TITLE = 60;
const MAX_LINE = 120;
const MAX_BOX = 200;

interface HosProgram {
  program: string;
  prefix: string[];
  /** The words an agent can paste into a shell. */
  command: string;
}

function isFile(file: string, executable = false): boolean {
  try {
    if (!statSync(file).isFile()) return false;
    if (executable) accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Where ProjectOS lives, from the environment or ~/.hos.json (the same file `hos` reads). */
export function hosConfig(env: NodeJS.ProcessEnv = process.env, home = homedir()): HosConfig | null {
  let saved: Record<string, unknown> = {};
  try {
    const raw: unknown = JSON.parse(readFileSync(join(home, ".hos.json"), "utf8"));
    if (raw && typeof raw === "object") saved = raw as Record<string, unknown>;
  } catch {
    /* Not set up yet. */
  }
  const pick = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const url = (pick(env.HOS_URL) || pick(saved.url)).replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s/]+/i.test(url)) return null;
  const exe = pick(saved.exe);
  return { url, key: pick(env.HOS_KEY) || pick(saved.key) || "1", ...(exe ? { exe } : {}) };
}

/** Finds the `hos` command on PATH without running it. */
export function findHos(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  const pathVar = env.PATH || env.Path || env.path || "";
  const dirs = String(pathVar)
    .split(delimiter)
    .map((d) => d.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
  const names = platform === "win32" ? ["hos.cmd", "hos.exe", "hos.bat", "hos"] : ["hos"];
  for (const dir of dirs) {
    for (const name of names) {
      const full = join(dir, name);
      if (isFile(full, platform !== "win32")) return full;
    }
  }
  return null;
}

/** PATH first; otherwise the script `hos init` recorded in ~/.hos.json. */
function locateHos(env: NodeJS.ProcessEnv, home: string, platform: NodeJS.Platform): HosProgram | null {
  const onPath = findHos(env, platform);
  if (onPath) return { program: onPath, prefix: [], command: "hos" };
  const exe = hosConfig(env, home)?.exe;
  if (!exe || !isFile(exe)) return null;
  if (/\.(js|mjs|cjs)$/i.test(exe)) {
    const shown = exe.replaceAll("\\", "/");
    return { program: "node", prefix: [exe], command: `node "${shown}"` };
  }
  return { program: exe, prefix: [], command: `"${exe.replaceAll("\\", "/")}"` };
}

async function serverAnswers(config: HosConfig): Promise<boolean> {
  try {
    const res = await fetch(`${config.url}/api/map`, { headers: { "x-hos": config.key }, signal: AbortSignal.timeout(2500) });
    if (!res.ok) return false;
    const body = (await res.json()) as { boxes?: unknown };
    return Array.isArray(body?.boxes);
  } catch {
    return false;
  }
}

/** `.cmd` files run through cmd.exe, which reads quotes and percent signs its own way. */
function safeArg(text: string, max: number): string {
  return String(text ?? "")
    .replace(/["%\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

function runHos(program: string, args: string[], timeoutMs: number, env: NodeJS.ProcessEnv): Promise<HosResult> {
  return new Promise((resolve) => {
    const batch = /\.(cmd|bat)$/i.test(program);
    const child = batch
      ? spawn("cmd.exe", ["/d", "/s", "/c", `"${[program, ...args].map((a) => `"${a}"`).join(" ")}"`], { env, windowsVerbatimArguments: true, windowsHide: true })
      : spawn(program, args, { env, windowsHide: true });
    let out = "";
    let err = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      // Ending cmd.exe alone would leave the program it started running.
      if (process.platform === "win32" && child.pid) spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
      else child.kill();
    }, timeoutMs);
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.stdin.on("error", () => {});
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: -1, out, err: error.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: timedOut ? -1 : (code ?? -1), out, err: timedOut ? `${err}\nIt took too long to answer.` : err });
    });
    child.stdin.end();
  });
}

export function createProjectos(options: ProjectosOptions = {}): Projectos {
  const env = options.env ?? process.env;
  const home = options.home ?? homedir();
  const platform = options.platform ?? process.platform;

  function found(): { config: HosConfig; hos: HosProgram } | null {
    const config = hosConfig(env, home);
    const hos = locateHos(env, home, platform);
    return config && hos ? { config, hos } : null;
  }

  async function run(args: string[]): Promise<HosResult> {
    const ready = found();
    if (!ready) throw new Error("ProjectOS isn't set up here yet. Run `hos init <link>` once, or put `hos` on PATH.");
    return options.run ? options.run(args, TIMEOUT_MS) : runHos(ready.hos.program, [...ready.hos.prefix, ...args], TIMEOUT_MS, env);
  }

  async function ask(args: string[], what: string): Promise<string> {
    const res = await run(args);
    if (res.code === 0) return res.out;
    const why = (res.err || res.out || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .at(-1);
    throw new Error(why || `ProjectOS could not ${what}.`);
  }

  return {
    async available() {
      const ready = found();
      if (!ready) return false;
      return options.probe ? options.probe(ready.config) : serverAnswers(ready.config);
    },

    command() {
      return locateHos(env, home, platform)?.command ?? "hos";
    },

    async addBox(title) {
      const name = safeArg(title, MAX_TITLE);
      if (!name) throw new Error("A ProjectOS box needs a name.");
      let out: string;
      try {
        out = await ask(["add", name], "add a box");
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        if (/already on the map/i.test(why)) throw new Error(`ProjectOS already has a box named "${name}".`);
        throw error;
      }
      const made = /^Added (.+)\.\s*$/m.exec(out)?.[1]?.trim();
      if (!made) throw new Error("ProjectOS added the box, but did not say what it is called.");
      return made;
    },

    async update(box, lines, pct) {
      const name = safeArg(box, MAX_BOX);
      const first = safeArg(lines[0] ?? "", MAX_LINE);
      const second = safeArg(lines[1] ?? "", MAX_LINE);
      if (!name || !first) return;
      const args = ["update", name];
      if (pct !== undefined && Number.isFinite(pct)) args.push("--pct", String(Math.max(0, Math.min(100, Math.round(pct)))));
      args.push(first);
      if (second) args.push(second);
      await ask(args, "update the box");
    },

    async done(box) {
      const name = safeArg(box, MAX_BOX);
      if (!name) return;
      await ask(["done", name], "mark the box done");
    },
  };
}
