import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { expect, test } from "vitest";

const kit = import.meta.dirname;

// Another project copies this folder alone, so nothing in it may lean on the app around it.
test("the kit imports only itself, Node, React and zod", () => {
  const files = readdirSync(kit, { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|tsx|mjs)$/.test(f));
  const outside = files.flatMap((file) =>
    [...readFileSync(resolve(kit, file), "utf8").matchAll(/(?:^import |\bfrom |\bimport\()"([^"]+)"/gm)]
      .map(([, from]) => from)
      .filter((from) => (from.startsWith(".") ? !resolve(kit, dirname(file), from).startsWith(kit + sep) : !/^(node:.*|react|react-dom|zod|vitest)$/.test(from)))
      .map((from) => `${file}: ${from}`),
  );
  expect(files.length).toBeGreaterThan(10);
  expect(outside).toEqual([]);
});
