// The approved mockup's tiles, fed by real dives.
import { useState, type CSSProperties } from "react";
import { ArrowRight, ExternalLink, LifeBuoy, X } from "lucide-react";
import type { Dive } from "../../backend/types.ts";
import { compactTokens, friendColor, YOUR_COLOR } from "../lib/model";
import { ENDINGS, phaseText, whyText } from "../lib/words";
import { Avatar, Line, Options } from "./ui";

function Pieces({ dive }: { dive: Dive }) {
  if (!dive.pieces.length) return null;
  const done = dive.pieces.filter((p) => p.accepted).length;
  return (
    <div className="pieces" role="img" aria-label={`${done} of ${dive.pieces.length} pieces checked`}>
      {[...dive.pieces].sort((a, b) => Number(b.accepted) - Number(a.accepted)).map((p) => (
        <i key={p.name} title={p.name} className={p.accepted ? "done" : ""} />
      ))}
    </div>
  );
}

function Ideas({ dive }: { dive: Dive }) {
  const ideas = dive.reports.at(-1)?.ideas ?? [];
  return (
    <ol className="tried">
      {ideas.map((idea, i) => (
        <li key={i} className={idea.dead ? "dead" : ""}>
          {idea.dead ? <X size={14} strokeWidth={2.5} aria-hidden="true" /> : <ArrowRight size={14} strokeWidth={2.5} aria-hidden="true" />}
          <span>
            {idea.text}
            <small>{idea.dead ?? (dive.end ? "Still alive at the end" : "Trying this now")}</small>
          </span>
        </li>
      ))}
      <li className={dive.lifelineUsed ? "dead" : ""}>
        <LifeBuoy size={14} strokeWidth={2.2} aria-hidden="true" />
        <span>
          Lifeline
          <small>{dive.lifelineUsed ? "Used" : "Not used"}</small>
        </span>
      </li>
    </ol>
  );
}

export function LiveTile({ dive, onStop }: { dive: Dive | null; onStop: () => void }) {
  if (!dive?.todo) {
    return (
      <section className="tile live">
        <div className="head">
          <h2>Running now</h2>
        </div>
        <div className="num muted" style={{ "--len": 5 } as CSSProperties}>
          None
        </div>
        <p className="muted mt-1">{dive ? "This one isn't running." : "This lights up when you launch a problem."}</p>
      </section>
    );
  }
  const used = Math.min(100, Math.round((dive.spent / dive.budget) * 100));
  const done = dive.pieces.filter((p) => p.accepted).length;
  return (
    <section key={dive.id} className="tile live on" style={friendColor(dive.name)}>
      <div className="head">
        <h2 title={dive.name}>{dive.name}</h2>
        <span className="fig">Shift {Math.max(1, dive.shift)}</span>
      </div>
      {dive.pieces.length > 0 && (
        <>
          <div className="num" style={{ "--len": 5 } as CSSProperties}>
            {done}
            <span className="of">/{dive.pieces.length}</span>
          </div>
          <p style={{ fontWeight: 500 }}>pieces of the proof checked by Lean</p>
          <Pieces dive={dive} />
        </>
      )}
      <p className={dive.pieces.length ? "mt-2" : "live-phase"} aria-live="polite">
        {dive.waitingOn ?? phaseText(dive)}
      </p>
      <h3 className="tried-title">Ideas tried</h3>
      <Ideas dive={dive} />
      <div className="reset still">
        <Line label="Tokens used">
          {compactTokens(dive.spent)} of {compactTokens(dive.budget)}
        </Line>
        <div className="progress">
          <i style={{ width: `${used}%` }} />
        </div>
      </div>
      <button type="button" className="go" disabled={dive.stopping} onClick={onStop}>
        {dive.stopping ? "Stopping after this shift" : "Stop"}
      </button>
    </section>
  );
}

