// The models you have, as T3 Code lists them.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EFFORTS, MODELS, PROVIDERS, type Effort, type ModelInfo, type Provider } from "./models.ts";
import { t3Home } from "./plans.ts";

/** What each provider calls its effort setting. */
const OPTION: Record<Provider, string> = { claudeAgent: "effort", antigravity: "thought_level", opencode: "variant" };

export function catalogFrom(provider: Provider, snapshot: any): ModelInfo[] {
  return (snapshot?.models ?? []).flatMap((m: any) => {
    if (typeof m?.slug !== "string" || typeof m?.name !== "string") return [];
    const offered = m.capabilities?.optionDescriptors?.find((d: any) => d.id === OPTION[provider])?.options;
    const efforts = Object.fromEntries((offered ?? []).map((o: any) => o.id ?? o.value).filter((v: any) => EFFORTS.includes(v as Effort)).map((v: Effort) => [v, v]));
    // Antigravity doesn't list efforts, so the ones already known to work are kept.
    const known = MODELS.find((k) => k.provider === provider && k.id === m.slug);
    return [{ id: m.slug, name: m.name.replace(/^Claude /, ""), provider, option: OPTION[provider], efforts: offered ? efforts : (known?.efforts ?? {}) }];
  });
}

export function readCatalog(dir = join(t3Home(), "caches")): ModelInfo[] {
  return PROVIDERS.flatMap((provider) => {
    try {
      return catalogFrom(provider, JSON.parse(readFileSync(join(dir, `${provider}.json`), "utf8")));
    } catch {
      return [];
    }
  });
}
