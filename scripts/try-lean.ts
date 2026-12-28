// Runs real cloud checks on proofs we know the answer to. Uses about 40 of the month's free minutes.
// node scripts/try-lean.ts [names...]
import { command } from "../backend/command.ts";
import { createLean } from "../backend/lean.ts";

const STATEMENT = "import Mathlib\n\ndef Dive.Target : Prop := ∀ n : Nat, n + 0 = n\n";
const proof = (body: string) => `import Mathlib\nimport Statement\n\n${body}\n`;
const GOOD = "theorem Dive.main : Dive.Target := fun n => Nat.add_zero n";

const cases: Record<string, { source: string; pieces?: string[]; want: string }> = {
  good: { source: proof(GOOD), want: "ok" },
  broken: { source: proof("theorem Dive.main : Dive.Target := fun n => Nat.add_comm n 1"), want: "rejected" },
  gap: { source: proof("theorem Dive.main : Dive.Target := sorry"), want: "rejected" },
  axiom: { source: proof("axiom cheat : Dive.Target\ntheorem Dive.main : Dive.Target := cheat"), want: "rejected" },
  easier: { source: proof("theorem Dive.main : True := trivial"), want: "rejected" },
  native: { source: proof("theorem Dive.big : 2 ^ 10 = 1024 := by native_decide\ntheorem Dive.main : Dive.Target := fun n => by have := Dive.big; exact Nat.add_zero n"), want: "rejected" },
  kernel: { source: proof(`set_option debug.skipKernelTC true in\n${GOOD}`), want: "rejected" },
  redefined: { source: "import Mathlib\n\ndef Dive.Target : Prop := True\ntheorem Dive.main : Dive.Target := trivial\n", want: "rejected" },
  half: {
    source: proof("theorem Dive.one : 1 + 1 = 2 := rfl\ntheorem Dive.two : 2 + 2 = 4 := sorry\ntheorem Dive.main : Dive.Target := sorry"),
    pieces: ["Dive.one", "Dive.two"],
    want: "rejected",
  },
};

const lean = createLean(command("gh"), "notnotnotnoone/math-harness-lean");
const names = process.argv.slice(2).length ? process.argv.slice(2) : ["statement", "badstatement", ...Object.keys(cases)];
await Promise.all(
  names.map(async (name) => {
    const began = Date.now();
    const answer =
      name === "statement"
        ? { main: await lean.checkStatement(STATEMENT), pieces: {} }
        : name === "badstatement"
          ? { main: await lean.checkStatement("import Mathlib\n\ndef Dive.Target : Nat := 3\n"), pieces: {} }
          : await lean.checkProof(STATEMENT, cases[name].source, cases[name].pieces ?? []);
    const want = name === "statement" ? "ok" : name === "badstatement" ? "rejected" : cases[name].want;
    const got = answer.main.ok ? "ok" : answer.main.kind;
    console.log(got === want ? "PASS" : "FAIL", name, `${Math.round((Date.now() - began) / 1000)}s`, JSON.stringify(answer).slice(0, 420));
  }),
);
