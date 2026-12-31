import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createLynxpace, diveEtas, findLynxpace, parseLynxState } from "./lynxpace.ts";

const snapshot = {
  mode: "live",
  generatedAtIso: "2026-12-31T19:00:00.000Z",
  allDoneByIso: "2026-12-31T19:14:00.000Z",
  sessions: [
    { sessionId: "s1", repoName: "m1abc", chatName: "Odd sums: lead", currentTask: "Coding", tool: "claude-code", model: "opus", status: "running", etaSeconds: 840, etaRange: [660, 1140], estCostUsd: 0.42, deltaSeconds: 24 },
    { sessionId: "s2", repoName: "m1abc", chatName: "dup", status: "waiting", etaSeconds: 900, etaRange: [900, 1200] },
    { sessionId: "s3", repoName: "other", status: "running", etaSeconds: 10 },
  ],
};

test("parses a LynxPace snapshot and keeps what the app shows", () => {
  const state = parseLynxState(snapshot)!;
  expect(state.allDoneByIso).toBe("2026-12-31T19:14:00.000Z");
  expect(state.sessions[0]).toMatchObject({ repoName: "m1abc", etaSeconds: 840, etaLow: 660, etaHigh: 1140, estCostUsd: 0.42, status: "running" });
  expect(parseLynxState({})).toBeNull();
  expect(parseLynxState(null)).toBeNull();
});

test("pairs sessions with dives by folder name, running before waiting", () => {
  const etas = diveEtas(parseLynxState(snapshot), ["m1abc", "m2"]);
  expect(Object.keys(etas)).toEqual(["m1abc"]);
  expect(etas.m1abc).toMatchObject({ etaSeconds: 840, etaLow: 660, etaHigh: 1140, status: "running" });
  expect(diveEtas(null, ["m1abc"])).toEqual({});
});

test("reads /api/state and returns null when LynxPace is not answering", async () => {
  const ok = createLynxpace({ port: 4999, fetch: (async () => new Response(JSON.stringify(snapshot), { status: 200 })) as typeof fetch });
  expect(ok.url).toBe("http://127.0.0.1:4999/api/state");
  expect((await ok.state())?.sessions).toHaveLength(3);
  const down = createLynxpace({
    port: 4999,
    fetch: (async () => {
      throw new Error("connect ECONNREFUSED");
    }) as typeof fetch,
  });
  expect(await down.state()).toBeNull();
  const notJson = createLynxpace({ port: 4999, fetch: (async () => new Response("hi", { status: 200 })) as typeof fetch });
  expect(await notJson.state()).toBeNull();
});

test("finds lynxpace on PATH", () => {
  const bin = mkdtempSync(join(tmpdir(), "lynx-"));
  const file = join(bin, process.platform === "win32" ? "lynxpace.cmd" : "lynxpace");
  writeFileSync(file, "@echo off\n");
  if (process.platform !== "win32") chmodSync(file, 0o755);
  expect(findLynxpace({ PATH: bin })).toBe(file);
  expect(findLynxpace({ PATH: mkdtempSync(join(tmpdir(), "lynx-empty-")) })).toBeNull();
});
