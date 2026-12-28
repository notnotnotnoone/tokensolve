# Math Harness

Point AI agents at unsolved math and get back proofs a computer has checked. Agents work in T3 Code. Lean checks their proofs on GitHub's computers, so you don't install it.

## Run it

```
npm install
npm run build
npm start        the real app
npm run fake     a free demo with pretend agents
```

The real app needs T3 Code open and the GitHub CLI logged in (`gh auth login`).

In the demo, a word in the problem's name picks the ending: "wall", "slow", "false", "known" or "ask". Anything else gets solved.

## Where things are

- `backend/`: what happens next, T3, Lean and token counting
- `prompts/`: what each agent is told
- `lean/`: the checker. `sh scripts/push-lean.sh` sends it to your private GitHub repo
- `src/`, `electron/`: the window
- `docs/problem-suite.md`: five real problems to try

Your problems are saved in `%APPDATA%\Math Harness`. Models can be changed in `settings.json` there.

## Test it

- `npm test`
- `node scripts/click-through.mjs <folder>` clicks through the demo and saves screenshots
- `node scripts/try-lean.ts` runs proofs with known answers through the cloud checker

## Cloud limits

A private repo gets 2,000 free minutes a month, and each check uses about 5. That's roughly 400 checks.
