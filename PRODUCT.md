# Product

<!-- impeccable:product-schema 1 -->

Status: design approved (`docs/superpowers/specs/`). All of it is built and works in the demo. It hasn't been run with real agents. The app has no final name.

## Platform

desktop (Electron app that sits beside stock T3 Code, the way TokenShare does)

## Users

One person, new to math, who runs AI agent swarms on their own subscriptions. They want results for a portfolio seen by hackathon judges who won't know the individual problems.

## Product Purpose

Point a swarm at unsolved math and get proofs that a computer has checked. The user picks problems and budgets; agents do the math in T3 Code threads. Success: a merged proof the user can describe in one sentence.

## Capabilities and Constraints

- **Mode 1, solve problems:** a research sweep proposes problem cards, the user launches some, and each gets a deep dive.
- **Mode 2, disprove papers:** field research suggests recent papers, then a paper sweep or a deep dive. Sweep finds it can't prove are promoted to a deep dive, within a promotion budget.
- **Odds:** each card splits into solved, out of time and hard wall. More budget moves out of time into solved. It never shrinks the hard wall.
- **Partial steps and full solves** are both shown, clearly labelled, with what is left afterwards.
- A deep dive gets one lifeline to a fresh Oracle when it is stuck.
- Out of time parks the work, and the user picks Fund or Bury. Everything that ends goes to one shared History.
- A win means Lean accepts it and a fresh referee agrees. Nothing is sent to anyone until the user presses send.
- **Credit:** wins get written up, published to the user's public `math-results` repo on request, and sent by the user. AI involvement is always stated.
- No static rules such as loop detectors. Quota belongs to the user's other app. Auto picks models by budget and failed tries, never by quota.
- Lean runs on GitHub Actions in the user's own private repo. That repo is the only place proofs go before the user presses send.

## Unproven

- Counting tokens for Codex dives. Driving T3 Code and counting Claude tokens both work (`docs/findings/`).

## Evidence on Hand

One real win: PR #388403 on LeftToSolve, a partial step of a conjecture, accepted and merged. One real dead end: oeis-a399998, a hard wall. Everything else on screen must be labelled as sample.

## Product Principles

1. Plain English first. The math is there on request.
2. Never overstate a win: a partial step is called a partial step.
3. The user sees the price before anything spends it.
4. A dead end says what killed it and what would reopen it.
