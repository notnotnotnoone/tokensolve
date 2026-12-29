# Plan budgets and the hiring manager

Date: 2026-12-28. Status: shares approved and started on 2026-12-29. Done: pricing and share-to-dollars in `model-kit/core/wallet.ts`. Launched problems take shares, pause when they're used up, and can be topped up. Searches and paper digs take shares too, and Auto is now the hiring manager (see "As built").

Items marked **(my call)** were filled in while writing, not decided by you. Check those first.

## What it is and why

Today you set a budget in tokens, which means nothing to a person, and only a fixed list of models can do the work. After this change you say how much of each plan to use, such as 20% of Antigravity's week, 10% of OpenCode's month and 40% of Claude's 5 hours. The app turns that into dollars of work and picks a model for each job: expensive ones for hard jobs, cheap ones for easy jobs.

This replaces two lines in the [first design](2026-12-28-math-harness-design.md): that only Claude models are offered, and that choosing models by quota is out of scope.

**It works if** you can launch across several plans without seeing the word "token", and each plan gives up about what you agreed to.

**It fails if** it spends clearly more of a plan than you said, runs out before the final check, or hides why it picked a model.

## Decided by you

- Any model linked to T3 Code can be used, through a model selector.
- Budgets are shares of plans.
- A share is **one total**. 40% of a 5-hour limit can be 20% now and 20% after it refills. It doesn't start again with each refill.
- Under the hood, everything is counted in dollars.
- **The hiring manager** picks models: before each shift, the cheapest model that's smart enough for the job, moving up after a failed try, with money for the Referee set aside first.

## What you see

```
Budget                                   
  Claude        [5-hour ▾]  ●────────  40%    29% left now, the rest after 10:20 PM
  Gemini        [Week ▾]    ●───       20%    100% left
  OpenCode      [Month ▾]   ●─         10%    44% left
  Antigravity's Claude and GPT                Used up until Thursday
                             About $31 of work, split across 2 problems

Models
  Lead          Auto ▾     Opus 5.6 now. The cheapest that's smart enough
  Referee       Auto ▾     Gemini Neon. Strong, and not from the Lead's company
  Reads papers  GLM-5.3 ▾  Your pick
```

The amounts and picks above are made up.

- The budget is for the **whole launch** and is split evenly between the problems you ticked. Today's slider is per problem, but 40% each for three problems would be 120%. **(my call)**
- Each job is set to **Auto** or to a model and effort you choose. Light, Balanced and Strongest go away, because the size of the share now does their job. **(my call)**
- Dollars appear as "about $31 of work". A note says that's the API list price, not a charge.
- Running dives show the share used per plan, and which model is working and why.
- **Fund** adds shares the same way.

## From a share to dollars

1. **Price the work.** The meter already counts input, cache writes, cache reads and output for Claude, Gemini and OpenCode. It will also record the model behind each reply. Each kind of token is multiplied by that model's list price.
2. **Learn what 1% is worth.** Over the same stretch of time, divide the dollars used on this computer, in every project, by how far the plan's meter moved. Keep one rate for each limit of each plan.
3. **Work out what's left.** Before each shift: share × current rate − dollars this dive has spent on that plan. A better rate corrects the budget while the dive runs.

Usage on other devices moves the meter without showing up in the logs here. That makes 1% look cheaper than it is, so the app stops early rather than late.

**Before there's a rate,** the app uses this computer's existing logs since the limit last reset. If the meter has moved less than 5%, that's too little to go on. The first shift is then a small one that measures it. **(my call)**

**Each plan is its own wallet.** Dollars never move between plans. Antigravity counts as two, because Gemini has one limit and its Claude and GPT models have another.

**When a limit is nearly full** (95%), the app sends nothing more to that plan until it refills. This also avoids paid extra usage. Other plans in the budget carry on. **(my call)**

A dive can still go over by up to one shift, as it can today.

## The hiring manager

It's a plain function with no AI in it. It gets the job, the models, the wallets and what has failed. It returns a model, an effort and a one-line reason.

