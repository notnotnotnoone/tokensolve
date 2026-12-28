// Checks proofs with Lean on GitHub's computers. Each check is one branch in a private repo.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { RunCommand } from "./command.ts";

export const verdictSchema = z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), kind: z.enum(["rejected", "unchecked"]), why: z.string() })]);
export type Verdict = z.infer<typeof verdictSchema>;

const answerSchema = z.object({ main: verdictSchema, pieces: z.record(z.string(), verdictSchema) });
export type ProofCheck = z.infer<typeof answerSchema>;

export interface Lean {
  checkStatement(statement: string): Promise<Verdict>;
  checkProof(statement: string, proof: string, pieces: string[]): Promise<ProofCheck>;
}

/** Lean names only, because these become command arguments on the other side. */
export const LEAN_NAME = /^[A-Za-z_][\w']*(\.[A-Za-z_][\w']*)*$/;

const unchecked = (why: string): ProofCheck => ({ main: { ok: false, kind: "unchecked", why }, pieces: {} });

export function createLean(gh: RunCommand, repo: string, { pollMs = 10_000, limitMs = 60 * 60_000 } = {}): Lean {
  async function api(path: string, body?: unknown, method = body ? "POST" : "GET"): Promise<any> {
    const args = ["api", "-X", method, `repos/${repo}/${path}`, ...(body ? ["--input", "-"] : [])];
    const { code, out, err } = await gh(args, body ? JSON.stringify(body) : "");
    if (code !== 0) throw new Error((err || out).trim().slice(0, 500));
    return out.trim() ? JSON.parse(out) : null;
  }

  /** A dropped connection while waiting shouldn't throw away a check that's still running. */
  async function patiently<T>(ask: () => Promise<T>): Promise<T> {
    for (let left = 5; ; left--) {
      try {
        return await ask();
      } catch (error) {
        if (!left) throw error;
        await new Promise((r) => setTimeout(r, pollMs));
      }
    }
  }

  async function check(files: Record<string, string>): Promise<ProofCheck> {
    const branch = `check/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let pushed = false;
    try {
      const main = (await api("git/ref/heads/main")).object.sha;
      const tree = await api("git/trees", { base_tree: main, tree: Object.entries(files).map(([path, content]) => ({ path, mode: "100644", type: "blob", content })) });
      const commit = await api("git/commits", { message: "Check a proof", tree: tree.sha, parents: [main] });
      await api("git/refs", { ref: `refs/heads/${branch}`, sha: commit.sha });
      pushed = true;

      const until = Date.now() + limitMs;
      for (;;) {
        await new Promise((r) => setTimeout(r, pollMs));
        const { workflow_runs: runs } = await patiently(() => api(`actions/runs?head_sha=${commit.sha}`));
        const run = runs[0];
        if (run?.status === "completed") {
          if (run.conclusion !== "success") return unchecked(`The cloud check stopped early (${run.conclusion}). ${run.html_url}`);
          return await patiently(() => download(run.id));
        }
        if (Date.now() > until) return unchecked("The cloud check took too long.");
      }
    } catch (error) {
      return unchecked(`Couldn't reach the cloud checker: ${error instanceof Error ? error.message : error}`);
    } finally {
      if (pushed) await api(`git/refs/heads/${branch}`, undefined, "DELETE").catch(() => {});
    }
  }

  async function download(runId: number): Promise<ProofCheck> {
    const dir = await mkdtemp(join(tmpdir(), "verdict-"));
    try {
      const { code, err } = await gh(["run", "download", String(runId), "-R", repo, "-n", "verdict", "-D", dir]);
      if (code !== 0) throw new Error(err.trim().slice(0, 500));
      return answerSchema.parse(JSON.parse(await readFile(join(dir, "verdict.json"), "utf8")));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  return {
    async checkStatement(statement) {
      return (await check({ "Statement.lean": statement })).main;
    },
    async checkProof(statement, proof, pieces) {
      const named = [...new Set(pieces)].filter((p) => LEAN_NAME.test(p));
      return check({ "Statement.lean": statement, "Proof.lean": proof, "pieces.json": JSON.stringify(named) });
    },
  };
}
