# model-kit

Which AI models you have (from T3 Code), how good each is, and how much of them your plans still buy.

## Copy it

Copy this whole folder into the other project, then `npm install zod react react-dom`.
It reads T3 Code's files, so the `core` part has to run on your computer (Electron, Node), not in a web page.
It is written in TypeScript with `.ts` import endings: set `allowImportingTsExtensions` in `tsconfig.json`.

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

## Keep it current

- `core/scores.ts` is typed in by hand from Artificial Analysis. Credit them wherever scores are shown.
- `node model-kit/scripts/fetch-subsidies.mjs` refreshes the plan chart.
- `node model-kit/scripts/average-scores.mjs <Epoch AI data folder>` refreshes the estimates.
- `node model-kit/scripts/money-check.mjs` checks what 1% of a plan is worth on this computer.

## Worth knowing

- The OpenCode Go figures are for DeepSeek V4.1 Flash and Hy4.1 flash (`GO_MONTH` in `core/plans.ts`).
- Shared reports go nowhere until `REPORT_URL` in `core/plans.ts` has an address.
- Each project has its own copy, so a fix in one reaches the others only when you copy it again.
