// Sends one shift to T3 and waits for it. Dives and hunts both work through this.
import type { Pick } from "./models.ts";
import { T3Error, type Started, type T3 } from "./t3.ts";

const LOOK_MS = 5_000;
const RETRY_MS = 60_000;
const LIMIT_MS = 10 * 60_000;
const LIMIT_TEXT = "Your plan's limit is used up. It carries on when that resets.";

/** Whoever the shift is for, so waiting on something outside can be shown. */
export interface Owner {
  waitingOn(): string | null;
  wait(text: string | null): void;
}
export interface Outgoing {
  tag: string;
  prompt: string;
  title: string;
  pick: Pick;
  /** Carry on in this thread instead of a new one. */
  threadId: string | null;
  /** The app closed around the time this was sent, so it may already be out there. */
  maybeSent: boolean;
}

export type Shifts = ReturnType<typeof createShifts>;

export function createShifts(t3: T3, dir: string, sleep: (ms: number) => Promise<void>) {
  /** Keeps trying while T3 is closed or the plan's limit is hit. None of that waiting costs budget. */
  async function patiently<T>(owner: Owner, ask: (retrying: boolean) => Promise<T>): Promise<T> {
    for (let retrying = false; ; retrying = true) {
      try {
        const answer = await ask(retrying);
        if (owner.waitingOn()) owner.wait(null);
        return answer;
      } catch (error) {
        if (!(error instanceof T3Error) || error.kind === "failed") throw error;
        const text = error.kind === "limit" ? LIMIT_TEXT : "T3 Code isn't open. It carries on once it is.";
        if (owner.waitingOn() !== text) owner.wait(text);
        await sleep(RETRY_MS);
      }
    }
  }

  return {
    /** A pause before looking again. */
    rest: () => sleep(LOOK_MS),

    /** Switches the model on a thread we're carrying on in, waiting out T3 being closed. */
    configure: (owner: Owner, threadId: string, pick: Pick): Promise<void> => patiently(owner, () => t3.configure(threadId, pick)),

    send: (owner: Owner, { tag, maybeSent, ...shift }: Outgoing): Promise<Started> =>
      patiently(owner, async (retrying) => {
        const look = retrying || maybeSent;
        if (!look) await t3.ensureProject(dir, "Math Harness");
        const sent = look ? await t3.findByTag(dir, tag) : null;
        if (sent) return sent;
        try {
          return await t3.begin({ dir, ...shift });
        } catch (error) {
          // No answer doesn't mean it wasn't sent, and sending twice would cost twice.
          const landed = await t3.findByTag(dir, tag).catch(() => null);
          if (landed) return landed;
          throw error;
        }
      }),

    /** Waits until the shift ends, or until the agent asks you something. */
    async finish(owner: Owner, started: Started, tag: string, pick: Pick, onLink: (link: string) => void): Promise<{ seen: "waiting" | "failed" | "done"; why: string }> {
      for (;;) {
        const { seen, link, why } = await patiently(owner, () => t3.look(started));
        if (link) onLink(link);
        if (seen === "limit") {
          owner.wait(LIMIT_TEXT);
          await sleep(LIMIT_MS);
          // The run that was cut off never starts again by itself. You may have restarted it in T3, though.
          if ((await patiently(owner, () => t3.look(started))).seen === "limit") {
            const { threadId } = started;
            const prompt = `${tag}\nYou were cut off by a usage limit. Carry on with this shift where you left off, and finish it the way you were asked to.`;
            await patiently(owner, () => t3.begin({ dir, threadId, prompt, title: "", pick }));
          }
          continue;
        }
        if (seen !== "running") return { seen, why };
        await sleep(LOOK_MS);
      }
    },
  };
}
