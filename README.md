# TokenSolve

Finds unsolved math problems, points AI agents at them, and gets you credit for what they solve. Agents work in T3 Code. Lean checks their proofs on GitHub's computers, so you don't install it.

<img src="docs/assets/tour.gif" alt="TokenSolve demo: pick problems, launch three agents, watch a proof land, and see the credit sheet" width="800">

## Get it

Download the latest zip from the [Releases page](https://github.com/notnotnotnoone/tokensolve/releases/latest). [Release notes](docs/release-notes.md) say how to open it on each system.

- **Mac (Apple Silicon, M1 or newer):** `TokenSolve-0.1.0-mac-apple-silicon.zip`
- **Windows x64:** `TokenSolve-0.1.0-windows-x64.zip`

You need T3 Code open, the GitHub CLI logged in (`gh auth login`), and Node installed. Lean checks run in a private repo of yours, set up as in [lean/README.md](lean/README.md).

## What it does

1. **Solve problems:** a scout finds open problems, and three others separately guess the odds. You pick cards and set a budget.
2. **Disprove papers:** sweep many papers for false claims, or get a short list to dig into.
3. **Every win needs two yeses:** Lean accepts the proof, and a fresh Referee agrees it answers the problem.
4. **Models:** Auto picks a model and effort for each job by budget, and steps up when a try fails. Settings also has three ready-made sets, or you pick each one from Claude, Gemini and DeepSeek. A problem's Lead thread switches model in place when its pick changes, keeping its notes and history. Budgets count tokens for all three providers.
5. **Credit:** an agent checks it's still new and writes it up. You publish it to a public `math-results` repo and send the message yourself. It always says AI did the math.

## A look inside

The clip and screenshots below are from the built-in demo (`npm run fake`) with pretend agents and sample data.

**Odds before you spend.** Each proposal carries a range and a hard-wall estimate, so you can compare a partial step against a full solve before launching anything.

<img src="docs/assets/proposals.png" alt="Proposal cards with odds, a budget slider, and three problems selected" width="800">

**Watch it work.** Running now shows what the agents are checking, the ideas that already failed, and what each problem has cost so far.

<img src="docs/assets/running.png" alt="A running deep dive showing 3.4M cases checked, ideas tried, and the budget left" width="800">

**Two yeses, then credit.** Lean accepts the proof and a Referee agrees. The result is saved, can be written up, and only becomes public when you say so.

<img src="docs/assets/solved.png" alt="Solved panel showing a partial step accepted by Lean and the Referee" width="800">

<img src="docs/assets/credit.png" alt="Credit sheet with the GitHub publish step and a message that says AI did the math" width="800">

**Paper sweep.** Cheap agents read many papers for claims that might be wrong. A promising one becomes a problem of its own and gets a full deep dive.

<img src="docs/assets/papers.png" alt="Paper sweep grid, suspect list with verdicts, and a running deep dive" width="800">

## Run it

```bash
npm install
npm start        # the real app
npm run fake     # a free demo with pretend agents
```

The real app needs T3 Code open and the GitHub CLI logged in (`gh auth login`).

## Where things are

- `backend/hunt.ts` decides what a search does next, and `backend/engine.ts` does that for one problem. `hunter.ts` and `runner.ts` carry it out
- `backend/models.ts`: which model does which job, and Auto's rules
- `backend/credit.ts`: write-ups and publishing
- `prompts/`: what each agent is told
- `lean/`: the checker. `sh scripts/push-lean.sh` sends it to your private GitHub repo
- `src/`, `electron/`: the window
- `docs/problem-suite.md`: how to test it with real agents

Everything is saved in `%APPDATA%\TokenSolve`, or `~/Library/Application Support/TokenSolve` on a Mac.

To make a release, raise the version in `package.json`, push a tag such as `v0.2.0`, and if no build starts, run `gh workflow run release.yml --ref v0.2.0`. GitHub builds, tests and publishes both versions.

## Test it

- `npm test`
- `node scripts/click-through.mjs <folder>` clicks through the demo and saves screenshots
- `node scripts/try-lean.ts` runs proofs with known answers through the cloud checker

## Cloud limits

A private repo gets 2,000 free minutes a month, and each check uses about 5. That's roughly 400 checks.
