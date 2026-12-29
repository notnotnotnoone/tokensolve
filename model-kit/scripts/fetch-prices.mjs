// Rebuilds model-kit/core/prices.ts from https://models.dev, for the models T3's own price list leaves out.
// Run: node model-kit/scripts/fetch-prices.mjs
import { writeFileSync } from "node:fs";

const reply = await fetch("https://models.dev/api.json", { signal: AbortSignal.timeout(60_000) });
if (!reply.ok) throw new Error(`models.dev answered ${reply.status}`);
const all = await reply.json();

const rows = [];
// Keys are T3's model names: OpenCode's carry a prefix, Gemini's don't.
for (const [provider, prefix, wanted] of [["opencode-go", "opencode-go/", /./], ["google", "", /^gemini-(4|helium)/]]) {
  for (const [id, { cost }] of Object.entries(all[provider]?.models ?? {}).sort()) {
    if (!wanted.test(id) || !(cost?.input > 0)) continue;
    rows.push(`  "${prefix}${id}": { input: ${cost.input}, output: ${cost.output}, cacheRead: ${cost.cache_read ?? cost.input}, cacheWrite: ${cost.cache_write ?? cost.input} },`);
  }
}
if (rows.length < 10) throw new Error(`Only ${rows.length} prices found, so the old file is kept.`);

writeFileSync(
  new URL("../core/prices.ts", import.meta.url),
  `// Written by model-kit/scripts/fetch-prices.mjs, so don't edit. Dollars per million tokens, from https://models.dev.

export const PRICES_COPIED = "${new Date().toLocaleDateString("en-CA")}";

export const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
${rows.join("\n")}
};
`,
);
console.log(`${rows.length} prices written`);
