// The board's other tiles, fed by real dives.
import { useEffect, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, LifeBuoy, X } from "lucide-react";
import type { Hunt } from "../../backend/hunt.ts";
import type { DiveEta } from "../../backend/lynxpace.ts";
import { EFFORT_NAMES, modelName } from "../../backend/models.ts";
import type { Dive } from "../../backend/types.ts";
import { compactTokens, elapsed, friendColor, YOUR_COLOR } from "../lib/model";
import { ENDINGS, hostOf, KINDS, phaseText, plainly, shareText, workText } from "../lib/words";
import type { Limit } from "../../model-kit/core/wallet.ts";
import { Avatar, Line, Options } from "./ui";

function Ticker({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="fig">{elapsed(now - since)}</span>;
}

/** Each block is one piece of the proof. It fills in when Lean accepts it, never before. */
function Pieces({ dive }: { dive: Dive }) {
  if (!dive.pieces.length) return null;
  const done = dive.pieces.filter((p) => p.accepted).length;
  return (
    <div className="pieces" role="img" aria-label={`${done} of ${dive.pieces.length} pieces checked`}>
      {[...dive.pieces]
        .sort((a, b) => Number(b.accepted) - Number(a.accepted))
        .map((p) => (
          <i key={p.name} title={p.name} className={p.accepted ? "done" : ""} />
        ))}
    </div>
  );
}

function Ideas({ dive }: { dive: Dive }) {
  const ideas = dive.reports.at(-1)?.ideas ?? [];
  const alive = dive.end ? "Still alive at the end" : dive.todo ? "Trying this now" : "Still alive";
  return (
    <ol className="tried">
      {ideas.map((idea, i) => (
        <li key={i} className={idea.dead ? "dead" : ""}>
          {idea.dead ? <X size={14} strokeWidth={2.5} aria-hidden="true" /> : <ArrowRight size={14} strokeWidth={2.5} aria-hidden="true" />}
          <span>
            {idea.text}
            <small>{idea.dead ?? alive}</small>
          </span>
        </li>
      ))}
      <li className={dive.lifelineUsed ? "dead" : ""}>
        <LifeBuoy size={14} strokeWidth={2.2} aria-hidden="true" />
        <span>
          Lifeline
          <small>{dive.lifelineUsed ? "Used" : dive.end ? "Never used" : "Not used yet"}</small>
        </span>
      </li>
    </ol>
  );
}

/** LynxPace's seconds in words: "45s", "14 min", "1h 05m". */
export function etaText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "any moment";
  const s = Math.round(seconds);
  if (s < 90) return `${Math.max(5, Math.round(s / 5) * 5)}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** "It's about 14 min left, give or take: 11 to 19." */
function etaWords(eta: DiveEta): string {
  const mid = etaText(eta.etaSeconds);
  const low = etaText(Math.min(eta.etaLow, eta.etaSeconds));
  const high = etaText(Math.max(eta.etaHigh, eta.etaSeconds));
  return low === high ? `~${mid} left` : `~${mid} left (${low}–${high})`;
}

/** How much of its budget a dive has used, 0 to 100. Shares go by dollars. */
function usedOf(dive: Dive, limits: Limit[]): number {
  const paid = dive.shares?.reduce((n, s) => n + s.percent * (limits.find((l) => l.tool === s.tool && l.window === s.window)?.perPercent ?? 0), 0);
  const spent = paid ? dive.shares!.reduce((n, s) => n + (dive.cost?.usd[s.tool] ?? 0), 0) / paid : dive.spent / dive.budget;
  return Math.min(100, Math.round(spent * 100));
}

interface LiveProps {
  limits: Limit[];
  running: Dive[];
  focus: string | null;
  onFocus: (id: string) => void;
  onStop: (id: string) => void;
  onPick: (id: string) => void;
  /** LynxPace's ETA per dive id; empty when LynxPace is not running. */
  etas?: Record<string, DiveEta>;
  allDoneByIso?: string | null;
  /** What `coma check` reported last; null when coma is not installed. */
  power?: { mode: string; battery: number; why: string } | null;
}

/** "Battery 60% · coma Auto is on", from coma's own check report. */
function powerLine(power: { battery: number; why: string }): string {
  const parts = [`Battery ${Math.round(power.battery)}%`];
  if (/auto is on/i.test(power.why)) parts.push("coma Auto is on");
  else if (power.why) parts.push(power.why);
  if (power.battery <= 15) parts.push("low, plug in");
  return parts.join(" · ");
}

export function LiveTile({ limits, running, focus, onFocus, onStop, onPick, etas = {}, allDoneByIso = null, power = null }: LiveProps) {
  const dive = running.find((d) => d.id === focus) ?? running[0];
  if (!dive) {
    return (
      <section className="tile live">
        <div className="head">
          <h2>Running now</h2>
        </div>
        <div className="num muted" style={{ "--len": 5 } as CSSProperties}>
          None
        </div>
        <p className="muted mt-1">This lights up when you launch a problem.</p>
      </section>
    );
  }
  const used = usedOf(dive, limits);
  const done = dive.pieces.filter((p) => p.accepted).length;
  const count = dive.pieces.length ? null : dive.reports.at(-1)?.count;
  const eta = etas[dive.id];
  const doneAt = allDoneByIso ? new Date(allDoneByIso) : null;
  const doneBy = doneAt && !Number.isNaN(doneAt.getTime()) ? doneAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <section key={dive.id} className="tile live on" style={friendColor(dive.name)}>
      <div className="head">
        <h2 title={dive.name}>{running.length > 1 ? "Running now" : dive.name}</h2>
        <Ticker since={dive.createdAt} />
      </div>
      {eta && (
        <p className="eta-line" title={eta.task || "From LynxPace, reading the agent transcript on this computer"}>
          <span>LynxPace</span> {etaWords(eta)}
          {eta.status === "waiting" ? " · waiting for you" : ""}
        </p>
      )}
      {doneBy && Object.keys(etas).length > 0 && <p className="eta-all">All running dives done by about {doneBy}</p>}
      {power && (
        <p className="eta-all" title="From coma check, on this computer">
          {powerLine(power)}
        </p>
      )}
      {running.length === 2 && (
        <div className="who" role="group" aria-label="Which problem to show">
          {running.map((d) => (
            <button key={d.id} type="button" aria-pressed={d === dive} title={d.name} onClick={() => onFocus(d.id)}>
              {d.name}
            </button>
          ))}
        </div>
      )}
      {running.length > 2 && (
        <select className="who-select" aria-label="Which problem to show" value={dive.id} onChange={(event) => onFocus(event.target.value)}>
          {running.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      )}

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
      {count && (
        <>
          <div className="num" style={{ "--len": Math.max(5, count.value.length) } as CSSProperties}>
            {count.value}
          </div>
          <p style={{ fontWeight: 500 }}>{count.what}</p>
        </>
      )}
      <p className={dive.pieces.length || count ? "mt-2" : "live-phase"} aria-live="polite">
        {dive.waitingOn ?? phaseText(dive)}
      </p>
      <h3 className="tried-title">Ideas tried</h3>
      <Ideas dive={dive} />
      <div className="reset still">
        {dive.run?.pick && (
          <Line label="Model">
            {modelName(dive.run.pick.model)}, {EFFORT_NAMES[dive.run.pick.effort].toLowerCase()} effort
          </Line>
        )}
        {dive.run?.pick?.why && <Line label="Picked as">{dive.run.pick.why}</Line>}
        {dive.shares ? (
          <Line label="Your share">{shareText(dive.shares)}</Line>
        ) : (
          <Line label="Tokens used">
            {compactTokens(dive.spent)} of {compactTokens(dive.budget)}
          </Line>
        )}
        {workText(dive.cost) && <Line label="At list price">{workText(dive.cost)}</Line>}
        <div className="progress">
          <i style={{ width: `${used}%` }} />
        </div>
      </div>
      <div className="live-actions">
        <button type="button" className="go details" onClick={() => onPick(dive.id)}>
          Details
        </button>
        <button type="button" className="go" disabled={dive.stopping} onClick={() => onStop(dive.id)}>
          {dive.stopping ? "Stopping soon" : "Stop"}
        </button>
      </div>
    </section>
  );
}

function Won({ dive, onWrite, onCredit }: { dive: Dive; onWrite: () => void; onCredit: () => void }) {
  const state = dive.credit?.state;
  return (
    <div className="outcome" style={YOUR_COLOR} data-won="true">
      <strong>Solved</strong>
      <p>{dive.summary}</p>
      <p>Lean accepted the proof, and the Referee agreed.</p>
      {state === "failed" && <p>The write-up didn't work. {plainly(dive.credit!.why)}</p>}
      <div className="outcome-actions">
        {state === "ready" ? (
          <button type="button" className="btn solid" onClick={onCredit}>
            Get credit for it
          </button>
        ) : (
          <button type="button" className="btn solid" disabled={state === "making"} onClick={onWrite}>
            {state === "making" ? "Writing it up" : state === "failed" ? "Try the write-up again" : "Write it up"}
          </button>
        )}
        {!state && <span>An agent checks once more that it's new, then writes it up. This uses tokens.</span>}
      </div>
    </div>
  );
}

interface ProblemProps {
  dive: Dive;
  onBack: (() => void) | null;
  onOpen: (url: string) => void;
  onWrite: () => void;
  onCredit: () => void;
}

export function ProblemTile({ dive, onBack, onOpen, onWrite, onCredit }: ProblemProps) {
  const last = dive.reports.at(-1);
  return (
    <section className="tile proposals dive-tile">
      <div className="head">
        {onBack && (
          <button type="button" className="btn icon go-back" aria-label="Back" title="Back" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
        )}
        <h2>
          {dive.name}
          <span className="muted ml-2 font-normal">{KINDS[dive.kind]}</span>
        </h2>
        {dive.link && (
          <button type="button" className="btn link" onClick={() => onOpen(dive.link!)}>
            Open in T3
            <ExternalLink size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      {dive.end === "solved" && <Won dive={dive} onWrite={onWrite} onCredit={onCredit} />}
      {dive.end && dive.end !== "solved" && (
        <div className="outcome">
          <strong>{ENDINGS[dive.end]}</strong>
          <p>{dive.why}</p>
          {dive.reopen && <p>What would reopen it: {dive.reopen}</p>}
        </div>
      )}

      <dl className="facts">
        <dt>The problem</dt>
        <dd>{dive.ask}</dd>
        {dive.source && (
          <>
            <dt>Where it's from</dt>
            <dd>
              <button type="button" className="source-link" onClick={() => onOpen(dive.source)}>
                {hostOf(dive.source)}
                <ExternalLink size={13} aria-hidden="true" />
              </button>
            </dd>
          </>
        )}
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
        <dt>{dive.shares ? "Your share" : "Tokens used"}</dt>
        <dd className="fig">{dive.shares ? shareText(dive.shares) : `${compactTokens(dive.spent)} of ${compactTokens(dive.budget)}`}</dd>
        {workText(dive.cost) && (
          <>
            <dt>Work so far</dt>
            <dd>About {workText(dive.cost)}. That's the API list price, not a charge.</dd>
          </>
        )}
      </dl>

      {dive.reports.length > 0 && !dive.todo && (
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
export type Need = { dive: Dive } | { hunt: Hunt; why: string; can: "fund" | "retry" | "answer" };

interface NeedsProps {
  needs: Need[];
  onFund: (need: Need, tokens: number) => void;
  onShare: (id: string, percent: number) => void;
  onBury: (dive: Dive) => void;
  onRetry: (need: Need) => void;
  onOpen: (url: string) => void;
}

export function NeedsTile({ needs, onFund, onShare, onBury, onRetry, onOpen }: NeedsProps) {
  const [more, setMore] = useState(4);
  const [percent, setPercent] = useState(10);
  const need = needs[0];
  if (!need) {
    return (
      <section className="tile needs">
        <div className="head">
          <h2>Needs you</h2>
        </div>
        <p className="muted mt-1">Nothing right now. Problems that run out of budget wait here for you.</p>
      </section>
    );
  }
  const dive = "dive" in need ? need.dive : null;
  const target = "dive" in need ? need.dive : need.hunt;
  const shared = target.shares ? target : null;
  const { name, link } = "dive" in need ? need.dive : need.hunt;
  const can = "dive" in need ? (need.dive.phase === "parked" ? "fund" : "retry") : need.can;
  const why = "dive" in need ? plainly(need.dive.why) : need.why;
  return (
    <section className="tile needs offer-tile" style={friendColor(name)}>
      <div className="head">
        <h2>Needs you</h2>
        <span>{needs.length > 1 ? `1 of ${needs.length}` : { fund: "Parked", answer: "Question", retry: "Stuck" }[can]}</span>
      </div>
      <strong>{name}</strong>
      <p className="needs-why">{why}</p>
      {can === "fund" &&
        (shared ? (
          <Options className="seg fund" label="How much more?" value={percent} onChange={setPercent} options={[5, 10, 20].map((p) => ({ value: p, label: `${p}%` }))} />
        ) : (
          <Options className="seg fund" label="How much more?" value={more} onChange={setMore} options={MORE.map((m) => ({ value: m, label: `${m}M` }))} />
        ))}
      <div className="offer-actions">
        {dive && (
          <button type="button" className="btn" onClick={() => onBury(dive)}>
            Bury
          </button>
        )}
        {can !== "fund" && link && (
          <button type="button" className={`btn ${can === "answer" ? "solid" : ""}`} onClick={() => onOpen(link)}>
            Open in T3
          </button>
        )}
        {can !== "answer" && (
          <button type="button" className="btn solid" onClick={() => (can !== "fund" ? onRetry(need) : shared ? onShare(shared.id, percent) : onFund(need, more * 1_000_000))}>
            {can !== "fund" ? "Try again" : shared ? `Add ${percent}%` : `Fund ${more}M`}
          </button>
        )}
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
