// What the window and the engine say to each other.
import type { Hunt, StartHunt } from "../../backend/hunt.ts";
import type { PlanSettings, PlanView } from "../../model-kit/core/plans.ts";
import type { Limit, Share } from "../../model-kit/core/wallet.ts";
import type { DiveEta } from "../../backend/lynxpace.ts";
import type { Mode, ModelInfo, Outlook, Picks } from "../../backend/models.ts";
import type { FlexrouterInfo } from "../../backend/flexrouter.ts";
import type { BorrowEntry } from "../../backend/tokenshare.ts";
import type { Dive, Launch } from "../../backend/types.ts";

export interface AppState {
  plans: PlanView | null;
  /** The models T3 lists. Empty when it hasn't been read. */
  catalog: ModelInfo[];
  /** Plan limits a share can be taken of. */
  limits: Limit[];
  outlook: Outlook;
  hunts: Hunt[];
  dives: Dive[];
  settings: { name: string; mode: Mode; models: Picks };
  /** Why nothing can be launched, if something's missing. */
  problem: string | null;
  demo: boolean;
  /** Whether `hos` is installed, set up, and the ProjectOS server answers. */
  projectos: { available: boolean };
  /** True when the `coma` command is on PATH and can keep the laptop awake for a start. */
  coma: { available: boolean };
  /** What `coma check` reported last: mode, battery percent and why. Null when coma is not installed or did not answer. */
  power: { mode: string; battery: number; why: string } | null;
  /** TokenShare entries in T3 Code this computer can borrow quota from ("Squad's Claude Code"). Empty when none. */
  borrow: { entries: BorrowEntry[] };
  /** flexrouter as the worker provider: available only when T3 Code has its ACP agent and the service answers with buckets. */
  flexrouter: FlexrouterInfo;
  /** LynxPace's live ETA feed, read-only. */
  lynx: {
    /** True when LynxPace answered the last check. */
    running: boolean;
    /** True when a `lynxpace` command is on PATH and can be started from here. */
    canStart: boolean;
    /** ETA for each running dive, by dive id. Empty when LynxPace is not running. */
    etas: Record<string, DiveEta>;
    /** When every session LynxPace sees will be done, if it says. */
    allDoneByIso: string | null;
  };
}
/** A start with side options: `projectos` makes a box with `hos add` first; `coma` asks coma to keep the laptop awake; `borrow` is a TokenShare entry id to run the roles on; `workers` is the flexrouter bucket for the non-judge roles. */
export type StartHuntInput = StartHunt & { projectos?: boolean; coma?: boolean; borrow?: string; workers?: string };
export type LaunchInput = Launch & { projectos?: boolean; coma?: boolean; borrow?: string; workers?: string };
type One = { id: string };
export type Commands = {
  state: undefined;
  startHunt: StartHuntInput;
  moreHunt: One;
  stopHunt: One;
  fundHunt: One & { tokens: number };
  retryHunt: One;
  closeHunt: One;
  /** Turns cards or suspects into dives, each with the same budget. */
  launchCards: One & { items: string[]; tokens: number; shares?: Share[] };
  launch: LaunchInput;
  stop: One;
  fund: One & { tokens: number };
  addShare: One & { percent: number };
  bury: One;
  retry: One;
  writeUp: One;
  /** Puts it on your GitHub, where anyone can see it. */
  publish: One;
  showFiles: One;
  saveSettings: AppState["settings"];
  savePlans: PlanSettings;
  open: { url: string };
  /** Starts LynxPace (headless) after the owner said yes, so its ETA feed can be read. */
  startLynxpace: undefined;
};
export type Reply = { ok: true; state: AppState; id?: string } | { ok: false; error: string };
export interface TokenSolve {
  invoke<K extends keyof Commands>(command: K, args?: Commands[K]): Promise<Reply>;
  onState(listen: (state: AppState) => void): void;
}
declare global {
  interface Window {
    tokensolve: TokenSolve;
  }
}
