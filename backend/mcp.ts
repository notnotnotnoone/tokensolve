// Talks to T3's built-in MCP endpoint for things its command line doesn't offer, such as switching a thread's model.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RunCommand } from "./command.ts";

export class McpError extends Error {
  kind: "not_running" | "failed";
  constructor(kind: McpError["kind"], detail: string) {
    super(detail);
    this.kind = kind;
  }
}

export interface Mcp {
  call(tool: string, args: unknown): Promise<unknown>;
}

export interface McpOptions {
  /** Where T3 keeps `server-runtime.json`. */
  t3Home?: string;
  fetch?: typeof fetch;
}

const t3Home = () => process.env.T3CODE_HOME?.trim() || join(homedir(), ".t3");
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function parseBody(text: string, type: string | null): any {
  if (!text.trim()) return null;
  if (type?.includes("text/event-stream") || !text.trimStart().startsWith("{")) {
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      try {
        return JSON.parse(line.slice(5).trim());
      } catch {
        /* keep looking */
      }
    }
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function createT3Mcp(run: RunCommand, options: McpOptions = {}): Mcp {
  const home = options.t3Home ?? t3Home();
  const doFetch = options.fetch ?? fetch;
  let token: string | null = null;

  async function issue(): Promise<string> {
    if (token) return token;
    const { code, out, err } = await run([
      "auth",
      "session",
      "issue",
      "--scope",
      "orchestration:read",
      "--scope",
      "orchestration:operate",
      "--ttl",
      "12h",
      "--subject",
      "mcp-client",
      "--label",
      "Math Harness",
      "--token-only",
    ]);
    if (code !== 0) {
      const text = (err || out).trim().slice(0, 600);
      throw new McpError(/no running t3|econnrefused|has moved or been removed/i.test(text) ? "not_running" : "failed", text || "T3 Code isn't open.");
    }
    const found = out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => /^[\w-]+\.[\w-]+$/.test(line));
    if (!found) throw new McpError("failed", "T3 Code didn't give back a token.");
    token = found;
    return token;
  }

  function api() {
    let origin: string;
    try {
      const runtime = JSON.parse(readFileSync(join(home, "userdata", "server-runtime.json"), "utf8"));
      if (typeof runtime.origin !== "string" || !runtime.origin) throw new Error("missing origin");
      origin = runtime.origin;
    } catch {
      throw new McpError("not_running", "T3 Code isn't open.");
    }
    return origin;
  }

  async function post(origin: string, auth: string, body: unknown, sid?: string) {
    let res: Response;
    try {
      res = await doFetch(`${origin}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${auth}`,
          ...(sid ? { "mcp-session-id": sid } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      throw new McpError(/econnrefused|fetch failed|ECONNREFUSED|aborted|timed out/i.test(text) ? "not_running" : "failed", "T3 Code isn't open.");
    }
    const text = await res.text().catch(() => "");
    return { status: res.status, sid: res.headers.get("mcp-session-id") ?? undefined, data: parseBody(text, res.headers.get("content-type")) };
  }

  async function one(tool: string, args: unknown, auth: string): Promise<unknown> {
    const origin = api();
    const init = await post(origin, auth, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "Math Harness", version: "1.0.0" } },
    });
    if (init.status === 401) throw new McpError("failed", "unauthorized");
    if (init.status !== 200 || !init.sid) throw new McpError(init.status >= 500 || init.status === 0 ? "not_running" : "failed", "T3 Code didn't answer.");
    const sid = init.sid;
    try {
      await post(origin, auth, { jsonrpc: "2.0", method: "notifications/initialized" }, sid);
      const out = await post(origin, auth, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: tool, arguments: args } }, sid);
      if (out.status === 401) throw new McpError("failed", "unauthorized");
      const result = out.data?.result;
      if (!result) {
        const message = out.data?.error?.message ?? "T3 Code didn't answer.";
        throw new McpError("failed", String(message));
      }
      if (result.isError) {
        const text = result.content?.find((c: any) => c.type === "text")?.text;
        let message = typeof text === "string" ? text : "T3 Code said no.";
        try {
          const parsed = JSON.parse(message);
          message = parsed.message ?? parsed.error?.message ?? message;
        } catch {
          /* already words */
        }
        throw new McpError("failed", String(message));
      }
      if (result.structuredContent !== undefined) return result.structuredContent;
      const text = result.content?.find((c: any) => c.type === "text")?.text;
      if (typeof text !== "string") return null;
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } finally {
      // Best effort: let T3 forget this short-lived MCP session.
      void doFetch(`${origin}/mcp`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${auth}`, "mcp-session-id": sid },
      }).catch(() => {});
    }
  }

  return {
    async call(tool, args) {
      let auth = await issue();
      try {
        return await one(tool, args, auth);
      } catch (error) {
        if (error instanceof McpError && error.message === "unauthorized") {
          token = null;
          await sleep(50);
          auth = await issue();
          return await one(tool, args, auth);
        }
        throw error;
      }
    },
  };
}
