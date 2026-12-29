# Math Harness

Finds unsolved math problems, points AI agents at them, and gets you credit for what they solve. Agents work in T3 Code. Lean checks their proofs on GitHub's computers, so you don't install it.

## Get it

Download the latest zip from the Releases page. [Release notes](docs/release-notes.md) say how to open it on each system.

## Run it

```
npm install
npm start        the real app
npm run fake     a free demo with pretend agents
```

The real app needs T3 Code open and the GitHub CLI logged in (`gh auth login`).

## What it does

1. **Solve problems:** a scout finds open problems, and three others separately guess the odds. You pick cards and set a budget.
2. **Disprove papers:** sweep many papers for false claims, or get a short list to dig into.
3. **Every win needs two yeses:** Lean accepts the proof, and a fresh Referee agrees it answers the problem.
4. **Models:** Auto picks a model and effort for each job by budget, and steps up when a try fails. Settings also has three ready-made sets, or you pick each one from Claude, Gemini and DeepSeek. A problem's Lead thread switches model in place when its pick changes, keeping its notes and history. Budgets count tokens for all three providers.
5. **Credit:** an agent checks it's still new and writes it up. You publish it to a public `math-results` repo and send the message yourself. It always says AI did the math.

## Where things are

- `backend/hunt.ts` decides what a search does next, and `backend/engine.ts` does that for one problem. `hunter.ts` and `runner.ts` carry it out
- `backend/models.ts`: which model does which job, and Auto's rules
- `backend/credit.ts`: write-ups and publishing
- `prompts/`: what each agent is told
- `lean/`: the checker. `sh scripts/push-lean.sh` sends it to your private GitHub repo
- `src/`, `electron/`: the window
- `docs/problem-suite.md`: how to test it with real agents

Everything is saved in `%APPDATA%\Math Harness`, or `~/Library/Application Support/Math Harness` on a Mac.

To make a release, raise the version in `package.json`, push a tag such as `v0.2.0`, and if no build starts, run `gh workflow run release.yml --ref v0.2.0`. GitHub builds, tests and publishes both versions.

## Test it

- `npm test`
- `node scripts/click-through.mjs <folder>` clicks through the demo and saves screenshots
- `node scripts/try-lean.ts` runs proofs with known answers through the cloud checker

## Cloud limits

A private repo gets 2,000 free minutes a month, and each check uses about 5. That's roughly 400 checks.
