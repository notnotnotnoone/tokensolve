# model-kit

Which AI models you have (from T3 Code), how good each is, and how much of them your plans still buy.

## Copy it

Copy this whole folder into the other project, then `npm install zod react react-dom`.
It reads T3 Code's files, so the `core` part has to run on your computer (Electron, Node), not in a web page.
It is written in TypeScript with `.ts` import endings. In `tsconfig.json` set `allowImportingTsExtensions`
and `"types": ["node"]` (with `@types/node` installed). The `ui` part imports CSS, which Vite handles by itself.

## Hook it up

Where your app can read files:

```ts
import { createModelKit } from "./model-kit/core/host.ts";

const kit = createModelKit(folderForSettings);
kit.state();            // { plans, catalog }, to send to the screen
kit.save(settings);     // when the screen saves a change
void kit.refresh(push); // at start and every half hour; push() resends state()
```

On screen:

```tsx
import { setCatalog } from "./model-kit/core/models.ts";
import { PlansContext, Plans } from "./model-kit/ui/Plans";
import { ModelStats, ModelTable } from "./model-kit/ui/Models";
import "./model-kit/ui/plain.css"; // leave out if your app already styles .btn, .field and friends

setCatalog(state.catalog);

<PlansContext value={{ view: state.plans, save }}>
  <Plans />
  <ModelStats pick={{ provider: "claudeAgent", model: "claude-opus-5-6", effort: "high" }} />
  <ModelTable />
</PlansContext>;
```

`save` returns `Promise<boolean>`. Pass `Dialog` in the context to use your own pop-up.

To pick a model yourself: `allModels()` lists them, `statsOf(model, effort, chosen)` rates one,
and `selectionFor(pick)` is what T3 is told.

For budgets as shares of plans, `core/wallet.ts` turns a share into dollars and prices the tokens used.
To have a model picked for you, give `hire()` in `core/hire.ts` the `kit.candidates(effort, kind)` list,
how good the job needs it to be, and the plans that can pay (`kit.payable(shares, spent)`).

## Keep it current

- `core/scores.ts` is typed in by hand from Artificial Analysis. Credit them wherever scores are shown.
- `node model-kit/scripts/fetch-subsidies.mjs` refreshes the plan chart.
- `node model-kit/scripts/average-scores.mjs <Epoch AI data folder>` refreshes the estimates.
- `node model-kit/scripts/fetch-prices.mjs` refreshes the prices T3 doesn't list.
- `node model-kit/scripts/money-check.mjs` checks what 1% of a plan is worth on this computer.

## Worth knowing

- On OpenCode only DeepSeek V4.1 Flash and Hy4.1 flash are offered, unless you tick the box in the plans
  window. The Go figures are for those two (`GO_MONTH` and `OPENCODE_MODELS` in `core/plans.ts`).
- Shared reports go to `REPORT_URL` in `core/plans.ts`, and only while sharing is on (it starts off).
  Anyone's app reads `GET /figures` (the middle value of the last 30 days), and uses it for their Claude
  plan until their computer has measured it. More days of sharing make it more accurate.
- To run your own server, in `server/`: `npx wrangler d1 create model-kit-reports`, put its id in
  `wrangler.toml`, `npx wrangler d1 execute model-kit-reports --remote --file=schema.sql`,
  `npx wrangler deploy`, then `npx wrangler secret put SALT` with any long random text.
- Each project has its own copy, so a fix in one reaches the others only when you copy it again.
