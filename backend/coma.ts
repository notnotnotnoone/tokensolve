// Keeps the laptop awake for a dive with coma, the owner's power tool. Only when
// the owner ticks "Keep awake with coma": coma Auto goes on and coma stays open
// in its own terminal window, so a closed lid on battery keeps the dive going.
import { spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";

/** Finds the `coma` command on PATH without running it. */
export function findComa(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  const pathVar = env.PATH || env.Path || env.path || "";
  const dirs = String(pathVar)
    .split(delimiter)
    .map((d) => d.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
  const names = platform === "win32" ? ["coma.exe", "coma.cmd", "coma.bat", "coma"] : ["coma"];
  for (const dir of dirs) {
    for (const name of names) {
      const full = join(dir, name);
      try {
        if (!statSync(full).isFile()) continue;
        if (platform !== "win32") accessSync(full, constants.X_OK);
        return full;
      } catch {
        /* Keep looking. */
      }
    }
  }
  return null;
}

/** What `coma check` prints: the same facts coma's own HUD shows. */
export interface ComaStatus {
  mode: string;
  battery: number;
  frozen: number;
  why: string;
}

export interface ComaWakeOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  /** For tests: records the launch instead of starting a window. */
  launch?: (file: string, args: string[]) => void;
  /** For tests: replaces running `coma check`. */
  run?: (args: string[], timeoutMs: number) => Promise<{ code: number; out: string; err: string }>;
}

export interface Coma {
  /** True when `coma` is on PATH. */
  available(): boolean;
  /** Turns coma Auto on and keeps coma open. False when coma isn't installed. */
  wake(): boolean;
  /** Runs `coma check` and reads its JSON report; null when coma is missing or doesn't answer. */
  status(): Promise<ComaStatus | null>;
}

export function parseComaCheck(raw: unknown): ComaStatus | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const battery = Number(o.battery);
  if (!Number.isFinite(battery)) return null;
  return {
    mode: typeof o.mode === "string" ? o.mode : "",
    battery,
    frozen: Number(o.frozen) || 0,
    why: typeof o.why === "string" ? o.why : "",
  };
}

function runComa(program: string, args: string[], timeoutMs: number, env: NodeJS.ProcessEnv): Promise<{ code: number; out: string; err: string }> {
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
      child.kill();
    }, timeoutMs);
    child.stdout?.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr?.setEncoding("utf8").on("data", (d) => (err += d));
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: -1, out, err: error.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: timedOut ? -1 : (code ?? -1), out, err });
    });
  });
}

function launchWindow(file: string, args: string[], windowsHide: boolean): void {
  const child = spawn(file, args, { detached: true, stdio: "ignore", windowsHide });
  if (typeof child.on === "function") child.on("error", () => {});
  if (typeof child.unref === "function") child.unref();
}

export function createComa(options: ComaWakeOptions = {}): Coma {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  return {
    available() {
      return Boolean(findComa(env, platform));
    },
    async status() {
      const program = findComa(env, platform);
      if (!program) return null;
      const res = options.run ? await options.run(["check"], 4_000) : await runComa(program, ["check"], 4_000, env);
      if (res.code !== 0) return null;
      try {
        return parseComaCheck(JSON.parse(res.out));
      } catch {
        return null;
      }
    },
    wake() {
      if (!findComa(env, platform)) return false;
      const launch = options.launch ?? ((file, args) => launchWindow(file, args, false));
      if (platform === "win32") {
        // ^&^& reaches the new window as &&: Auto goes on, then coma stays open and can answer.
        launch("cmd.exe", ["/c", "start", "", "cmd", "/k", "coma", "on", "^&^&", "coma"]);
      } else {
        launch("coma", ["on"]);
        launch("coma", []);
      }
      return true;
    },
  };
}
