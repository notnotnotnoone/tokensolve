// The shapes every part shares.
import { z } from "zod";
import { shareSchema } from "./shares.ts";
export { shareSchema };
import type { HuntRole } from "./hunt.ts";
import { EFFORTS } from "../model-kit/core/models.ts";

export const ROLES = ["translator", "lead", "oracle", "referee"] as const;
export type Role = (typeof ROLES)[number];
/** Everyone who needs a model picked for them. */
export type AnyRole = Role | HuntRole | "writer";

export const pickSchema = z.object({
  // A built-in provider, or a T3 provider instance id such as TokenShare's squad entry.
  provider: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[\w.:-]+$/, "That provider id doesn't look right")
    .default("claudeAgent"),
  model: z.string().regex(/^[\w./-]{1,120}$/, "That model name doesn't look right"),
  effort: z.enum(EFFORTS),
  why: z.string().max(200).optional(),
});

/** What the Lead writes at the end of every shift. */
export const reportSchema = z.object({
  now: z.string(),
  /** A big number to show before there is a plan. */
  count: z.object({ value: z.string(), what: z.string() }).nullish(),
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

const creditStateSchema = z.object({
  state: z.enum(["making", "ready", "failed"]),
  run: z.object({ threadId: z.string(), runId: z.string() }).nullable(),
  shift: z.number(),
  why: z.string(),
  title: z.string(),
  explain: z.string(),
  already: z.string().nullable(),
  where: z.string(),
  url: z.string(),
  message: z.string(),
  /** Where it is on your GitHub. */
  published: z.string().nullable(),
});
export type Credit = z.infer<typeof creditStateSchema>;

export const kindSchema = z.enum(["full", "partial", "disproof"]);

export const diveSchema = z.object({
  id: z.string(),
  name: z.string(),
  ask: z.string(),
  kind: kindSchema,
  createdAt: z.number(),
  endedAt: z.number().nullable(),
  /** Tokens. */
  budget: z.number(),
  spent: z.number(),
  /** The same work in dollars per plan, at API list price. */
  cost: z.object({ usd: z.record(z.string(), z.number()), unpriced: z.array(z.string()) }).nullable().default(null),
  /** Set when the budget is shares of plans. Then `budget` is only a guess in tokens, and the shares decide. */
  shares: z.array(shareSchema).nullable().default(null),
  phase: phaseSchema,
  /** The one thing to do next. On disk, so closing the app loses nothing. */
  todo: actionSchema.nullable(),
  /** Where to pick up after Fund or Try again. */
  later: z.object({ phase: phaseSchema, todo: actionSchema }).nullable(),
  /** The shift that was sent, or was about to be. */
  run: z.object({ role: z.enum(ROLES), shift: z.number(), tag: z.string(), threadId: z.string().nullable(), runId: z.string().nullable(), pick: pickSchema.nullable().default(null) }).nullable(),
  shift: z.number(),
  leadThread: z.string().nullable(),
  /** What that thread runs on. */
  leadPick: pickSchema.nullable().default(null),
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
  /** The hunt it came from, and which card or paper there. */
  huntId: z.string().nullable().default(null),
  from: z.string().nullable().default(null),
  /** Launched by a sweep, not by you. */
  auto: z.boolean().default(false),
  /** The ProjectOS box this dive reports to, when its agents report with `hos`. */
  projectosBox: z.string().max(200).nullable().default(null),
  /** The TokenShare entry this dive borrows quota from (a T3 provider instance id), or null. */
  borrow: z.string().max(120).nullable().default(null),
  /** The flexrouter bucket the workers (every role but the judges) run on, or null for the usual picks. */
  workers: z.string().max(60).nullable().default(null),
  source: z.string().default(""),
  /** The scouts' guesses when it launched, kept to compare with what happened. */
  guesses: z.array(z.object({ wall: z.number(), p50: z.number(), p90: z.number() })).default([]),
  credit: creditStateSchema.nullable().default(null),
});
export type Dive = z.infer<typeof diveSchema>;

export const launchSchema = z.object({
  name: z.string().trim().min(1).max(60).regex(/^[^"%\r\n]*$/, "The name can't use quotes or percent signs"),
  ask: z.string().trim().min(1).max(20_000),
  kind: kindSchema,
  budget: z.number().min(100_000).max(200_000_000),
  shares: z.array(shareSchema).min(1).max(3).optional(),
});
export type Launch = z.infer<typeof launchSchema>;

export type DiveOrigin = Pick<Dive, "huntId" | "from" | "auto" | "source" | "guesses">;
const YOURS: DiveOrigin = { huntId: null, from: null, auto: false, source: "", guesses: [] };

export function newDive(id: string, input: Launch, createdAt: number, origin = YOURS): Dive {
  return {
    ...input,
    ...origin,
    projectosBox: null,
    borrow: null,
    workers: null,
    credit: null,
    id,
    createdAt,
    endedAt: null,
    spent: 0,
    cost: null,
    shares: input.shares ?? null,
    phase: "translating",
    todo: { type: "send", role: "translator" },
    later: null,
    run: null,
    shift: 0,
    leadThread: null,
    leadPick: null,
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
