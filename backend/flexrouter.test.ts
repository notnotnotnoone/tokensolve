import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { fetchBuckets, hasFlexrouterProvider, isWorkerRole, NO_FLEXROUTER, readFlexrouter, workerPick } from "./flexrouter.ts";
import { optionFor } from "./models.ts";

function t3Home(instances: unknown): string {
  const home = mkdtempSync(join(tmpdir(), "t3-"));
  mkdirSync(join(home, "userdata"), { recursive: true });
  writeFileSync(join(home, "userdata", "settings.json"), JSON.stringify({ providerInstances: instances }));
  return home;
}

const entry = {
  driver: "acpRegistry",
  displayName: "flexrouter",
  enabled: true,
  config: { source: "local", commandPath: "C:/py/python.exe", commandArgs: ["-m", "flexrouter", "acp"] },
};

let server: ReturnType<typeof createServer>;
let url = "";
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "fast" }, { id: "smart" }, { id: "auto" }, { id: "groq/llama-3" }, { id: "all" }, { id: "fast" }, { id: "long" }] }));
    } else {
      res.writeHead(500).end("no");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  url = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

test("the flexrouter provider is only seen when T3 Code has its ACP agent registered", () => {
  expect(hasFlexrouterProvider(t3Home({ flexrouter: entry }))).toBe(true);
  expect(hasFlexrouterProvider(t3Home({ flexrouter: { ...entry, enabled: false } }))).toBe(false);
  expect(hasFlexrouterProvider(t3Home({ flexrouter: { ...entry, config: { ...entry.config, commandArgs: ["-m", "other", "acp"] } } }))).toBe(false);
  expect(hasFlexrouterProvider(t3Home({ opencode: { driver: "opencode" } }))).toBe(false);
  expect(hasFlexrouterProvider(mkdtempSync(join(tmpdir(), "t3-none-")))).toBe(false);
});

test("buckets are the advertised names, without pins, the everything bucket or duplicates", async () => {
  expect(await fetchBuckets(url)).toEqual(["fast", "smart", "auto", "long"]);
});

test("flexrouter is offered only when both T3 Code and the running service agree", async () => {
  const home = t3Home({ flexrouter: entry });
  expect(await readFlexrouter(home, url)).toEqual({ available: true, buckets: ["fast", "smart", "auto", "long"] });
  expect(await readFlexrouter(home, "http://127.0.0.1:9")).toEqual(NO_FLEXROUTER);
  expect(await readFlexrouter(t3Home({}), url)).toEqual(NO_FLEXROUTER);
});

test("workers are every role except the judges, and a worker pick is the flexrouter bucket with no effort option", () => {
  for (const role of ["lead", "oracle", "referee", "rechecker"] as const) expect(isWorkerRole(role)).toBe(false);
  for (const role of ["translator", "writer", "scout", "guesser", "field", "reader"] as const) expect(isWorkerRole(role)).toBe(true);
  const pick = workerPick("fast", "reader");
  expect(pick).toMatchObject({ provider: "flexrouter", model: "fast" });
  expect(pick.why).toContain("flexrouter/fast");
  // T3 would reject `--option effort=...` for a provider that has no such option.
  expect(optionFor(pick)).toBeNull();
  expect(optionFor({ provider: "claudeAgent", model: "claude-opus-5-6", effort: "high" })).toEqual({ id: "effort", value: "high" });
  expect(optionFor({ provider: "opencode", model: "some-new-model", effort: "high" })).toEqual({ id: "effort", value: "high" });
});
