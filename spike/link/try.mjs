// Throwaway: runs each live check from the terminal. `start` and `again` each use one agent turn.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { addProject, listThreads, sendShift, startShift } from "./t3.mjs";

export const MODEL = ["--provider", "claudeAgent", "--model", "claude-haiku-5-5"];
const DIR = fileURLToPath(new URL("../dives/link-a", import.meta.url));
const SAVED = join(DIR, "last.json");
const ECHO = '50% of "a & b" is <c> | ^d';

const steps = {
  async start() {
    mkdirSync(DIR, { recursive: true });
    await addProject(DIR, "Harness link test A");
    const shift = await startShift(
      DIR,
      `This is a connection test. Don't use any tools.\nCopy the next line into "echo" exactly:\n${ECHO}\nSet "now" to "Ready", "ideas" to [], "pieces" to null and "state" to "working".`,
      { title: "Link test A", model: MODEL },
    );
    writeFileSync(SAVED, JSON.stringify(shift, null, 2));
    console.log(JSON.stringify(shift, null, 2));
    console.log("echo matches:", shift.report.echo === ECHO);
  },
  async closed() {
    const began = Date.now();
    try {
      await listThreads(DIR, ["--base-dir", mkdtempSync(join(tmpdir(), "no-t3-"))]);
      console.log("no error");
    } catch (error) {
      console.log(error.kind, "|", error.message, "|", Date.now() - began, "ms");
    }
  },
  async count() {
    const { countTokens } = await import("./meter.mjs");
    console.log(await countTokens(DIR));
  },
  async again() {
    const { countTokens } = await import("./meter.mjs");
    const { threadId } = JSON.parse(readFileSync(SAVED, "utf8"));
    console.log("before", await countTokens(DIR));
    const shift = await sendShift(
      threadId,
      'Start one helper agent. Ask it only: "What is 17 times 23?"\nPut its answer in "echo". Set "now" to "Helper done", "ideas" to [{"text":"Ask a helper","dead":null}],\n"pieces" to {"done":1,"total":2} and "state" to "done".',
    );
    console.log(shift.report, "same thread:", shift.threadId === threadId);
    console.log("after", await countTokens(DIR));
  },
};

await steps[process.argv[2]]();
