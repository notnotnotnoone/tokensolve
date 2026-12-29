// Rates the models Artificial Analysis' charts don't cover, by averaging other benchmarks.
// Data: https://epoch.ai/data/benchmark_data.zip (Epoch AI, CC BY 4.0). Run: node model-kit/scripts/average-scores.mjs <unzipped folder>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCORES } from "../core/scores.ts";

const dir = process.argv[2];
if (!dir) throw new Error("Give the folder the zip was unpacked into.");

const BENCHMARKS = ["critpt_external", "proofbench_external", "frontiermath_tiers_1_3_v2", "frontiermath_tier_4_v2", "gpqa_diamond", "otis_mock_aime_2024_2025", "swe_bench_verified", "terminalbench_external", "deepswe_external", "simplebench_external", "webdev_arena_external"];
const MISSING = ["claude-fable-5", "claude-sonnet-5", "claude-sonnet-4-6", "claude-opus-4-8", "claude-opus-4-7", "claude-opus-4-6", "claude-opus-4-5", "claude-haiku-4-5", "deepseek-v4-pro", "qwen3.8-max", "qwen3.7-plus"];
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
// A test only counts if it ranks the models both have much the way ours does.
const SHARED_AT_LEAST = 8;
const AGREEMENT_AT_LEAST = 0.75;

function csv(text) {
  const rows = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") rows.at(-1).push(cell), (cell = "");
    else if (c === "\n") rows.at(-1).push(cell.replace(/\r$/, "")), rows.push([]), (cell = "");
    else cell += c;
  }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

/** "claude-opus-4-5-20251101_high" is Opus 4.5 on high. No stated effort counts as max. */
function named(version) {
  const [name, effort = "unknown"] = version.split("_");
  const e = effort === "unknown" ? "max" : effort;
  if (!EFFORTS.includes(e)) return null;
  return { model: name.replace(/-(\d{8}|\d{4})$/, ""), effort: e };
}

/** Model and effort to score, for one test. */
function read(benchmark) {
  const file = join(dir, `${benchmark}.csv`);
  if (!existsSync(file)) return new Map();
  const out = new Map();
  for (const row of csv(readFileSync(file, "utf8"))) {
    const who = named(row["Model version"] ?? "");
    const score = Number.parseFloat(row.Accuracy ?? row.mean_score ?? row["Arena Score"]);
    if (who && Number.isFinite(score)) out.set(`${who.model}|${who.effort}`, score);
  }
  return out;
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/** The straight line from a test's scores to ours, and how well they agree. */
function fit(test, scale) {
  const pairs = Object.entries(SCORES).flatMap(([model, efforts]) =>
    Object.entries(efforts).flatMap(([effort, score]) => (score[scale] !== null && test.has(`${model}|${effort}`) ? [[test.get(`${model}|${effort}`), score[scale]]] : [])),
  );
  if (pairs.length < SHARED_AT_LEAST) return null;
  const x = mean(pairs.map((p) => p[0]));
  const y = mean(pairs.map((p) => p[1]));
  const xy = mean(pairs.map((p) => (p[0] - x) * (p[1] - y)));
  const xx = mean(pairs.map((p) => (p[0] - x) ** 2));
  const yy = mean(pairs.map((p) => (p[1] - y) ** 2));
  const agreement = xy / Math.sqrt(xx * yy);
  if (!(agreement >= AGREEMENT_AT_LEAST)) return null;
  return { shared: pairs.length, agreement, convert: (v) => Math.min(100, Math.max(0, y + (xy / xx) * (v - x))) };
}

const tests = BENCHMARKS.map((name) => ({ name, scores: read(name) }));
const scales = ["general", "research"].map((scale, i) =>
  tests.flatMap((test) => {
    const line = fit(test.scores, i);
    if (!line) return [];
    console.log(`${scale}: ${test.name} agrees ${line.agreement.toFixed(2)} over ${line.shared}`);
    return [{ ...test, ...line }];
  }),
);

const lines = [];
for (const model of MISSING) {
  const entries = [];
  for (const effort of EFFORTS) {
    const found = scales.map((usable) => usable.flatMap((t) => (t.scores.has(`${model}|${effort}`) ? [t.convert(t.scores.get(`${model}|${effort}`))] : [])));
    // One test alone swings too much to rank by.
    if (found.every((list) => list.length < 2)) continue;
    const [general, research] = found.map((list) => (list.length >= 2 ? Math.round(mean(list) * 10) / 10 : null));
    entries.push(`${effort}: [${general}, ${research}]`);
    console.log(`${model} ${effort}: general ${general} (${found[0].length} tests), research ${research} (${found[1].length} tests)`);
  }
  if (entries.length) lines.push(`  "${model}": { ${entries.join(", ")} },`);
}

writeFileSync(
  new URL("../core/averaged.ts", import.meta.url),
  `// Written by model-kit/scripts/average-scores.mjs, so don't edit. Estimates, averaged from Epoch AI's benchmark data (CC BY 4.0).
import type { Effort } from "./models.ts";

/** [general, research], on the same scales as SCORES. */
export const AVERAGED: Record<string, Partial<Record<Effort, [number | null, number | null]>>> = {
${lines.join("\n")}
};
`,
);
