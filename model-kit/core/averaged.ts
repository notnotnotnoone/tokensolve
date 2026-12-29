// Written by model-kit/scripts/average-scores.mjs, so don't edit. Estimates, averaged from Epoch AI's benchmark data (CC BY 4.0).
import type { Effort } from "./models.ts";

/** [general, research], on the same scales as SCORES. */
export const AVERAGED: Record<string, Partial<Record<Effort, [number | null, number | null]>>> = {
  "claude-fable-5": { high: [null, 66.9], max: [45.2, 72] },
  "claude-sonnet-5": { xhigh: [null, 57], max: [23.5, 48] },
  "claude-sonnet-4-6": { max: [13.8, 36.6] },
  "claude-opus-4-8": { max: [36, 63.6] },
  "claude-opus-4-7": { max: [28.8, 53.5] },
  "claude-opus-4-6": { max: [29, 55.2] },
  "claude-opus-4-5": { max: [null, 31.2] },
  "claude-haiku-4-5": { max: [1.4, 16.6] },
  "deepseek-v4-pro": { high: [15.9, 49.8], max: [19.4, 48.4] },
  "qwen3.8-max": { xhigh: [39.3, 67], max: [33.1, 59.5] },
  "qwen3.7-plus": { max: [null, 50.3] },
};
