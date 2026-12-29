import { useState, type CSSProperties } from "react";
import { AIMS } from "../../backend/hunt.ts";
import { choose } from "../../backend/models.ts";
import { ROLES } from "../../backend/types.ts";
import type { Tool } from "../../model-kit/core/plans.ts";
import { toolOf, type Limit, type Share } from "../../model-kit/core/wallet.ts";
import type { AppState } from "../lib/api";
import { PLAN_NAMES, shareText } from "../lib/words";

export const MIN = 2;
export const MAX = 64;
/** Where a budget sits on the slider and on every graph, 0 to 1. */
export const along = (millions: number) => Math.log(millions / MIN) / Math.log(MAX / MIN);
export const budgetAt = (part: number) => MIN * (MAX / MIN) ** part;

/** Easy wins on the left, research that matters on the right. */
export function AimSlider({ aim, onChange }: { aim: number; onChange: (aim: number) => void }) {
  const { name, about } = AIMS[aim];
  return (
    <div className="mt-4">
      <div className="line">
        <label htmlFor="aim" style={{ fontWeight: 550 }}>
          What kind of win?
        </label>
        <span className="fig">{name}</span>
      </div>
      <div className="percent solo" style={{ "--a": "var(--you)", "--b": "var(--you-2)" } as CSSProperties}>
        <input
          id="aim"
          type="range"
          min={0}
          max={AIMS.length - 1}
          value={aim}
          style={{ "--p": aim / (AIMS.length - 1) } as CSSProperties}
          aria-valuetext={name}
          aria-describedby="aim-about"
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </div>
      <div className="line muted text-[13px]" aria-hidden="true">
        <span>Easy portfolio wins</span>
        <span>Impactful research</span>
      </div>
      <p id="aim-about" className="mt-2 text-[13px]">
        {about}
      </p>
    </div>
  );
}

export function BudgetSlider({ id, label, millions, onChange, onSettle }: { id: string; label: string; millions: number; onChange: (millions: number) => void; onSettle?: () => void }) {
  const at = along(millions);
  return (
    <div className="grow">
      <div className="line">
        <label htmlFor={id} style={{ fontWeight: 550 }}>
          {label}
        </label>
        <span className="fig">{millions}M tokens</span>
      </div>
      <div className="percent solo" style={{ "--a": "var(--you)", "--b": "var(--you-2)" } as CSSProperties}>
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          value={Math.round(at * 100)}
          style={{ "--p": at } as CSSProperties}
          aria-valuetext={`${millions} million tokens`}
          onChange={(event) => onChange(Math.round(budgetAt(Number(event.target.value) / 100)))}
          onPointerUp={onSettle}
          onKeyUp={onSettle}
        />
      </div>
    </div>
  );
}

export interface Money {
  limits: Limit[];
  dollarsPerMillion: number;
  /** The plans the chosen models come out of. Only these get a slider, so no share goes unenforced. */
  tools: Tool[];
}

/** Null when a needed plan has no dollar figure, and then the budget is in tokens. */
export function moneyOf({ limits, dollarsPerMillion, settings }: AppState): Money | null {
  const tools = [...new Set(ROLES.map((role) => choose(settings, role, { budget: 8_000_000, harder: false })).map((pick) => toolOf(pick.provider, pick.model)))];
  if (!dollarsPerMillion || !tools.every((tool) => tool && limits.some((l) => l.tool === tool))) return null;
  return { limits, dollarsPerMillion, tools: tools as Tool[] };
}

const START_AT = 20;

export function useShares(money: Money | null) {
  const [percents, setPercents] = useState<Partial<Record<Tool, number>>>({});
  const [windows, setWindows] = useState<Partial<Record<Tool, string>>>({});
  if (!money) return null;
  const rows = money.tools.map((tool) => {
    const options = money.limits.filter((l) => l.tool === tool);
    return { tool, options, limit: options.find((l) => l.window === windows[tool]) ?? options[0], percent: percents[tool] ?? START_AT };
  });
  const usd = rows.reduce((n, r) => n + r.percent * r.limit.perPercent, 0);
  const all: Share[] = rows.map((r) => ({ tool: r.tool, window: r.limit.window, percent: r.percent }));
  return {
    rows,
    usd,
    millions: usd / money.dollarsPerMillion,
    ready: rows.every((r) => r.percent > 0),
    text: shareText(all),
    /** One launch's shares, split evenly between its problems, with a guess at each one's tokens. */
    split: (problems: number) => ({
      shares: all.map((s) => ({ ...s, percent: s.percent / problems })),
      tokens: Math.round(Math.min(200_000_000, Math.max(100_000, (usd / money.dollarsPerMillion / problems) * 1_000_000))),
    }),
    setPercent: (tool: Tool, percent: number) => setPercents((p) => ({ ...p, [tool]: percent })),
    setWindow: (tool: Tool, window: string) => setWindows((w) => ({ ...w, [tool]: window })),
  };
}

export function ShareSliders({ id, shares, onSettle }: { id: string; shares: NonNullable<ReturnType<typeof useShares>>; onSettle?: () => void }) {
  return (
    <div className="grow">
      {shares.rows.map(({ tool, options, limit, percent }, i) => {
        const sliderId = i ? `${id}-${tool}` : id;
        return (
          <div key={tool}>
            <div className="line">
              <label htmlFor={sliderId} style={{ fontWeight: 550 }}>
                Share of {PLAN_NAMES[tool]}
              </label>
              {options.length > 1 ? (
                <select aria-label={`${PLAN_NAMES[tool]} limit`} value={limit.window} onChange={(event) => shares.setWindow(tool, event.target.value)}>
                  {options.map((o) => (
                    <option key={o.window} value={o.window}>
                      {o.name} limit
                    </option>
                  ))}
                </select>
              ) : (
                <span className="muted">{limit.name} limit</span>
              )}
              <span className="fig">
                {percent}%, about ${(percent * limit.perPercent).toFixed(2)}
              </span>
            </div>
            <div className="percent solo" style={{ "--a": "var(--you)", "--b": "var(--you-2)" } as CSSProperties}>
              <input
                id={sliderId}
                type="range"
                min={0}
                max={100}
                value={percent}
                style={{ "--p": percent / 100 } as CSSProperties}
                aria-valuetext={`${percent} percent`}
                onChange={(event) => shares.setPercent(tool, Number(event.target.value))}
                onPointerUp={onSettle}
                onKeyUp={onSettle}
              />
            </div>
            <p className="muted text-[12px]">{Math.max(0, Math.round(100 - limit.usedPercent))}% of it is left right now. A share is one total, even across refills.</p>
          </div>
        );
      })}
    </div>
  );
}