1. Set aside enough for the Referee, based on what past checks cost.
2. Keep models with a score, a price and money left in their plan.
3. Drop the ones below the job's bar.
4. Take the one with the lowest expected cost for that job: what it cost here before, or an estimate from its prices.
5. If nothing qualifies, park the dive and say why. It never quietly uses a weaker model.

Bars are a share of the best score among your linked models, so they still work when Artificial Analysis changes its scale. These starting values are **(my call)**:

| Job | Bar |
|---|---|
| Finding and reading papers | 60% |
| Scout, guesser, translator, writer | 75% |
| Lead, rechecker | 88% |
| Referee | 92% |
| Oracle | The best one you can afford |

- **After a failed try,** the next pick must score higher than the one that failed.
- **The Lead keeps its model** between shifts, because switching means rereading everything. It moves after the lifeline, or when its plan's share is gone.
- **The Referee comes from a different company than the Lead** when one clears the bar. Otherwise it's a fresh agent, as today.
- **Effort** stays what Balanced uses for each job today, one step higher after a failed try. **(my call)**

Before launch, the app checks that at least one of your chosen plans can pay for a Referee, and tells you if none can.

**As built (2026-12-29).** `model-kit/core/hire.ts` picks, and `backend/models.ts` holds the bars. It differs from the above:
- "Cheapest" goes by list price, not by what the job cost here before.
- A tenth of each share is held back for the Referee and rechecker, not an amount based on past checks.
- There is no check before launch that a Referee can be paid for. The dive parks and says why.
- Light, Balanced, Strongest and My own are still there. Only Auto hires.
- A budget in tokens (no dollar figure for a needed plan) keeps to Claude.
- A dig into a paper takes a quarter of the search's share, up to 1, 2 or 4 by itself.

## Where the facts come from

| Fact | Source |
|---|---|
| Models and their effort settings | The files T3 Code keeps in `~/.t3/caches` |
| How full each plan is | The same files. All three plans were readable on 2026-12-28 |
| Scores and prices | Artificial Analysis, with your own free key, fetched once a day |
| Math ability | Artificial Analysis' [CritPt v2](https://artificialanalysis.ai/evaluations/critpt-v2), for the Lead, Oracle, Referee and rechecker. Every other job uses the Intelligence Index |
| Tokens | The logs the meter already reads |

- **The key** is stored encrypted on this computer. Without one, Auto is off and you choose the models. The app can't ship with the data, because the free tier doesn't allow passing it on. A credit line appears wherever scores do.
- **CritPt is the closest fit, not a perfect one.** It's 70 unpublished research-level physics problems. Artificial Analysis has no Lean or proof test that we could find. Scores for single tests aren't in the free tier, so they're typed in from the website, in `backend/scores.ts`. Most models have a score for each effort level. When one test is missing, the app works it out from the other, using the models that have both, and marks it as an estimate.
- **Models without a matching score or price** can be chosen by hand but never by Auto. The app doesn't guess a match.
- **Plans the app can't count,** such as Command Code, can also be chosen by hand. A budget can't stop them, so you set a number of shifts instead, and the app says why. **(my call)**

## Changes to what exists

| Part | Change |
|---|---|
| `models.ts` | The fixed list, presets and token thresholds go. The hiring manager replaces `choose` |
| `meter.ts` | Reports tokens per plan and model instead of one total |
| New: plans | Reads T3's files and works out the rates. Starts from the reader in Tokenuse |
| New: scores | Fetches, saves and matches Artificial Analysis data |
| `engine.ts`, `hunt.ts` | `spent >= budget` becomes "no wallet can pay for the next job" |
| `t3.ts`, `shifts.ts` | Accept any T3 provider. When one plan is full, only that plan waits |
| Prompts | Agents still get a rough token allowance, worked out from dollars and their model's price |
| Budget slider, cards, tiles, settings | As shown above |

**Odds.** Scouts guess in tokens, and a cheap model would make the same dollars look like far more progress. So the app converts dollars to tokens at the price of the Lead it would hire. **(my call)**

**Sweeps.** The promotion budget becomes a part of the hunt's own share, plus the most dives it may start. **(my call)**

**Open dives** that began with a token budget finish under it. History keeps showing tokens for them. **(my call)**

