// Saves every dive. There is one file, and it's only ever replaced whole.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { diveSchema, type Dive } from "./types.ts";

export interface Library {
  dives(): Dive[];
  get(id: string): Dive | undefined;
  save(dive: Dive): void;
  /** Ended dives, newest first. */
  history(): Dive[];
}

export function openLibrary(dir: string): Library {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "library.json");
  const dives = new Map<string, Dive>();
  if (existsSync(file)) {
    try {
      for (const dive of z.array(diveSchema).parse(JSON.parse(readFileSync(file, "utf8")))) dives.set(dive.id, dive);
    } catch {
      renameSync(file, join(dir, `library.damaged-${Date.now()}.json`));
    }
  }
  return {
    dives: () => [...dives.values()].sort((a, b) => b.createdAt - a.createdAt),
    get: (id) => dives.get(id),
    save(dive) {
      dives.set(dive.id, dive);
      writeFileSync(`${file}.new`, JSON.stringify([...dives.values()], null, 1));
      renameSync(`${file}.new`, file);
    },
    history: () => [...dives.values()].filter((d) => d.end).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)),
  };
}
