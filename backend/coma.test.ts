import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createComa, findComa, parseComaCheck } from "./coma.ts";

function withComa(): { env: NodeJS.ProcessEnv; empty: NodeJS.ProcessEnv } {
  const bin = mkdtempSync(join(tmpdir(), "coma-bin-"));
  const file = join(bin, process.platform === "win32" ? "coma.exe" : "coma");
  writeFileSync(file, "stand-in");
  if (process.platform !== "win32") chmodSync(file, 0o755);
  return { env: { PATH: bin }, empty: { PATH: mkdtempSync(join(tmpdir(), "coma-empty-")) } };
}

test("finds coma on PATH", () => {
  const { env, empty } = withComa();
  expect(findComa(env)).not.toBeNull();
  expect(findComa(empty)).toBeNull();
  expect(createComa({ env }).available()).toBe(true);
  expect(createComa({ env: empty }).available()).toBe(false);
});

test("wake turns coma Auto on and leaves coma open, and does nothing without it", () => {
  const { env, empty } = withComa();
  const calls: string[][] = [];
  const coma = createComa({ env, platform: "win32", launch: (file, args) => calls.push([file, ...args]) });
  expect(coma.wake()).toBe(true);
  expect(calls).toEqual([["cmd.exe", "/c", "start", "", "cmd", "/k", "coma", "on", "^&^&", "coma"]]);
  const missing = createComa({ env: empty, platform: "win32", launch: (file, args) => calls.push([file, ...args]) });
  expect(missing.wake()).toBe(false);
  expect(calls).toHaveLength(1);
});

test("status reads coma check's JSON report, and is null when coma is missing or quiet", async () => {
  const { env, empty } = withComa();
  const report = { mode: "normal", battery: 60, frozen: 0, why: "awake; Auto is on, closing the lid on battery enters Coma while an agent runs" };
  const asked: string[][] = [];
  const coma = createComa({
    env,
    platform: process.platform,
    run: async (args) => {
      asked.push(args);
      return { code: 0, out: JSON.stringify(report), err: "" };
    },
  });
  expect(await coma.status()).toEqual({ mode: "normal", battery: 60, frozen: 0, why: report.why });
  expect(asked).toEqual([["check"]]);
  expect(parseComaCheck({ mode: "normal" })).toBeNull();
  expect(await createComa({ env: empty, run: async () => ({ code: 0, out: "{}", err: "" }) }).status()).toBeNull();
  expect(
    await createComa({
      env,
      platform: process.platform,
      run: async () => ({ code: 2, out: "", err: "not installed" }),
    }).status(),
  ).toBeNull();
});
