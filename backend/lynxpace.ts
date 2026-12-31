// Reads the live ETA feed of LynxPace, a separate local app (default port 4310).
// LynxPace watches the coding-agent transcripts on this computer and answers
// GET /api/state with one snapshot: active sessions with an ETA band, cost and
// status. Nothing here changes LynxPace; it is read-only, and the app only
// starts it (when it is on PATH and the owner said yes).
import { spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";

export interface LynxSession {
  sessionId: string;
  /** The name of the folder the agent works in. TokenSolve dive folders are named after the dive id. */
  repoName: string;
  chatName: string;
  currentTask: string;
  tool: string;
  model: string;
  /** running | waiting | overrunning | done */
  status: string;
  etaSeconds: number;
  etaLow: number;
  etaHigh: number;
  estCostUsd: number;
  deltaSeconds: number;
}

export interface LynxState {
  sessions: LynxSession[];
  allDoneByIso: string | null;
  generatedAtIso: string;
}

/** What one running dive shows from LynxPace. */
export interface DiveEta {
  etaSeconds: number;
  etaLow: number;
  etaHigh: number;
  estCostUsd: number;
  status: string;
  deltaSeconds: number;
  task: string;
}

export interface LynxpaceOptions {
  port?: number;
  /** For tests: replaces fetch. */
  fetch?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}

const DEFAULT_PORT = 4310;

const str = (value: unknown) => (typeof value === "string" ? value : "");
const num = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

/** Reads one `/api/state` snapshot, keeping only what the app uses. Null when it isn't one. */
export function parseLynxState(raw: unknown): LynxState | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.sessions)) return null;
  const sessions: LynxSession[] = [];
  for (const item of body.sessions) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const eta = num(s.etaSeconds);
    const range = Array.isArray(s.etaRange) ? s.etaRange : [];
    sessions.push({
      sessionId: str(s.sessionId),
      repoName: str(s.repoName),
      chatName: str(s.chatName),
      currentTask: str(s.currentTask),
      tool: str(s.tool),
      model: str(s.model),
      status: str(s.status) || "running",
      etaSeconds: eta,
      etaLow: num(range[0], eta),
      etaHigh: num(range[1], eta),
      estCostUsd: num(s.estCostUsd),
      deltaSeconds: num(s.deltaSeconds),
    });
  }
  return {
    sessions,
    allDoneByIso: typeof body.allDoneByIso === "string" ? body.allDoneByIso : null,
    generatedAtIso: str(body.generatedAtIso),
  };
}

/** Pairs each dive with the LynxPace session working in the folder named after it. */
export function diveEtas(state: LynxState | null, diveIds: Iterable<string>): Record<string, DiveEta> {
  const out: Record<string, DiveEta> = {};
  if (!state) return out;
  const ids = new Set(diveIds);
  for (const s of state.sessions) {
    if (!ids.has(s.repoName) || s.status === "done") continue;
    const prev = out[s.repoName];
    // A running session wins over one that is waiting for the owner.
    if (prev && !(prev.status === "waiting" && s.status !== "waiting")) continue;
    out[s.repoName] = {
      etaSeconds: s.etaSeconds,
      etaLow: s.etaLow,
      etaHigh: s.etaHigh,
      estCostUsd: s.estCostUsd,
      status: s.status,
      deltaSeconds: s.deltaSeconds,
      task: s.currentTask,
    };
  }
  return out;
}

/** Finds a `lynxpace` command on PATH without running it. */
export function findLynxpace(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  const pathVar = env.PATH || env.Path || env.path || "";
  const dirs = String(pathVar)
    .split(delimiter)
    .map((d) => d.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
  const names = platform === "win32" ? ["lynxpace.cmd", "lynxpace.exe", "lynxpace.bat", "lynxpace"] : ["lynxpace"];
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

/** Starts LynxPace without its terminal HUD, serving its local dashboard for this app to read. */
export function launchLynxpace(program: string): void {
  const args = ["--no-hud"];
  const batch = /\.(cmd|bat)$/i.test(program);
  const child = batch
    ? spawn("cmd.exe", ["/d", "/s", "/c", `"${[program, ...args].map((a) => `"${a}"`).join(" ")}"`], { detached: true, stdio: "ignore", windowsHide: true, windowsVerbatimArguments: true })
    : spawn(program, args, { detached: true, stdio: "ignore", windowsHide: true });
  child.on("error", () => {});
  child.unref();
}

export interface Lynxpace {
  url: string;
  /** The latest snapshot, or null when LynxPace is not running. */
  state(): Promise<LynxState | null>;
}

export function createLynxpace(options: LynxpaceOptions = {}): Lynxpace {
  const env = options.env ?? process.env;
  const fromEnv = Number(env.LYNXPACE_PORT);
  const port = options.port ?? (Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_PORT);
  const url = `http://127.0.0.1:${port}/api/state`;
  const doFetch = options.fetch ?? fetch;
  return {
    url,
    async state() {
      try {
        const res = await doFetch(url, { signal: AbortSignal.timeout(1500) });
        if (!res.ok) return null;
        return parseLynxState(await res.json());
      } catch {
        return null;
      }
    },
  };
}
