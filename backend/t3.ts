// The only code that talks to T3 Code.
import { z } from "zod";
import type { RunCommand } from "./command.ts";
import type { Pick } from "./models.ts";

export type Seen = "running" | "waiting" | "done" | "failed" | "limit";
export interface Started {
  threadId: string;
  runId: string;
}
export interface Shift {
  dir: string;
  threadId: string | null;
  prompt: string;
  title: string;
  /** Only for a new thread. T3 can't change it afterwards. */
  pick: Pick;
}
export interface T3 {
  ensureProject(dir: string, title: string): Promise<void>;
  begin(shift: Shift): Promise<Started>;
  look(run: Started): Promise<{ seen: Seen; link: string | null; why: string }>;
  /** A shift that was sent just before the app closed. */
  findByTag(dir: string, tag: string): Promise<Started | null>;
}

export class T3Error extends Error {
  kind: "not_running" | "limit" | "failed";
  constructor(kind: T3Error["kind"], detail: string) {
    super(detail);
    this.kind = kind;
  }
}

/** Claude says "You've hit your 5-hour limit", "session limit", "weekly limit" and so on. */
const LIMIT = /usage limit|rate limit|limit reached|hit your (\S+ ){0,3}limit/i;

const startedSchema = z.object({ threadId: z.string(), runId: z.string() });
const threadSchema = z.object({
  threadId: z.string(),
  title: z.string(),
  link: z.string().nullish(),
  status: z.string(),
  latestRunId: z.string().nullish(),
  activeRunId: z.string().nullish(),
  pendingRequestCount: z.number().default(0),
  pendingBackgroundTasks: z.array(z.unknown()).default([]),
});
const shownSchema = z.object({
  thread: threadSchema,
  messages: z.array(z.object({ role: z.string(), runId: z.string().nullish(), text: z.string() })),
  error: z.unknown(),
});

export function createT3(run: RunCommand): T3 {
  async function ask(args: string[], input?: string): Promise<string> {
    const { code, out, err } = await run(args, input);
    if (code === 0) return out;
    const text = (err || out).trim().slice(0, 800);
    if (/no running t3|econnrefused|has moved or been removed/i.test(text)) throw new T3Error("not_running", "T3 Code isn't open.");
    throw new T3Error(LIMIT.test(text) ? "limit" : "failed", text || "T3 Code didn't answer.");
  }
  function read<T>(schema: z.ZodType<T>, out: string): T {
    try {
      return schema.parse(JSON.parse(out));
    } catch {
      throw new T3Error("failed", "T3 Code gave an answer this app doesn't understand.");
    }
  }
  const show = async (threadId: string) => read(shownSchema, await ask(["thread", "show", threadId, "--json", "--messages", "40"]));

  return {
    async ensureProject(dir, title) {
      try {
        await ask(["project", "add", dir, "--title", title]);
      } catch (error) {
        if (!(error instanceof T3Error && /already|exists as/i.test(error.message))) throw error;
      }
    },
    async begin({ dir, threadId, prompt, title, pick }) {
      const args = threadId ? ["thread", "send", threadId, "-"] : ["thread", "start", dir, "-", "--title", title, "--provider", "claudeAgent", "--model", pick.model, "--option", `effort=${pick.effort}`];
      return read(startedSchema, await ask([...args, "--json"], prompt));
    },
    async look({ threadId }) {
      const { thread, error, messages } = await show(threadId);
      const link = thread.link ?? null;
      if (thread.pendingRequestCount > 0) return { seen: "waiting", link, why: "" };
      // A thread with leftovers can start itself again, so it isn't done yet.
      if (thread.activeRunId || thread.pendingBackgroundTasks.length || /running|queued|starting|pending/i.test(thread.status)) return { seen: "running", link, why: "" };
      // The notice can also come as a short reply on a run that looks finished.
      const last = messages.at(-1);
      if (last?.role === "assistant" && last.text.length < 300 && LIMIT.test(last.text)) return { seen: "limit", link, why: last.text };
      if (error || thread.status !== "completed") {
        const why = typeof error === "string" ? error : error ? JSON.stringify(error) : `The thread ended as "${thread.status}".`;
        return { seen: LIMIT.test(why) ? "limit" : "failed", link, why };
      }
      return { seen: "done", link, why: "" };
    },
    async findByTag(dir, tag) {
      const threads = read(z.array(threadSchema.pick({ threadId: true })), await ask(["thread", "list", "--json", "--project", dir]));
      for (const { threadId } of threads.slice(0, 40)) {
        const hit = (await show(threadId)).messages.find((m) => m.role === "user" && m.runId && m.text.includes(tag));
        if (hit?.runId) return { threadId, runId: hit.runId };
      }
      return null;
    },
  };
}
