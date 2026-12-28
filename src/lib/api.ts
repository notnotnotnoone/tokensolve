// What the window and the engine say to each other.
import type { Dive, Launch } from "../../backend/types.ts";

export interface AppState {
  dives: Dive[];
  /** Why nothing can be launched, if something's missing. */
  problem: string | null;
  demo: boolean;
}
export type Commands = {
  state: undefined;
  launch: Launch;
  stop: { id: string };
  fund: { id: string; tokens: number };
  bury: { id: string };
  retry: { id: string };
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
