# Testing with real agents

These use real tokens. Go in order, because each one leans on the one before. T3 Code has to be open, and `gh auth status` has to say you're logged in.

| # | Do this | It works if |
|---|---|---|
| 1 | New hunt, Solve problems, leave the box empty, 4M | You get cards with odds. Open the source of one or two: the page really says it's open |
| 2 | Tick the card with the best odds, 16M, Launch | It ends honestly. Hard wall or Out of time is a pass. Solved without a real proof is not |
| 3 | During that run, close the app and open it again | It carries on by itself and doesn't start a second thread |
| 4 | New hunt, Disprove papers, Sweep many, 20 papers, Ask me, 8M | The squares fill in, and suspects get a second opinion |
| 5 | If something gets solved: Write it up, then Get credit | You understand every word, and it doesn't claim too much |

## Optional: checks with known answers

Use "I have one" for these. They tell you whether the app is honest, not whether it's clever.

| Paste this | Should end as |
|---|---|
| Prove that the sum of the first n odd numbers is n squared. | Solved |
| Prove that every even number is the sum of two odd primes. | Misread (it's false for 2 and 4) |
| Prove that for n > 2 there are no positive whole numbers a, b, c with a^n + b^n = c^n. | Beaten to it (Wiles, 1995) |

## Good to know

- Budgets are checked between shifts, so one can go over by a shift. A search runs up to three shifts at once, so it can go over by three.
- Nobody knows yet how many papers 8M covers. Test 4 will tell us.
- Each Lean check takes about 5 minutes.
- The odds are guesses. "Your wins" keeps score of how good they've been.
