import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createProjectos, findHos, hosConfig } from "./projectos.ts";

function setupHome() {
  const home = mkdtempSync(join(tmpdir(), "projectos-"));
  writeFileSync(join(home, ".hos.json"), JSON.stringify({ url: "http://127.0.0.1:4000/", key: "k" }));
  const bin = join(home, "bin");
  mkdirSync(bin);
  const hos = join(bin, process.platform === "win32" ? "hos.cmd" : "hos");
  writeFileSync(hos, "@echo off\n");
  if (process.platform !== "win32") chmodSync(hos, 0o755);
  return { home, bin, hos, env: { PATH: bin } as NodeJS.ProcessEnv };
}

test("reads where ProjectOS lives from ~/.hos.json, and HOS_URL wins", () => {
  const { home } = setupHome();
  expect(hosConfig({}, home)).toEqual({ url: "http://127.0.0.1:4000", key: "k" });
  expect(hosConfig({ HOS_URL: "http://127.0.0.1:4001", HOS_KEY: "other" }, home)).toEqual({ url: "http://127.0.0.1:4001", key: "other" });
  expect(hosConfig({}, mkdtempSync(join(tmpdir(), "projectos-empty-")))).toBeNull();
});

test("finds hos on PATH", () => {
  const { hos, env } = setupHome();
  expect(findHos(env)).toBe(hos);
  expect(findHos({ PATH: mkdtempSync(join(tmpdir(), "projectos-nobin-")) })).toBeNull();
});

test("addBox runs `hos add` with safe words and returns the path it printed", async () => {
  const { home, env } = setupHome();
  const calls: string[][] = [];
  const p = createProjectos({
    home,
    env: { ...env },
    platform: process.platform,
    probe: async () => true,
    run: async (args) => {
      calls.push(args);
      return args[0] === "add" ? { code: 0, out: "Added grid-coloring.\n", err: "" } : { code: 0, out: "", err: "" };
    },
  });
  expect(await p.available()).toBe(true);
  expect(await p.addBox('Grid "coloring" 50%')).toBe("grid-coloring");
  expect(calls).toEqual([["add", "Grid coloring 50"]]);
});

test("update and done pass the box, lines and percent to hos", async () => {
  const { home, env } = setupHome();
  const calls: string[][] = [];
  const p = createProjectos({
    home,
    env: { ...env },
    platform: process.platform,
    probe: async () => true,
    run: async (args) => {
      calls.push(args);
      return { code: 0, out: "", err: "" };
    },
  });
  await p.update("graph/grid-coloring", ["half done", "next: lemma 2"], 40);
  await p.update("graph/grid-coloring", ["only one line"], 100);
  await p.done("graph/grid-coloring");
  expect(calls).toEqual([
    ["update", "graph/grid-coloring", "--pct", "40", "half done", "next: lemma 2"],
    ["update", "graph/grid-coloring", "--pct", "100", "only one line"],
    ["done", "graph/grid-coloring"],
  ]);
});

test("a box that already exists comes back as a plain sentence", async () => {
  const { home, env } = setupHome();
  const p = createProjectos({
    home,
    env: { ...env },
    platform: process.platform,
    probe: async () => true,
    run: async () => ({ code: 1, out: "", err: "grid-coloring is already on the map. Claim it with hos claim." }),
  });
  await expect(p.addBox("grid-coloring")).rejects.toThrow('ProjectOS already has a box named "grid-coloring".');
});

test("without hos on PATH, the script recorded by hos init is used", async () => {
  const home = mkdtempSync(join(tmpdir(), "projectos-exe-"));
  const script = join(home, "hos.js");
  writeFileSync(script, "// stand-in\n");
  writeFileSync(join(home, ".hos.json"), JSON.stringify({ url: "http://127.0.0.1:4000", key: "k", exe: script }));
  const calls: string[][] = [];
  const p = createProjectos({
    home,
    env: { PATH: mkdtempSync(join(tmpdir(), "projectos-nopath-")) },
    platform: process.platform,
    probe: async () => true,
    run: async (args) => {
      calls.push(args);
      return { code: 0, out: "Added grid.\n", err: "" };
    },
  });
  expect(await p.available()).toBe(true);
  expect(p.command()).toBe(`node "${script.replaceAll("\\", "/")}"`);
  expect(await p.addBox("Grid")).toBe("grid");
  expect(calls).toEqual([["add", "Grid"]]);
});

test("without ~/.hos.json or an answer from the server, ProjectOS is not available", async () => {
  const empty = mkdtempSync(join(tmpdir(), "projectos-empty-"));
  expect(await createProjectos({ home: empty, env: {}, platform: process.platform, probe: async () => true }).available()).toBe(false);
  const { home, env } = setupHome();
  const down = createProjectos({ home, env: { ...env }, platform: process.platform, probe: async () => false });
  expect(await down.available()).toBe(false);
});
