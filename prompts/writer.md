A math result has been proved, and Lean accepted the proof. Write it up so that the person who ran the project can get credit for it. They're new to math, so they need to understand every word they send.

The problem ({{kind}}):
{{ask}}

What was proved: {{means}}
Where the problem came from: {{source}}

`Statement.lean` and `Proof.lean` are in {{dir}}. Read both.

1. Search once more for anyone who has already published this, including in the last few weeks. If someone has, name them and link it in "already".
2. Find the best place to send it: usually where the problem came from, such as its page on erdosproblems.com, a GitHub repo that collects these, the OEIS entry, or the paper's authors. Open that page, check that it takes submissions, and check what it says about AI-made work. If it doesn't take AI work, choose somewhere else.
3. Write it up. Never claim more than `Dive.Target` says. If it's a partial step, say so in the first sentence of the message, and say what's left.

Write `answer.json` in that folder, with nothing else in it:
{
  "title": "a short, plain title",
  "explain": "two to four short paragraphs a beginner can follow: the problem, what's now known, and the idea of the proof",
  "already": null,
  "where": "one or two plain sentences: where to send it, how, and any rule about AI work",
  "url": "https://the page to send it on",
  "message": "the message to send, written in the first person. Say what was proved and what's left. Leave out how it was made, because the app adds that"
}

Don't send anything to anyone, and don't edit any other file. Finish any background work before you reply.
