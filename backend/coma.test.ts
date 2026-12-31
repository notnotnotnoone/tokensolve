import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createComa, findComa } from "./coma.ts";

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
