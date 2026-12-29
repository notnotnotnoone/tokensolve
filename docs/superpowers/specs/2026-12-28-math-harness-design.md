# Math Harness design

Date: 2026-12-28. Status: approved and built. Not yet run with real agents.

Items marked **(my call)** were proposed in this document and approved with it.

## What it is and why

A desktop app that points AI agents at unsolved math and brings back proofs a computer has checked. You choose the problems and the budget. The agents do the math inside T3 Code.

It's for one person, new to math, who wants results for a portfolio. The people who see that portfolio won't know the problems either, so every result must fit in one plain sentence.

**It works if** you can go from "find me something in graph theory" to a computer-checked result you can show, without reading any math.

**It fails if** it calls something a win that isn't, spends more than you agreed to, or needs you to understand the math.

## Words used here

| Word | Meaning |
|---|---|
| Hunt | One session with one focus. It gets its own tab. |
| Commander | The agent that runs a hunt: sends scouts, writes proposals. |
| Scout | A cheaper agent that looks for problems or reads papers. |
| Dive | One serious attempt at one problem. |
| Lead | The agent in charge of a dive. It can use helpers. |
| Oracle | A fresh, strong agent the Lead may ask for help once per dive. |
| Referee | A fresh agent that checks a result without seeing how it was made. |
| Lean | The program that checks proofs. It accepts a proof or it doesn't. |
| Shift | One stretch of work in a dive, ending in a report. |

## What you can do

### Solve problems

1. Start a hunt in your own words, and slide between easy portfolio wins and impactful research. The slider only changes what the scouts look for, never how a win is checked or described.
2. Scouts search for open problems, check that they're still unsolved, and read what others tried. They read History first.
3. Proposals appear as cards. Partial steps and full solves sit side by side, clearly labelled.
4. Set one budget, tick some cards and launch. Each one becomes a dive.

### Disprove papers

1. Start a hunt and choose this kind.
2. After some quick field research, choose **Sweep many** or **Dig into a few**.
3. In a sweep, cheap agents test one paper each and look for a counterexample.
4. A suspect is checked again by a fresh agent, against the newest version of the paper.
5. A suspect that holds up becomes a dive, as long as the sweep's promotion budget allows. You can also press **Dig in**. Sweep agents never prove anything themselves, because every win has to go through Lean and the Referee.

### How a dive ends

| Ending | When | What happens |
|---|---|---|
| Solved | Lean accepts it and the Referee agrees | Saved, with a plain sentence about it |
| Out of time | The budget runs out | It parks, and you choose **Fund** or **Bury** |
| Hard wall | The Lead says no known method works | Buried, with what killed it and what would reopen it |
| Beaten to it | Someone else solved it first | Buried |
| Misread | The problem or paper didn't say what we thought | Buried |

When the Lead is stuck it can ask the Oracle once. If it gets stuck again, it stops.

### Getting credit

1. On a solved problem, press **Write it up**. An agent checks once more that nobody got there first, finds where to send it, and writes a plain explanation and a message.
2. **Publish** puts the proof in a public `math-results` repo on your GitHub, after asking you to confirm.
3. You copy the message and send it yourself. The app always adds that AI did the math.

## The rules it never breaks

1. **A win needs two yeses.** Lean accepts the proof, and a Referee agrees that what was proved is what the problem asked.
2. **The app runs Lean itself.** It never takes an agent's word for it. It also rejects proofs with gaps or added assumptions.
3. **Nobody else sees anything until you press send.** Proofs go to your own private GitHub repo to be checked, and nowhere else. That covers proofs, pull requests and messages to a paper's authors.
4. **A partial step is always called a partial step.**
5. **Only you can add budget.** The Commander can't extend a dive.

## The board

The approved look is [board.html](../../mockups/board.html), with its source in `mockup/`. It uses TokenShare's real components.

- **Hunt tabs** show each hunt's status and whether it needs you.
- **Proposals** has the cards, the sort options, one budget slider and one launch button.
- **Paper sweep** replaces Proposals in a paper hunt, with one square per paper.
- **Running now** shows proof blocks, ideas tried, the lifeline and what's left of the budget.
- **Needs you** holds parked dives.
- **History** is shared by all hunts.

Where each visual gets its data:

| Visual | Data |
|---|---|
| Odds line | The middle of three scouts' separate guesses |
| Error margin | The lowest and highest of those guesses |
| Bricks | The middle guess for "no budget would be enough" |
| Proof blocks | The app's own Lean check of each piece in the Lead's plan |
| Big count before there's a plan | A number from the Lead's last report |
| Ideas tried | The Lead's reports |
| Paper squares | One saved result per paper |

The odds are guesses, and the app says so. It saves each guess next to what really happened, so you can see over time whether the scouts are any good. **(my call)**

## How it runs

### Talking to T3 Code

T3 Code has a command that starts a thread, sends it messages and waits for a reply in a fixed format: `t3 thread start`, `send` and `show`. This has been tested from a small window.

That command has two gaps:

- It has **no way to stop a thread**.
- It **doesn't report tokens used**.

