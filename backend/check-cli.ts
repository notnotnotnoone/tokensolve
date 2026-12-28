// Lets an agent check its own files: node check.cjs <owner/repo> <folder> [Dive.piece ...]
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { command } from "./command.ts";
import { createLean, type Verdict } from "./lean.ts";

async function main(): Promise<void> {
  const [repo, folder, ...pieces] = process.argv.slice(2);
  if (!repo || !folder) throw new Error("Usage: node check.cjs <owner/repo> <folder> [Dive.piece ...]");
  const lean = createLean(command("gh"), repo);
  const statement = readFileSync(join(folder, "Statement.lean"), "utf8");
  const proof = join(folder, "Proof.lean");
  const say = (name: string, verdict: Verdict) => console.log(verdict.ok ? `ACCEPTED ${name}` : `${verdict.kind === "rejected" ? "REFUSED" : "NOT CHECKED"} ${name}: ${verdict.why}`);
  if (!existsSync(proof)) return say("Statement.lean", await lean.checkStatement(statement));
  const result = await lean.checkProof(statement, readFileSync(proof, "utf8"), pieces);
  say("Dive.main", result.main);
  for (const [name, verdict] of Object.entries(result.pieces)) say(name, verdict);
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
