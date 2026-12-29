// After a win: writes it up, and puts it on your GitHub when you say so.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { RunCommand } from "./command.ts";
import type { Library } from "./library.ts";
import type { Choose } from "./models.ts";
import type { Count } from "./runner.ts";
import { LEAN_VERSION, readAnswer, type MakePrompt } from "./prompts.ts";
import type { Owner, Shifts } from "./shifts.ts";
import type { Credit, Dive } from "./types.ts";

const words = z.string().trim().min(1);
export const creditSchema = z.object({
  title: words.transform((t) => t.replace(/\s+/g, " ").slice(0, 120)),
  explain: words,
  /** Someone who got there first, found on a last look. */
  already: z.string().nullable(),
  where: words,
  url: z.string().trim().refine((url) => /^https:\/\/\S+$/.test(url), "has to be an https link"),
  message: words,
});

export const RESULTS_REPO = "math-results";
const BLANK: Credit = { state: "making", run: null, shift: 0, why: "", title: "", explain: "", already: null, where: "", url: "", message: "", published: null };

/** Always added by the app, so it's never left to an agent to mention. */
export const disclosure = (name: string) => `AI agents found and wrote this proof. ${name || "I"} chose the problem and ran the agents. Lean ${LEAN_VERSION} checked the proof by computer.`;

export function readme(dive: Dive, credit: Credit, name: string): string {
  return [
    `# ${credit.title}`,
    dive.summary,
    dive.kind === "partial" ? "This is a partial step, not a solution to the whole problem." : "",
    credit.explain,
    `## How it was made\n\n${disclosure(name)}`,
    `## Check it yourself\n\n\`Statement.lean\` says what is proved, and \`Proof.lean\` proves it as \`Dive.main\`. Both need Lean ${LEAN_VERSION} and the matching version of Mathlib.`,
    dive.source ? `The problem came from ${dive.source}` : "",
  ].filter(Boolean).join("\n\n") + "\n";
}

export interface CreditParts {
  library: Library;
  divesDir: string;
  shifts: Shifts;
  prompt: MakePrompt;
  count: Count;
  choose: Choose;
  /** The name you want on your results. */
  name: () => string;
  gh: RunCommand;
  onChange: () => void;
}

export function createCredit(parts: CreditParts) {
  const { library, shifts } = parts;
  const busy = new Map<string, Promise<void>>();
  const folder = (id: string) => join(parts.divesDir, `${id}-credit`);
  const packageDir = (id: string) => join(folder(id), "package");

  function change(id: string, over: Partial<Credit>, dive: Partial<Dive> = {}): void {
    const before = library.get(id)!;
    library.save({ ...before, ...dive, credit: { ...(before.credit ?? BLANK), ...over } });
    parts.onChange();
  }

  async function make(id: string, reopened: boolean): Promise<void> {
    const dive = library.get(id)!;
    const { shift, run } = dive.credit!;
    const dir = folder(id);
    const tag = `[dive:${id} role:writer shift:${shift}]`;
    const owner: Owner = { waitingOn: () => library.get(id)!.waitingOn, wait: (waitingOn) => change(id, {}, { waitingOn }) };
    const pick = parts.choose("writer", { budget: dive.budget, harder: false });
    const fail = (why: string) => change(id, { state: "failed", run: null, why }, { waitingOn: null });
    try {
      let started = run;
      if (!started) {
        mkdirSync(dir, { recursive: true });
        if (!reopened) rmSync(join(dir, "answer.json"), { force: true });
        writeFileSync(join(dir, "Statement.lean"), dive.statement!);
        writeFileSync(join(dir, "Proof.lean"), readFileSync(join(parts.divesDir, id, "Checked.lean")));
        const prompt = parts.prompt("writer", dive, { dir, shift, tag, history: [], checkCommand: "" });
        started = await shifts.send(owner, { tag, prompt, title: `${dive.name}: writer`, pick, threadId: null, maybeSent: reopened });
        change(id, { run: { threadId: started.threadId, runId: started.runId } });
      }
      const { seen, why } = await shifts.finish(owner, started, tag, pick, () => {});
      const { spent, cost = null } = await parts.count(id);
      change(id, {}, spent > library.get(id)!.spent ? { spent, cost } : {});
      if (seen === "waiting") return fail("The agent asked a question instead of finishing. Try again.");
      if (seen === "failed") return fail(why);
      const said = readAnswer(join(dir, "answer.json"), creditSchema);
      if ("bad" in said) return fail(said.bad);
      change(id, { ...said.value, already: said.value.already?.trim() || null, state: "ready", run: null, why: "" });
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  }
  function begin(id: string, reopened = false): void {
    if (busy.has(id)) return;
    busy.set(id, make(id, reopened).finally(() => busy.delete(id)));
  }

  /** Written fresh each time, so a changed name in Settings shows up. */
  function pack(id: string): string {
    const dive = library.get(id);
    if (dive?.credit?.state !== "ready") throw new Error("This one isn't written up yet.");
    const dir = packageDir(id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "README.md"), readme(dive, dive.credit, parts.name()));
    for (const file of ["Statement.lean", "Proof.lean"]) writeFileSync(join(dir, file), readFileSync(join(folder(id), file)));
    return dir;
  }

  async function publish(id: string): Promise<void> {
    const dir = pack(id);
    const dive = library.get(id)!;
    const ask = async (args: string[], input?: string) => {
      const { code, out, err } = await parts.gh(args, input);
      if (code !== 0) throw new Error(`GitHub said no: ${(err || out).trim().slice(0, 300)}`);
      return out.trim();
    };
    const repo = `${await ask(["api", "user", "--jq", ".login"])}/${RESULTS_REPO}`;
    const found = await parts.gh(["api", `repos/${repo}`, "--jq", ".private"]);
    if (found.code !== 0) {
      if (!/404|not found/i.test(found.err + found.out)) throw new Error(`GitHub said no: ${(found.err || found.out).trim().slice(0, 300)}`);
      await ask(["repo", "create", repo, "--public", "--add-readme", "--description", "Math results checked by computer"]);
    } else if (found.out.trim() === "true") throw new Error(`Your ${RESULTS_REPO} repo is private, so nobody would see this. Make it public on GitHub first.`);

    const slug = `${dive.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "result"}-${id}`;
    for (const file of ["Statement.lean", "Proof.lean", "README.md"]) {
      const path = `repos/${repo}/contents/${slug}/${file}`;
      const old = await parts.gh(["api", path, "--jq", ".sha"]);
      const body = { message: `Add ${dive.name}: ${file}`, content: readFileSync(join(dir, file)).toString("base64"), ...(old.code === 0 ? { sha: old.out.trim() } : {}) };
      await ask(["api", "-X", "PUT", path, "--input", "-"], JSON.stringify(body));
    }
    change(id, { published: `https://github.com/${repo}/tree/HEAD/${slug}` });
  }

  return {
    write(id: string): void {
      const dive = library.get(id);
      if (dive?.end !== "solved" || !dive.statement || !existsSync(join(parts.divesDir, id, "Checked.lean"))) throw new Error("Only solved problems can be written up.");
      if (dive.credit?.state === "making") return;
      change(id, { ...BLANK, shift: dive.shift + 1, published: dive.credit?.published ?? null }, { shift: dive.shift + 1 });
      begin(id);
    },
    pack,
    publish,
    resumeAll(): void {
      for (const dive of library.dives()) if (dive.credit?.state === "making") begin(dive.id, true);
    },
    async settled(id: string): Promise<void> {
      await busy.get(id);
    },
  };
}
