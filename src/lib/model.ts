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
