import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, test } from "vitest";
import { openLibrary } from "./library.ts";
import { newDive } from "./types.ts";

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "library-"))));
const dive = (id: string, over = {}) => ({ ...newDive(id, { name: id, ask: "x", kind: "full" as const, budget: 1e6 }, 1), ...over });

test("a saved dive comes back the same", () => {
  openLibrary(dir).save(dive("a"));
  expect(openLibrary(dir).dives()).toEqual([dive("a")]);
});
test("a damaged file is kept aside, never overwritten", () => {
  writeFileSync(join(dir, "library.json"), "{oops");
  expect(openLibrary(dir).dives()).toEqual([]);
  expect(readdirSync(dir).some((n) => n.startsWith("library.damaged-"))).toBe(true);
});
test("history holds only ended dives, newest first", () => {
  const lib = openLibrary(dir);
  lib.save(dive("a", { end: "solved", endedAt: 1 }));
  lib.save(dive("b", { end: "misread", endedAt: 2 }));
  lib.save(dive("c"));
  expect(lib.history().map((d) => d.id)).toEqual(["b", "a"]);
});
