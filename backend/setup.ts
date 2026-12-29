// Where things live, and which GitHub repo and models to use.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { RunCommand } from "./command.ts";
import { LEVELS, MODES } from "./models.ts";
import { pickSchema, type AnyRole } from "./types.ts";

const t3Bin = join(homedir(), ".t3", "bin", process.platform === "win32" ? "t3.cmd" : "t3");
/** Off Windows, fall back to whatever `t3` is on the PATH. */
export const T3_COMMAND = process.platform === "win32" || existsSync(t3Bin) ? t3Bin : "t3";

/** Older settings files only had the model's name. */
const savedPick = z.preprocess((saved) => (typeof saved === "string" ? { model: saved, effort: "medium" } : saved), pickSchema);
const picksSchema = z.object(Object.fromEntries((Object.keys(LEVELS.balanced) as AnyRole[]).map((role) => [role, savedPick.default(LEVELS.balanced[role])])) as Record<AnyRole, z.ZodDefault<typeof savedPick>>);

export const settingsSchema = z.object({
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/).nullable().default(null),
  /** The name on your results. Empty until you fill it in. */
  name: z.string().trim().max(80).default(""),
  mode: z.enum(MODES).default("auto"),
  /** Your own picks, used when the mode is "own". */
  models: picksSchema.prefault({}),
});
export type Settings = z.infer<typeof settingsSchema>;

/** A settings file with a typo stops the app with a clear message instead of being replaced. */
export function loadSettings(dir: string): Settings {
  const file = join(dir, "settings.json");
  if (!existsSync(file)) {
    const fresh = settingsSchema.parse({});
    writeFileSync(file, JSON.stringify(fresh, null, 2));
    return fresh;
  }
  try {
    return settingsSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch (error) {
    throw new Error(`${file} has a mistake in it: ${error instanceof Error ? error.message : error}`);
  }
}

export function saveSettings(dir: string, settings: Settings): Settings {
  const checked = settingsSchema.parse(settings);
  const file = join(dir, "settings.json");
  writeFileSync(`${file}.new`, JSON.stringify(checked, null, 2));
  renameSync(`${file}.new`, file);
  return checked;
}

/** The private repo that runs Lean, or why it can't be reached. */
export async function findCloud(gh: RunCommand, wanted: string | null): Promise<{ repo: string } | { problem: string }> {
  let repo = wanted;
  if (!repo) {
    const { code, out } = await gh(["api", "user", "--jq", ".login"]);
    if (code !== 0) return { problem: "The cloud checker needs GitHub. Install the GitHub CLI, then run “gh auth login”." };
    repo = `${out.trim()}/math-harness-lean`;
  }
  const { code } = await gh(["api", `repos/${repo}`, "--jq", ".private"]);
  return code === 0 ? { repo } : { problem: `Can't reach the cloud checker at ${repo}. Trying again every 30 seconds.` };
}
