import type { CSSProperties } from "react";
import { AIMS } from "../../backend/hunt.ts";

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
