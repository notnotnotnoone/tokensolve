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

export interface ComaWakeOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  /** For tests: records the launch instead of starting a window. */
  launch?: (file: string, args: string[]) => void;
}

export interface Coma {
  /** True when `coma` is on PATH. */
  available(): boolean;
  /** Turns coma Auto on and keeps coma open. False when coma isn't installed. */
  wake(): boolean;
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
