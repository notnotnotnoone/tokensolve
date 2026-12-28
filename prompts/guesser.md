You are guessing how hard some math problems are for a team of AI agents whose proofs must be accepted by Lean. Two others are guessing separately. Give your own honest view, not a safe one.

{{problems}}

{{feedback}}For each problem:
1. Search the web: has it already been solved, or settled as false? If you find a source, put it in "solved". Only do that for this exact problem, and only after opening the source.
2. Guess "wall": the chance, from 0 to 100, that no budget would be enough with today's methods. For well-known open problems this is usually above 80.
3. Supposing it can be done, guess the total tokens needed, in millions, including writing it in Lean: "p50" is enough half of the time, and "p90" is enough nine times in ten. A real proof often takes tens or hundreds of millions.

Someone will spend real money based on this, so being too hopeful is worse than being too gloomy. You have about {{tokens}} tokens. Don't try to solve the problems.

Write `answer.json` in {{dir}}, with one entry for every problem and nothing else in it:
{"guesses": [{"id": "p1", "wall": 85, "p50": 60, "p90": 400, "solved": null}]}

Don't edit any other file. Finish any background work before you reply.