## Approaches considered

| Way | Good | Bad |
|---|---|---|
| Split the money by job up front | Predictable | The Referee's money sits idle while the Lead runs out |
| **Hiring manager (picked)** | Wastes least, and can always say why | Someone has to set the bars |
| The Lead hires | Most flexible | Pays the most expensive agent to do admin, and it may pick itself |

## Order of work

1. **Prove the money.** A small script shows what 1% of each plan is worth, from real logs and meters. It also has to answer three open questions: how to get a fresh reading (OpenCode's was hours old), whether the free tier gives scores per effort level, and how many T3 models match a score. If the dollar amounts jump around too much to trust, this design changes before anything else is built.
2. **Any model.** The list comes from T3, and every job gets a selector.
3. **Wallets.** Shares replace tokens in the engine and on the board.
4. **Hiring manager.** Auto, the Referee's money, moving up and the reasons.

Step 1 needs the Artificial Analysis key. It starts no agents.

## What the money check found (2026-12-29)

Run it with `node scripts/money-check.mjs`.

- **Claude holds steady.** At the normal rate, 1% of the 5-hour limit is about $0.31 (28 of 30 stretches within a quarter of that), and 1% of the week about $2.35 to $2.67.
- **Promotions change the rate.** From Dec 21 to Jan 3 Claude [counts usage half](https://support.claude.com/en/articles/19096155-holiday-2026-usage-promotion), so 1% buys twice as much. The script removes this. The app must too, or a rate learned during an offer will overspend the plan after it ends. It should not trust readings from across a sharp change in rate. **(my call)**
- **Claude has history.** T3's logs keep a meter reading with each reply, so there's a rate from the first launch.
- **OpenCode Go needs no learned rate.** It publishes a [dollar limit per model](https://opencode.ai/docs/go/), all drawing on one meter, so each model uses the plan at its own speed. Logs and limits give 66% of this month against 58% on the meter. The hiring manager should count OpenCode this way, not with one rate.
- **Gemini has no history.** Only the latest reading is kept, and it's at 0%. The app has to save readings as it goes, and measure with a small first shift.
- **Prices and totals already exist.** T3 Code keeps a price list and daily priced totals in `~/.t3/userdata`. OpenCode's own cost field is now always zero.

**Added the same day.** Models the Artificial Analysis charts leave out are rated by averaging other benchmarks from [Epoch AI's data](https://epoch.ai/data/benchmark_data.zip), each first converted to the app's scale (`scripts/average-scores.mjs`). They're marked as estimates. The new-hunt screen now shows the most each plan has left, ahead of the budgets themselves.

**The subsidies chart.** `backend/subsidies.ts` holds 128 plans copied on 2026-12-29 (SemiAnalysis and Real API Pricing). It covers Gemini, and anyone with no logs of their own. Your measured figures come first. On OpenCode only DeepSeek V4.1 Flash and Hy4.1 flash are to be used, at $100 a month each, so Auto must not pick anything else there.

**Settings and sharing.** `node scripts/fetch-subsidies.mjs` rebuilds the chart's figures from mypriors.com/subsidies. In the app you can pick your plan, add any plan on the chart, correct a price or a month's use, and add or remove offers. Sharing is off by default. The server is `model-kit/server/`, on Cloudflare's free plan since 2026-12-29.

**Reusing it.** Another project copies `model-kit/` (see its README). The paths above from before that move, such as `backend/plans.ts`, now live in `model-kit/core/`, and the scripts in `model-kit/scripts/`.

## Testing

Tests use made-up plans, scores and logs, so they cost nothing. They cover:

- a share spent across a refill
- other devices moving the meter
- one plan running out while another carries on
- the Referee's money staying untouched
- moving up after a failed try, and no model qualifying
- a missing or old reading, and a model with no score
- reopening the app partway through a shift

## Not in this version

- Scoring models on your own math results. The app saves what each model cost and whether it worked, so this can come later.
- Paying for API use directly
- Using friends' plans
- Moving work between plans just because one is about to reset

## Left to the builder

File formats, name matching rules, how past costs are averaged, and exact wording.
