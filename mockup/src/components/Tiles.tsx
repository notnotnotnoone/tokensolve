// TokenShare's LiveTile and LedgerTile, with the math harness's contents.
import { useEffect, useState, type CSSProperties } from "react";
import { ArrowRight, LifeBuoy, X } from "lucide-react";
import { compactTokens, countdown, elapsed, friendColor, YOUR_COLOR } from "../lib/model";
import type { Parked, Past, Run } from "../lib/sample";
import { Avatar, Line, Options } from "./ui";

const HOUR = 3_600_000;

function Ticker({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="fig">{elapsed(now - since)}</span>;
}

/** Each block is one piece of the proof. It fills in when Lean accepts it, never before. */
function Pieces({ done, total }: { done: number; total: number }) {
  return (
    <div className="pieces" role="img" aria-label={`${done} of ${total} pieces checked`}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < done ? "done" : i === done ? "now" : ""} />
      ))}
    </div>
  );
}

export function LiveTile({ running, focus, opened, onFocus, onStop }: { running: Run[]; focus: string | null; opened: number; onFocus: (id: string) => void; onStop: (run: Run) => void }) {
  const run = running.find((r) => r.id === focus) ?? running[0];
  if (!run) {
    return (
      <section className="tile live">
        <div className="head">
          <h2>Running now</h2>
        </div>
        <div className="num muted" style={{ "--len": 5 } as CSSProperties}>
          None
        </div>
        <p className="muted mt-1">This lights up when you launch a proposal.</p>
      </section>
    );
  }
  const total = run.hours * HOUR;
  const left = Math.round((1 - run.used / run.budget) * 100);
  return (
    <section key={run.id} className="tile live on" style={friendColor(run.name)}>
      <div className="head">
        <h2 title={run.name}>{running.length > 1 ? "Running now" : run.name}</h2>
        <Ticker since={opened - run.startedAgo} />
      </div>
      {running.length === 2 && (
        <div className="who" role="group" aria-label="Which problem to show">
          {running.map((r) => (
            <button key={r.id} type="button" aria-pressed={r === run} title={r.name} onClick={() => onFocus(r.id)}>
              {r.name}
            </button>
          ))}
        </div>
      )}
      {running.length > 2 && (
        <select className="who-select" aria-label="Which problem to show" value={run.id} onChange={(event) => onFocus(event.target.value)}>
          {running.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      )}

      {run.pieces ? (
        <>
          <div className="num" style={{ "--len": 5 } as CSSProperties}>
            {run.pieces.done}
            <span className="of">/{run.pieces.total}</span>
          </div>
          <p style={{ fontWeight: 500 }}>pieces of the proof checked by Lean</p>
          <Pieces {...run.pieces} />
        </>
      ) : (
        <>
          <div className="num" style={{ "--len": 5 } as CSSProperties}>
            {run.searched?.value ?? "0"}
          </div>
          <p style={{ fontWeight: 500 }}>{run.searched?.what ?? "cases checked so far"}</p>
        </>
      )}
      <p className="mt-2" style={{ fontWeight: 500 }}>
        {run.now}
      </p>

      <h3 className="tried-title">Ideas tried</h3>
      <ol className="tried">
        {run.ideas.map((idea) => (
          <li key={idea.text} className={idea.dead ? "dead" : ""}>
            {idea.dead ? <X size={14} strokeWidth={2.5} aria-hidden="true" /> : <ArrowRight size={14} strokeWidth={2.5} aria-hidden="true" />}
            <span>
              {idea.text}
              <small>{idea.dead ?? "Trying this now"}</small>
            </span>
          </li>
        ))}
        <li className={run.lifeline === "Used" ? "dead" : ""}>
          <LifeBuoy size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>
            Lifeline
            <small>{run.lifeline === "Used" ? "Used. The Oracle suggested the current idea" : "Not used yet"}</small>
          </span>
        </li>
      </ol>

      <div className="reset still">
        <Line label={`${left}% of ${compactTokens(run.budget)} tokens left`}>{countdown(total - run.startedAgo)}</Line>
        <div className="progress">
          <i style={{ width: `${100 - left}%` }} />
        </div>
      </div>
      <button type="button" className="go" onClick={() => onStop(run)}>
        Stop
      </button>
    </section>
  );
}

export function NeedsTile({ parked, onAnswer }: { parked: Parked | null; onAnswer: (fund: boolean) => void }) {
  if (!parked) {
    return (
      <section className="tile needs">
        <div className="head">
          <h2>Needs you</h2>
        </div>
        <p className="muted mt-1">Nothing right now. Problems that run out of time wait here for you.</p>
      </section>
    );
  }
  return (
    <section className="tile needs offer-tile" style={friendColor(parked.name)}>
      <div className="head">
        <h2>Needs you</h2>
        <span>Out of time</span>
      </div>
      <strong>{parked.name}</strong>
      <Pieces done={parked.done} total={parked.total} />
      <p>
        {parked.done} of {parked.total} pieces done. It says {compactTokens(parked.more)} more tokens would finish it.
      </p>
      <div className="offer-actions">
        <button type="button" className="btn" onClick={() => onAnswer(false)}>
          Bury
        </button>
        <button type="button" className="btn solid" onClick={() => onAnswer(true)}>
          Fund it
        </button>
      </div>
    </section>
  );
}

type Show = "all" | "won" | "dead";

export function HistoryTile({ history }: { history: Past[] }) {
  const [show, setShow] = useState<Show>("all");
  const rows = history.filter((h) => show === "all" || (h.end === "Solved") === (show === "won"));
  return (
    <section className="tile history">
      <div className="head">
        <h2>
          History
          <span className="muted ml-2 font-normal">Every hunt reads this first.</span>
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
      <div className="ledger-scroll mt-2!">
        <ol className="ledger">
          {rows.map((h) => {
            const won = h.end === "Solved";
            const color = won ? YOUR_COLOR : ({ "--a": "var(--dim)", "--b": "var(--dim)" } as CSSProperties);
            return (
              <li key={h.name} className="ledger-row" style={color}>
                <Avatar name={h.name} color={won ? color : { ...color, color: "var(--fg)" }} />
                <span className="truncate text-sm" style={{ fontWeight: 600 }}>
                  {h.name}
                </span>
                <span style={{ fontWeight: 550 }}>{h.end}</span>
                <span className="muted truncate" title={h.note}>
                  {h.note}
                </span>
                <span className="fig text-right">{h.tokens === null ? "" : compactTokens(h.tokens)}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