export function ProblemTile({ dive, onOpen }: { dive: Dive; onOpen: (url: string) => void }) {
  const last = dive.reports.at(-1);
  return (
    <section className="tile proposals dive-tile">
      <div className="head">
        <h2>
          {dive.name}
          <span className="muted ml-2 font-normal">{dive.kind === "partial" ? "Partial step" : "Full solve"}</span>
        </h2>
        {dive.link && (
          <button type="button" className="btn link" onClick={() => onOpen(dive.link!)}>
            Open in T3
            <ExternalLink size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      {dive.end && (
        <div className="outcome" style={dive.end === "solved" ? YOUR_COLOR : undefined} data-won={dive.end === "solved"}>
          <strong>{ENDINGS[dive.end]}</strong>
          <p>{dive.end === "solved" ? dive.summary : dive.why}</p>
          {dive.end !== "solved" && dive.reopen && <p>Worth another look if there's {dive.reopen}.</p>}
          {dive.end === "solved" && <p>Lean accepted the proof, and the Referee agreed.</p>}
        </div>
      )}

      <dl className="facts">
        <dt>You asked</dt>
        <dd>{dive.ask}</dd>
        {dive.means && (
          <>
            <dt>What a proof would show</dt>
            <dd>{dive.means}</dd>
          </>
        )}
        {last && !dive.end && (
          <>
            <dt>Last report</dt>
            <dd>{last.now}</dd>
          </>
        )}
        {dive.end && (
          <>
            <dt>Tokens used</dt>
            <dd className="fig">{compactTokens(dive.spent)}</dd>
          </>
        )}
      </dl>

      {!dive.todo && dive.reports.length > 0 && (
        <>
          <Pieces dive={dive} />
          <h3 className="tried-title">Ideas tried</h3>
          <Ideas dive={dive} />
        </>
      )}
      {dive.statement && (
        <details className="lean">
          <summary>The locked problem in Lean</summary>
          <pre>{dive.statement}</pre>
        </details>
      )}
    </section>
  );
}

const MORE = [2, 4, 8, 16];

export function NeedsTile({ dive, onFund, onBury, onRetry }: { dive: Dive | null; onFund: (tokens: number) => void; onBury: () => void; onRetry: () => void }) {
  const [more, setMore] = useState(4);
  if (!dive) {
    return (
      <section className="tile needs">
        <div className="head">
          <h2>Needs you</h2>
        </div>
        <p className="muted mt-1">Nothing right now. Problems that run out of budget wait here for you.</p>
      </section>
    );
  }
  const parked = dive.phase === "parked";
  return (
    <section className="tile needs offer-tile" style={friendColor(dive.name)}>
      <div className="head">
        <h2>Needs you</h2>
        <span>{parked ? "Parked" : "Stuck on something"}</span>
      </div>
      <strong>{dive.name}</strong>
      <p className="needs-why">{whyText(dive)}</p>
      {parked && <Options className="seg fund" label="How much more?" value={more} onChange={setMore} options={MORE.map((m) => ({ value: m, label: `${m}M` }))} />}
      <div className="offer-actions">
        <button type="button" className="btn" onClick={onBury}>
          Bury
        </button>
        <button type="button" className="btn solid" onClick={() => (parked ? onFund(more * 1_000_000) : onRetry())}>
          {parked ? `Fund ${more}M` : "Try again"}
        </button>
      </div>
    </section>
  );
}

type Show = "all" | "won" | "dead";

export function HistoryTile({ history, onPick }: { history: Dive[]; onPick: (id: string) => void }) {
  const [show, setShow] = useState<Show>("all");
  const rows = history.filter((h) => show === "all" || (h.end === "solved") === (show === "won"));
  return (
    <section className="tile history">
      <div className="head">
        <h2>
          History
          <span className="muted ml-2 font-normal">Every Lead reads this first.</span>
        </h2>
        <Options<Show>
          className="seg -my-1 -mr-1"
          label="What to show"
          value={show}
          onChange={setShow}
          options={[
            { value: "all", label: "All" },
            { value: "won", label: "Solved" },
            { value: "dead", label: "Dead ends" },
          ]}
        />
      </div>
      {rows.length === 0 && <p className="muted mt-2">{history.length ? "Nothing like that yet." : "Finished problems show up here."}</p>}
      <div className="ledger-scroll mt-2!">
        <ol className="ledger">
          {rows.map((h) => {
            const won = h.end === "solved";
            const color = won ? YOUR_COLOR : ({ "--a": "var(--dim)", "--b": "var(--dim)" } as CSSProperties);
            const note = won ? h.summary : h.why;
            return (
              <li key={h.id} className="ledger-row opens" style={color}>
                <Avatar name={h.name} color={won ? color : { ...color, color: "var(--fg)" }} />
                <button type="button" className="cover truncate text-sm" style={{ fontWeight: 600 }} onClick={() => onPick(h.id)}>
                  {h.name}
                </button>
                <span style={{ fontWeight: 550 }}>{ENDINGS[h.end!]}</span>
                <span className="muted truncate" title={note}>
                  {note}
                </span>
                <span className="fig text-right">{compactTokens(h.spent)}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
