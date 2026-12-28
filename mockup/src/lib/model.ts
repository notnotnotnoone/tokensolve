import type { CSSProperties } from "react";

/* From TokenShare */

export function compactTokens(value: number): string {
  if (value >= 1_000_000) return `${trimZeros((value / 1_000_000).toFixed(2))}M`;
  if (value >= 1_000) return `${trimZeros((value / 1_000).toFixed(1))}K`;
  return String(value);
}

const trimZeros = (text: string) => text.replace(/\.?0+$/, "");

export function countdown(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

export function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
  return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
}

const PALETTE = ["lime", "sky", "lilac", "coral", "teal", "yellow", "pink"] as const;
const COLOR_KEY = "math-harness.colors";
const remembered: Record<string, number> = readColors();

function readColors(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(COLOR_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

const paint = (name: string) => ({ "--a": `var(--${name})`, "--b": `var(--${name}-2)` }) as CSSProperties;
const nameKey = (name: string) => name.trim().toLowerCase();

export const YOUR_COLOR = paint("you");

export function friendColor(name: string): CSSProperties {
  const key = nameKey(name);
  if (!(key in remembered)) {
    remembered[key] = Object.keys(remembered).length;
    try {
      localStorage.setItem(COLOR_KEY, JSON.stringify(remembered));
    } catch {
      /* Colors just start over next time. */
    }
  }
  return paint(PALETTE[remembered[key] % PALETTE.length]);
}

/* Only ui.tsx's Units needs this. */
export type Limit = { kind: "usd" | "tokens" | "plan"; cap: number; left: number } | { kind: "open" };

/* Problems */

export interface Problem {
  id: string;
  name: string;
  /** What it asks, in plain words. */
  ask: string;
  kind: "Full solve" | "Partial step";
  /** How many people or swarms failed at it before. */
  tries: number;
  /** Chance that no budget would be enough. */
  wall: number;
  /** Millions of tokens by which half, then nine in ten, of the solvable cases are done. */
  p50: number;
  p90: number;
  /** How far apart the scouts' guesses are: 2 means the cost could be half or double. */
  spread: number;
}

export interface Odds {
  solve: number;
  /** The error margin around it. */
  low: number;
  high: number;
  wall: number;
}

/** Chance of a solve, 0 to 1. `cost` scales how expensive the problem turns out to be. */
export function solveChance(p: Problem, millions: number, cost = 1): number {
  const steep = Math.log(9) / Math.log(p.p90 / p.p50);
  return (1 - p.wall) / (1 + ((p.p50 * cost) / millions) ** steep);
}

/** Whole percents. More budget raises "solve" but never past the wall. */
export function oddsAt(p: Problem, millions: number): Odds {
  const percent = (cost?: number) => Math.round(solveChance(p, millions, cost) * 100);
  return { solve: percent(), low: percent(p.spread), high: percent(1 / p.spread), wall: Math.round(p.wall * 100) };
}

/** Roughly what one swarm gets through in an hour. */
export const MILLIONS_PER_HOUR = 1.6;

export function hoursFor(millions: number): string {
  const hours = millions / MILLIONS_PER_HOUR;
  return hours < 1.75 ? `${Math.round(hours * 60)} min` : `${Math.round(hours)} hours`;
}
