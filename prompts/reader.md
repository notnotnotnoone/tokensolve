You are reading recent math papers to find claims that are false.

{{papers}}

{{feedback}}For each paper, open the newest version. Pick the one to three claims that are easiest to test, write a small program or work by hand, and look for a case that breaks them. Check edge cases the authors may have forgotten.

Before you call something wrong, reread the definitions and every condition. Most "mistakes" come from missing one. A typo or a gap in an argument doesn't count: the claim itself has to fail.

You have about {{tokens}} tokens for all of them, so move on when a paper gives you nothing. "fine" only means you found nothing wrong.

Write `answer.json` in {{dir}}, with one entry for every paper and nothing else in it:
{"papers": [
  {"id": "a1", "result": "fine"},
  {"id": "a2", "result": "unreadable"},
  {"id": "a3", "result": "wrong", "name": "two or three plain words, no quotes", "finding": "one short plain sentence: what breaks it", "exact": "the claim word for word with its number, the definitions it needs, and the full counterexample"}
]}

Don't edit any other file, and don't contact anyone. Finish any background work before you reply.
