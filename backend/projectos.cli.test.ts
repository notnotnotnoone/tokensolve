// Runs the real ProjectOS `hos` CLI against a stand-in ProjectOS server, so the
// words TokenSolve sends (add, update --pct, done) are checked end to end.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test } from "vitest";
import { createProjectos } from "./projectos.ts";

const HOS = join(import.meta.dirname, "../../hackathonOS/tools/hos.js");

test("the real hos CLI adds, updates and finishes a box", async () => {
  // ProjectOS may not be checked out beside this repo.
  if (!existsSync(HOS)) return;
  const boxes: { id: string; title: string; parent: string | null; update?: unknown; done?: boolean }[] = [];
  const ops: { op: string; title?: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const send = (code: number, json: unknown) => {
        res.writeHead(code, { "content-type": "application/json" });
        res.end(JSON.stringify(json));
      };
      const map = () => ({ boxes, mode: "project" });
      if (req.method === "GET" && req.url === "/api/map") return send(200, map());
      if (req.method === "POST" && req.url === "/api/op") {
        const op = JSON.parse(body || "{}") as { op: string; id?: string; title?: string; parent?: string | null; lines?: unknown; pct?: number };
        ops.push(op);
        if (op.op === "add") boxes.push({ id: `b${boxes.length + 1}`, title: op.title ?? "", parent: op.parent ?? null });
        const box = boxes.find((b) => b.id === op.id);
        if (op.op === "update" && box) box.update = { lines: op.lines, pct: op.pct };
        if (op.op === "done" && box) box.done = true;
        return send(200, map());
      }
      send(404, { error: "not found" });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  try {
    const home = mkdtempSync(join(tmpdir(), "projectos-cli-"));
    writeFileSync(join(home, ".hos.json"), JSON.stringify({ url: `http://127.0.0.1:${port}`, key: "k" }));
    const bin = join(home, "bin");
    mkdirSync(bin);
    const hos = join(bin, process.platform === "win32" ? "hos.cmd" : "hos");
    writeFileSync(hos, process.platform === "win32" ? `@echo off\r\nnode "${HOS}" %*\r\n` : `#!/bin/sh\nexec node "${HOS}" "$@"\n`);
    if (process.platform !== "win32") chmodSync(hos, 0o755);
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, HOS_URL: "", HOS_KEY: "" };
    const basePath = env.PATH || env.Path || "";
    env.PATH = `${bin}${delimiter}${basePath}`;
    env.Path = env.PATH;

    const projectos = createProjectos({ env, home, platform: process.platform });
    expect(await projectos.available()).toBe(true);
    const box = await projectos.addBox("Grid Coloring");
    expect(box).toBe("grid-coloring");
    await projectos.update(box, ["half done", "next: lemma 2"], 40);
    await projectos.done(box);

    expect(ops.filter((o) => o.op === "add").map((o) => o.title)).toEqual(["Grid Coloring"]);
    expect(boxes).toEqual([{ id: "b1", title: "Grid Coloring", parent: null, update: { lines: ["half done", "next: lemma 2"], pct: 40 }, done: true }]);
  } finally {
    // fetch keeps its connection alive, so end those before waiting for close.
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
