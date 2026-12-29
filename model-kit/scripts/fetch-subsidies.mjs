// Rebuilds model-kit/core/subsidies.ts from https://mypriors.com/subsidies. Run: node model-kit/scripts/fetch-subsidies.mjs
// The page is read as data only. A layout it doesn't recognise stops the script and leaves the old file.
import { writeFileSync } from "node:fs";

const URL_ = "https://mypriors.com/subsidies";
const reply = await fetch(URL_, { signal: AbortSignal.timeout(30_000) });
if (!reply.ok) throw new Error(`${URL_} answered ${reply.status}`);
const page = await reply.text();

let data = "";
for (const m of page.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)<\/script>/g)) data += JSON.parse(m[1]);

/** The JSON array starting at `from`, found by counting brackets outside strings. */
function arrayAt(from) {
  let depth = 0;
  let quoted = false;
  for (let i = from; i < data.length; i++) {
    const c = data[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "[" || c === "{") depth++;
    else if ((c === "]" || c === "}") && !--depth) return JSON.parse(data.slice(from, i + 1));
  }
  throw new Error("The list never ends.");
}

const start = data.indexOf('"sellers":');
if (start < 0) throw new Error("No plan list on the page.");
const sellers = arrayAt(start + '"sellers":'.length);

// Names end up in a source file and on screen, so only plain short ones get through.
const text = (s) => {
  if (typeof s !== "string" || !s || s.length > 80 || /[\u0000-\u001f<>]/.test(s)) throw new Error(`Odd name: ${String(s).slice(0, 80)}`);
  return s;
};
const figure = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 && n < 100_000 ? Math.round(n * 100) / 100 : null);

const plans = sellers.flatMap((seller) =>
  seller.plans.map((p) => {
    const price = figure(p.feeUsd);
    if (!price) throw new Error(`No price for ${p.plan}`);
    return {
      company: text(seller.name),
      plan: text(p.plan),
      price,
      value: figure(p.median),
      models: Object.fromEntries(p.models.map((m) => [text(m.name), figure(m.multiple)])),
      guessed: p.models.filter((m) => m.preliminary || m.assumed).map((m) => text(m.name)),
    };
  }),
);
if (plans.length < 50 || new Set(plans.map((p) => p.plan)).size !== plans.length) throw new Error(`Only ${plans.length} plans, or two share a name.`);

const today = new Date().toLocaleDateString("en-CA");
const rows = plans.map((p) => `  ${JSON.stringify(p)},`).join("\n");
writeFileSync(
  new URL("../core/subsidies.ts", import.meta.url),
  `// Written by model-kit/scripts/fetch-subsidies.mjs, so don't edit. From ${URL_} (data from SemiAnalysis and Real API Pricing).
// A value of 84 means $1 of the monthly price buys $84 of use at API list prices. Null means not measured.
// Claude's values include the 2x offer that ends January 3.

export const SUBSIDIES_COPIED = "${today}";

export const SUBSIDIES: {
  company: string;
  plan: string;
  price: number;
  value: number | null;
  models: Record<string, number | null>;
  /** Models whose figure the page calls estimated or assumed. */
  guessed: string[];
}[] = [
${rows}
];
`,
);
console.log(`${plans.length} plans, ${plans.reduce((n, p) => n + Object.keys(p.models).length, 0)} model figures, ${sellers.length} companies, ${today}`);
