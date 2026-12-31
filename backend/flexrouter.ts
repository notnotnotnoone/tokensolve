// flexrouter as the place low-priority workers run. flexrouter is the local router that pools
// providers' free-tier models behind an OpenAI-compatible API on 127.0.0.1:4891, in buckets
// ("smart", "fast", "long"). T3 Code runs it as an ACP agent (`flexrouter acp`), registered as
// the "flexrouter" provider instance, whose models are the buckets. A dive or hunt that picks a
// bucket sends its workers (every role except the Lead, Oracle, Referee and Rechecker) to that
// provider and bucket; the judges stay on your own plans.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Pick } from "./models.ts";
import type { AnyRole } from "./types.ts";

/** The T3 Code provider instance id that `flexrouter acp --install` writes. */
export const FLEXROUTER_PROVIDER = "flexrouter";
/** Where the local flexrouter service listens unless FLEXROUTER_URL says otherwise. */
export const FLEXROUTER_URL = process.env.FLEXROUTER_URL?.trim() || "http://127.0.0.1:4891";

/** The jobs that must stay on the strongest models. Everyone else is a worker. */
const JUDGES: readonly AnyRole[] = ["lead", "oracle", "referee", "rechecker"];

export interface FlexrouterInfo {
  /** True only when T3 Code has the flexrouter provider and the service answered with buckets. */
  available: boolean;
  /** Bucket names flexrouter advertises, e.g. ["smart", "fast", "long", "auto"]. */
  buckets: string[];
}

export const NO_FLEXROUTER: FlexrouterInfo = { available: false, buckets: [] };

/** Whether T3 Code has flexrouter registered as a local ACP agent it can run. */
export function hasFlexrouterProvider(t3Home = process.env.T3CODE_HOME?.trim() || join(homedir(), ".t3")): boolean {
  let settings: unknown;
  try {
    settings = JSON.parse(readFileSync(join(t3Home, "userdata", "settings.json"), "utf8"));
  } catch {
    return false;
  }
  const instances = settings && typeof settings === "object" ? (settings as { providerInstances?: unknown }).providerInstances : null;
  if (!instances || typeof instances !== "object") return false;
  const entry = (instances as Record<string, unknown>)[FLEXROUTER_PROVIDER];
  if (!entry || typeof entry !== "object") return false;
  const raw = entry as { enabled?: unknown; driver?: unknown; config?: { source?: unknown; commandArgs?: unknown } };
  if (raw.enabled === false || raw.driver !== "acpRegistry") return false;
  const args = Array.isArray(raw.config?.commandArgs) ? raw.config!.commandArgs.map(String) : [];
  return raw.config?.source === "local" && args.some((arg) => /flexrouter/i.test(arg));
}

/** The buckets flexrouter advertises right now: ids without a slash (those are pinned models) and not "all". */
export async function fetchBuckets(url = FLEXROUTER_URL): Promise<string[]> {
  const resp = await fetch(`${url.replace(/\/+$/, "")}/v1/models`, { signal: AbortSignal.timeout(3_000) });
  if (!resp.ok) throw new Error(`flexrouter answered ${resp.status}`);
  const body = (await resp.json()) as { data?: Array<{ id?: unknown }> };
  const names: string[] = [];
  for (const item of body.data ?? []) {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    if (!id || id.includes("/") || id === "all" || names.includes(id)) continue;
    names.push(id);
  }
  return names;
}

/** Reads both ends: T3 Code's provider entry and the running flexrouter service. Empty when either is missing. */
export async function readFlexrouter(t3Home?: string, url = FLEXROUTER_URL): Promise<FlexrouterInfo> {
  if (!hasFlexrouterProvider(t3Home)) return NO_FLEXROUTER;
  try {
    const buckets = await fetchBuckets(url);
    return buckets.length ? { available: true, buckets } : NO_FLEXROUTER;
  } catch {
    return NO_FLEXROUTER;
  }
}

export function isWorkerRole(role: AnyRole): boolean {
  return !JUDGES.includes(role);
}

/** What a worker runs as when its dive or hunt uses flexrouter. The bucket is the T3 model slug. */
export function workerPick(bucket: string, _role: AnyRole): Pick {
  return { provider: FLEXROUTER_PROVIDER, model: bucket, effort: "medium", why: `workers on flexrouter/${bucket}` };
}
