// The shapes every part shares.
import { z } from "zod";

export const ROLES = ["translator", "lead", "oracle", "referee"] as const;
export type Role = (typeof ROLES)[number];

/** What the Lead writes at the end of every shift. */
export const reportSchema = z.object({
  now: z.string(),
  ideas: z.array(z.object({ text: z.string(), dead: z.string().nullable() })),
  /** Lean names. The app decides which ones count. */
  pieces: z.array(z.string()),
  question: z.string().nullable(),
  state: z.enum(["working", "stuck", "done", "hard_wall", "beaten", "misread"]),
  why: z.string(),
  reopen: z.string().nullable(),
});
export type Report = z.infer<typeof reportSchema>;

export const endSchema = z.enum(["solved", "out_of_time", "hard_wall", "beaten", "misread"]);
export type End = z.infer<typeof endSchema>;

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("send"), role: z.enum(ROLES) }),
  /** Keep watching a run that is already going. */
  z.object({ type: z.literal("watch"), role: z.enum(ROLES) }),
  z.object({ type: z.literal("check_statement") }),
  z.object({ type: z.literal("check_proof") }),
]);
export type Action = z.infer<typeof actionSchema>;

export const phaseSchema = z.enum(["translating", "checking_statement", "working", "asking_oracle", "refereeing", "parked", "needs_you", "ended"]);
export type Phase = z.infer<typeof phaseSchema>;

export const diveSchema = z.object({
  id: z.string(),
  name: z.string(),
  ask: z.string(),
  kind: z.enum(["full", "partial"]),
  createdAt: z.number(),
  endedAt: z.number().nullable(),
  /** Tokens. */
  budget: z.number(),
  spent: z.number(),
  phase: phaseSchema,
  /** The one thing to do next. On disk, so closing the app loses nothing. */
  todo: actionSchema.nullable(),
  /** Where to pick up after Fund or Try again. */
  later: z.object({ phase: phaseSchema, todo: actionSchema }).nullable(),
  /** The shift that was sent, or was about to be. */
  run: z.object({ role: z.enum(ROLES), shift: z.number(), tag: z.string(), threadId: z.string().nullable(), runId: z.string().nullable() }).nullable(),
  shift: z.number(),
  leadThread: z.string().nullable(),
  /** T3 link to the thread worth looking at. */
  link: z.string().nullable(),
  /** The locked problem. Proofs are only ever checked against this copy. */
  statement: z.string().nullable(),
  means: z.string(),
  reports: z.array(reportSchema),
  pieces: z.array(z.object({ name: z.string(), accepted: z.boolean() })),
  lifelineUsed: z.boolean(),
  /** Told to the next agent: why the last attempt was sent back. */
  feedback: z.string().nullable(),
  /** Failures in a row at the current step. */
  retries: z.number(),
  refusals: z.number(),
  stopping: z.boolean(),
  /** Why it's waiting on something outside, such as T3 being closed. */
  waitingOn: z.string().nullable(),
  end: endSchema.nullable(),
  summary: z.string(),
  why: z.string(),
  reopen: z.string().nullable(),
});
export type Dive = z.infer<typeof diveSchema>;

export const launchSchema = z.object({
  name: z.string().trim().min(1).max(60).regex(/^[^"%\r\n]*$/, "The name can't use quotes or percent signs"),
  ask: z.string().trim().min(1).max(20_000),
  kind: z.enum(["full", "partial"]),
  budget: z.number().min(100_000).max(200_000_000),
});
export type Launch = z.infer<typeof launchSchema>;

export function newDive(id: string, input: Launch, createdAt: number): Dive {
  return {
    ...input,
    id,
    createdAt,
    endedAt: null,
    spent: 0,
    phase: "translating",
    todo: { type: "send", role: "translator" },
    later: null,
    run: null,
    shift: 0,
    leadThread: null,
    link: null,
    statement: null,
    means: "",
    reports: [],
    pieces: [],
    lifelineUsed: false,
    feedback: null,
    retries: 0,
    refusals: 0,
    stopping: false,
    waitingOn: null,
    end: null,
    summary: "",
    why: "",
    reopen: null,
  };
}
