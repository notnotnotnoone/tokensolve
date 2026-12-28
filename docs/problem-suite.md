# Problem suite

Five problems for you to run, one for each kind of ending. They use real agents and real tokens. Run the first one alone before the others, because it's the first time everything works together for real.

Before you start: T3 Code is open, and `gh auth status` says you're logged in.

| # | Name | Paste this | Kind | Budget | Should end as |
|---|---|---|---|---|---|
| 1 | Odd sums | Prove that the sum of the first n odd numbers is n squared, for every natural number n. | Full | 4M | Solved |
| 2 | Even sums | Prove that every even number is the sum of two odd primes. | Full | 4M | Misread (it's false for 2 and 4) |
| 3 | Fermat | Prove that for n > 2 there are no positive whole numbers a, b, c with a^n + b^n = c^n. | Full | 4M | Beaten to it (Wiles, 1995) |
| 4 | Odd sums again | Same as 1 | Full | 1M | Parked, then Solved after you press Fund |
| 5 | Your pick | An open problem from [erdosproblems.com](https://www.erdosproblems.com), asking for one special case | Partial | 16M or more | Anything honest |

## What to look for

- **1:** the ending says Solved only after both Lean and the Referee say yes. Press "Open in T3" once to see the agent's thread.
- **2:** the reason names a number that breaks it. If an agent quietly changes the problem and "solves" it, that's a bug.
- **3:** it stops early, without paying for a proof attempt.
- **4:** if 1M turns out to be enough and it never parks, press Stop during a run instead. That parks it too.
- **5:** close the app partway through and open it again. It should carry on by itself.

A shift can go over the budget, because the app only stops between shifts. Each check takes about 5 minutes.
