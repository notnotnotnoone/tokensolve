// Throwaway: runs T3 Code's own `t3` command.
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const T3 = join(homedir(), ".t3", "bin", "t3.cmd");
const SCHEMA = fileURLToPath(new URL("./report.schema.json", import.meta.url));
const FIELDS = ["now", "ideas", "pieces", "state", "echo"];

export class T3Error extends Error {
  /** @param {"not-running" | "waiting" | "failed" | "bad-report"} kind */
  constructor(kind, detail) {
    super(`${kind}: ${detail}`);
    this.kind = kind;
  }
}

/** Arguments here are ids, paths and titles. Prompts go through stdin, so Windows never parses them. */
export function run(args, { input = "", timeout = 10 * 60_000 } = {}) {
  const line = [T3, ...args].map((a) => `"${a}"`).join(" ");
  return new Promise((resolve, reject) => {
    const child = spawn("cmd.exe", ["/d", "/s", "/c", `"${line}"`], { windowsVerbatimArguments: true, windowsHide: true });
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

function check({ code, out, err }) {
  if (code === 0) return out;
  const text = (err + out).trim().slice(0, 600);
  if (code === 2) throw new T3Error("waiting", text);
  throw new T3Error(/not running|no running|ECONNREFUSED|could not connect|unreachable/i.test(text) ? "not-running" : "failed", text);
}

function parse(out) {
  try {
    return JSON.parse(out);
  } catch {
    throw new T3Error("bad-report", out.slice(0, 600));
  }
}

function readShift(out) {
  const raw = parse(out);
  const report = raw.output;
  if (!report || FIELDS.some((f) => !(f in report))) throw new T3Error("bad-report", out.slice(0, 600));
  return { threadId: raw.threadId ?? raw.thread?.threadId, report, raw };
}

const SHIFT = ["--wait", "--json", "--output-schema", SCHEMA];

export const addProject = async (dir, title) => void check(await run(["project", "add", dir, "--title", title]));
export const removeProject = async (dir) => void check(await run(["project", "remove", dir, "--force"]));
export const listThreads = async (dir, extra = []) => parse(check(await run(["thread", "list", "--json", "--project", dir, ...extra], { timeout: 15_000 })));
export const showThread = async (id) => parse(check(await run(["thread", "show", id, "--json"], { timeout: 30_000 })));
export const startShift = async (dir, prompt, { title, model = [] }) =>
  readShift(check(await run(["thread", "start", dir, "-", "--title", title, ...model, ...SHIFT], { input: prompt })));
export const sendShift = async (id, prompt) => readShift(check(await run(["thread", "send", id, "-", ...SHIFT], { input: prompt })));

/** Returns as soon as the shift is accepted, so its thread id can be saved before the work is done. */
export async function beginShift({ dir, threadId, prompt, title, model = [] }) {
  const args = threadId ? ["thread", "send", threadId, "-"] : ["thread", "start", dir, "-", "--title", title, ...model];
  const raw = parse(check(await run([...args, "--json"], { input: prompt })));
  return { threadId: threadId ?? raw.threadId ?? raw.thread?.threadId, raw };
}
