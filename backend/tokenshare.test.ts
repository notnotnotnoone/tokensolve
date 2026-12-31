import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { borrowPickFor, readBorrowEntries } from "./tokenshare.ts";

const squadId = `squad-tool-${"a".repeat(24)}`;
const friendId = `ts-from-${"b".repeat(24)}`;

function t3Home(instances: unknown): string {
  const home = mkdtempSync(join(tmpdir(), "t3-"));
  mkdirSync(join(home, "userdata"), { recursive: true });
  writeFileSync(join(home, "userdata", "settings.json"), JSON.stringify({ providerInstances: instances }));
  return home;
}

test("reads the TokenShare entries T3 Code has, and nothing else", () => {
  const home = t3Home({
    claudeAgent: { driver: "claudeAgent", enabled: true },
    opencode: { driver: "opencode" },
    [squadId]: { driver: "acpRegistry", enabled: true, displayName: "Squad's Claude Code", config: {} },
    [friendId]: { driver: "acpRegistry", displayName: "Sam's OpenCode" },
    "squad-tool-short": { enabled: true, displayName: "Not an entry" },
    [`ts-from-${"c".repeat(24)}`]: { enabled: false, displayName: "Old share" },
  });
  expect(readBorrowEntries(home)).toEqual([
    { id: friendId, name: "Sam's OpenCode", tool: "opencode" },
    { id: squadId, name: "Squad's Claude Code", tool: "claude" },
  ]);
  expect(readBorrowEntries(mkdtempSync(join(tmpdir(), "t3-none-")))).toEqual([]);
});

test("a borrowed role picks the entry as its provider, strong for judges and cheaper for the rest", () => {
  const entries = [
    { id: squadId, name: "Squad's Claude Code", tool: "claude" as const },
    { id: friendId, name: "Sam's OpenCode", tool: "opencode" as const },
  ];
  expect(borrowPickFor(squadId, "lead", entries)).toMatchObject({ provider: squadId, model: "claude-opus-5-6", effort: "high", why: "on Squad's Claude Code" });
  expect(borrowPickFor(squadId, "field", entries)).toMatchObject({ provider: squadId, model: "claude-sonnet-5-6" });
  expect(borrowPickFor(friendId, "referee", entries)).toMatchObject({ provider: friendId, model: "opencode-go/deepseek-v4-pro" });
  expect(borrowPickFor(friendId, "writer", entries)).toMatchObject({ provider: friendId, model: "opencode-go/deepseek-v4.1-flash" });
  expect(borrowPickFor(`squad-tool-${"f".repeat(24)}`, "lead", entries)).toBeNull();
});