So a dive runs in **shifts (my call)**. The app asks the Lead for one shift of work. The Lead works freely, then writes a short report to a file. T3 can't show the report again later, so a file is the only way to keep it if the app closes. If there's budget left and you haven't pressed Stop, the app sends the next shift.

Shifts aren't there to judge the Lead or catch loops. They only give the app a place to check the budget and your Stop button. This has two effects:

- **Stop** takes effect when the current shift ends. The button says "Stopping after this shift" and links to the thread, where you can stop it right away.
- A dive can go **over budget by up to one shift**. The app shrinks the last shift to keep this small and shows the real total.

A shift is over when the run the app started has ended and the thread has no background tasks left. An agent with leftover tasks can wake itself up and keep spending, so the Lead is told to clear them before it reports, and the app counts tokens again afterwards.

Each shift report has: what it's doing now, ideas tried and why they died, the plan's pieces, whether the Oracle was used, and whether it's done, stuck or still going.

### Counting tokens

Tested and working for Claude ([findings](../../findings/2026-12-28-t3-link.md)). All dives share one T3 project, so the sidebar gets one entry. Every prompt carries its dive's tag, and the app adds up the session logs that hold that tag, helpers included. A budget counts new input, cache writes and output in full, and cache reads at a tenth.

Codex isn't proven yet. If its logs can't be counted, Codex dives use budgets in hours. The app will never show a token count it can't back up.

### The parts

| Part | Its one job |
|---|---|
| Board | Shows the state and sends your clicks. Holds no rules. |
| Engine | Decides what happens next for each hunt and dive |
| T3 link | The only part that runs `t3` commands |
| Lean checker | Sends each check to your private GitHub repo, where GitHub Actions runs Lean |
| Token meter | Adds up what each dive used |
| Library | Saves hunts, dives, guesses and History |
| Prompts | Plain text files, one per agent role |

It's built the way TokenShare is: Electron, React and TypeScript, with one shared list of messages between the board and the engine. Which model fills each role, and how hard it thinks, is a setting. Auto picks by budget and steps up after a failed try. Only Claude models are offered, because the app can't count tokens for others. Your other app still handles quota.

### Files

Each dive gets its own folder with its proof, notes and reports. The Library is saved in the app's data folder. Closing the app doesn't stop a shift that's already running. When it reopens, it reads the thread and carries on from there. **(my call)**

### When something breaks

| Problem | What the app does |
|---|---|
| T3 Code isn't running | Says so, pauses, and carries on once it's open |
| A shift fails, or its report is unreadable | Asks once more, then puts the dive in Needs you |
| The plan's usage limit is hit | Pauses the dive. The wait doesn't count against its budget |
| Lean runs out of memory or time | Tells the Lead that piece wasn't checked. It's never counted as accepted |
| The agent is waiting for an answer | Shows it in Needs you |

## Limits

- **Lean runs in the cloud**, so it uses none of this computer's memory or disk. A check takes about 5 minutes, and a private repo gets 2,000 free minutes a month, or roughly 400 checks.

## Approaches considered

**Where it lives.** You chose a separate app beside T3 Code, over changing T3 Code itself. A changed copy would break with every T3 update.

**How it drives the agents (my call).**

| Way | Good | Bad |
|---|---|---|
| **App sends shifts (picked)** | Budget, Stop and progress all work with what T3 offers today | Stop isn't instant |
| One long thread that writes progress to a file | Simplest | Nothing can stop it at the budget |
| T3's own workflows | They can be cancelled, and survive restarts | Newer, and ties the engine to T3. Worth another look if shifts fall short |

## Order of work

Each step ends with something that works.

1. **Prove the link.** A throwaway test: a button starts a thread, gets a report in the right format, sends a second shift and counts its tokens. If a part fails, this design changes before anything else is built.
2. **One dive by hand.** You type in a problem. Shifts, the Lean checker, all five endings and the Referee work. The screen is plain.
3. **The solve board.** Hunts, scouts, proposals, odds and History, with the approved look.
4. **Papers.** Sweep, suspects and promotion.
5. **Extras.** A line saying what finished since last time, a page of wins, and getting credit.

Steps 1 and 2 come first because the rest is worthless without them.

In testing, a new thread cost about 63,000 tokens before any real work. So a dive stays in one thread, and step 4 has to test how many papers one cheap agent can read before it picks a sweep size.

## Testing

- The engine is tested with a fake T3 link, so tests cost no tokens. One test covers an agent that wakes itself up after its report.
- Tests cover every ending, going over budget, stopping, and reopening the app partway through a shift.
- The Lean checker is tested with a good proof, a broken one, one with a gap and one with an added assumption.
- Before the first real dive, the app has to re-prove a small known result from start to finish.

## Not in this version

- Bug bounties or open source issues
- Loop detectors or other automatic nannying
- Choosing models based on quota
- Using friends' plans
- Pictures generated for each problem
- Sending anything automatically

## Left to the builder

File formats, how long a shift is, the exact prompts, how many scouts run at once, and the default budgets.
