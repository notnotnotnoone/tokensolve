// Throwaway: runs one dive in shifts. Its state is on disk, so the window can close at any time.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countTokens } from "./meter.mjs";
import { addProject, beginShift, showThread, T3Error } from "./t3.mjs";

const SHIFTS = 4;
const MODEL = ["--provider", "claudeAgent", "--model", "claude-haiku-5-5"];

const prompt = (n) => `This is a connection test, shift ${n} of ${SHIFTS}. Don't start helpers.
${n === SHIFTS ? "First run this shell command and wait for it: sleep 30" : ""}
Write one file, shift-${n}.json, in the current folder, holding exactly:
{"now":"Finished piece ${n}","ideas":[],"pieces":{"done":${n},"total":${SHIFTS}},"state":"${n === SHIFTS ? "done" : "working"}","echo":"${n}"}
Then reply with the word ok.`;

export function openDive(dir, onChange) {
  const file = join(dir, "state.json");
  let state = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { status: "Not started", threadId: null, shift: 0, inShift: false, reports: [], tokens: 0 };
  let stopping = false;
  mkdirSync(dir, { recursive: true });

  function save(next) {
    state = { ...state, ...next };
    writeFileSync(file, JSON.stringify(state, null, 2));
    onChange(state);
  }

  async function finishShift() {
    for (;;) {
      const { thread, error } = await showThread(state.threadId);
      if (error) throw new T3Error("failed", JSON.stringify(error));
      if (thread.runCount >= state.shift && !thread.activeRunId) break;
      await new Promise((r) => setTimeout(r, 3000));
    }
    const path = join(dir, `shift-${state.shift}.json`);
    if (!existsSync(path)) throw new T3Error("bad-report", `${path} is missing`);
    save({ inShift: false, reports: [...state.reports, JSON.parse(readFileSync(path, "utf8"))], tokens: (await countTokens(dir)).spent });
  }

  async function work() {
    try {
      if (state.inShift) {
        await finishShift();
        // Reopened: show what came back, and leave the next shift to the user.
        return save({ status: state.reports.length >= SHIFTS ? "Done" : "Paused after reopening" });
      }
      if (!state.threadId) await addProject(dir, "Harness link test B");
      while (state.reports.length < SHIFTS) {
        const shift = state.reports.length + 1;
        const { threadId } = await beginShift({ dir, threadId: state.threadId, prompt: prompt(shift), title: "Link test B", model: MODEL });
        save({ threadId, shift, inShift: true, status: stopping ? "Stopping after this shift" : `Working on shift ${shift}` });
        await finishShift();
        if (stopping) return save({ status: "Stopped" });
      }
      save({ status: "Done" });
    } catch (error) {
      save({ status: `Problem: ${error.message}` });
    }
  }

  return {
    get state() {
      return state;
    },
    launch() {
      stopping = false;
      return work();
    },
    stop() {
      stopping = true;
      if (state.inShift) save({ status: "Stopping after this shift" });
    },
    resume: () => (state.inShift ? work() : undefined),
  };
}
