// What the window and the engine say to each other.
import type { Hunt, StartHunt } from "../../backend/hunt.ts";
import type { PlanSettings, PlanView } from "../../model-kit/core/plans.ts";
import type { Mode, ModelInfo, Picks } from "../../backend/models.ts";
import type { Dive, Launch } from "../../backend/types.ts";

export interface AppState {
  plans: PlanView | null;
  /** The models T3 lists. Empty when it hasn't been read. */
  catalog: ModelInfo[];
  hunts: Hunt[];
  dives: Dive[];
  settings: { name: string; mode: Mode; models: Picks };
  /** Why nothing can be launched, if something's missing. */
  problem: string | null;
  demo: boolean;
}
type One = { id: string };
export type Commands = {
  state: undefined;
  startHunt: StartHunt;
  moreHunt: One;
  stopHunt: One;
  fundHunt: One & { tokens: number };
  retryHunt: One;
  closeHunt: One;
  /** Turns cards or suspects into dives, each with the same budget. */
  launchCards: One & { items: string[]; tokens: number };
  launch: Launch;
  stop: One;
  fund: One & { tokens: number };
  bury: One;
  retry: One;
  writeUp: One;
  /** Puts it on your GitHub, where anyone can see it. */
  publish: One;
  showFiles: One;
  saveSettings: AppState["settings"];
  savePlans: PlanSettings;
  open: { url: string };
};
export type Reply = { ok: true; state: AppState; id?: string } | { ok: false; error: string };
export interface Harness {
  invoke<K extends keyof Commands>(command: K, args?: Commands[K]): Promise<Reply>;
  onState(listen: (state: AppState) => void): void;
}
declare global {
  interface Window {
    harness: Harness;
  }
}
