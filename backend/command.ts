// Runs another program and collects what it says.
import { spawn } from "node:child_process";

export interface Result {
  code: number;
  out: string;
  err: string;
}
export type RunCommand = (args: string[], input?: string) => Promise<Result>;

/**
 * `.cmd` files only run through cmd.exe, which reads its arguments its own way. So those may only
 * hold ids, paths and titles; anything longer goes through stdin.
 */
export function command(program: string, timeoutMs = 120_000): RunCommand {
  const batch = program.toLowerCase().endsWith(".cmd");
  return (args, input = "") =>
    new Promise((resolve) => {
      if (batch && args.some((a) => /["%\r\n]/.test(a))) throw new Error("That argument isn't safe for a .cmd file");
      const child = batch
        ? spawn("cmd.exe", ["/d", "/s", "/c", `"${[program, ...args].map((a) => `"${a}"`).join(" ")}"`], { windowsVerbatimArguments: true, windowsHide: true })
        : spawn(program, args, { windowsHide: true });
      let out = "";
      let err = "";
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        // Ending cmd.exe alone would leave the program it started running.
        if (process.platform === "win32" && child.pid) spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
        else child.kill();
      }, timeoutMs);
      child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
      child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
      child.stdin.on("error", () => {});
      child.on("error", (error) => {
        clearTimeout(timer);
        resolve({ code: -1, out, err: error.message });
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code: timedOut ? -1 : (code ?? -1), out, err: timedOut ? `${err}\nIt took too long to answer.` : err });
      });
      child.stdin.end(input);
    });
}
