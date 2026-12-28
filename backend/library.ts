// Saves every hunt and dive. Each kind has one file, and it's only ever replaced whole.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { huntSchema, type Hunt } from "./hunt.ts";
import { diveSchema, type Dive } from "./types.ts";

export interface Library {
  dives(): Dive[];
  get(id: string): Dive | undefined;
  save(dive: Dive): void;
  /** Ended dives, newest first. */
  history(): Dive[];
  hunts(): Hunt[];
  hunt(id: string): Hunt | undefined;
  saveHunt(hunt: Hunt): void;
}

function shelf<T extends { id: string }>(dir: string, name: string, schema: z.ZodType<T>) {
  const file = join(dir, `${name}.json`);
  const items = new Map<string, T>();
  if (existsSync(file)) {
    try {
      for (const item of z.array(schema).parse(JSON.parse(readFileSync(file, "utf8")))) items.set(item.id, item);
    } catch {
      renameSync(file, join(dir, `${name}.damaged-${Date.now()}.json`));
    }
  }
  return {
    items,
    save(item: T): void {
      items.set(item.id, item);
      writeFileSync(`${file}.new`, JSON.stringify([...items.values()], null, 1));
      renameSync(`${file}.new`, file);
    },
  };
}

export function openLibrary(dir: string): Library {
  mkdirSync(dir, { recursive: true });
  const dives = shelf<Dive>(dir, "library", diveSchema);
  const hunts = shelf<Hunt>(dir, "hunts", huntSchema);
  return {
    dives: () => [...dives.items.values()].sort((a, b) => b.createdAt - a.createdAt),
    get: (id) => dives.items.get(id),
    save: dives.save,
    history: () => [...dives.items.values()].filter((d) => d.end).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)),
    hunts: () => [...hunts.items.values()].sort((a, b) => a.createdAt - b.createdAt),
    hunt: (id) => hunts.items.get(id),
    saveHunt: hunts.save,
  };
}
