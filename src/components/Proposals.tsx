// The big box: everything a hunt found, one budget, one launch button.
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Check, ExternalLink } from "lucide-react";
import { phaseOf, PROMOTED, type Hunt, type Problem } from "../../backend/hunt.ts";
import { oddsAt, spread, type Guess } from "../../backend/odds.ts";
import { ROLES, type Dive } from "../../backend/types.ts";
import { compactTokens, friendColor } from "../lib/model";
import { ENDINGS, hostOf, KINDS, shareText, workText } from "../lib/words";
import { along, BudgetSlider, budgetAt, MAX, MIN, ShareSliders, useShares, type Money } from "./Budget";
import type { Share } from "../../model-kit/core/wallet.ts";
import { Menu, Options } from "./ui";

const STEPS = 32;

/** Chance of a solve against budget. The band is the scouts' lowest and highest guess, and the bricks are the hard wall. */
function OddsGraph({ guesses, millions }: { guesses: Guess[]; millions: number }) {
  const points = Array.from({ length: STEPS + 1 }, (_, i) => ({ x: (i / STEPS) * 100, ...spread(guesses, budgetAt(i / STEPS)) }));
  const line = (key: "solve" | "low" | "high") => points.map((p) => `${p.x},${100 - p[key] * 100}`);
  const now = spread(guesses, millions);
  const spot = { "--x": `${Math.min(1, Math.max(0, along(millions))) * 100}%`, "--y": `${now.solve * 100}%`, "--wall": `${now.wall * 100}%` } as CSSProperties;
  return (
    <span className="graph" style={spot} aria-hidden="true">
      <b />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <polygon points={[...line("high"), ...line("low").reverse()].join(" ")} />
        <polyline points={line("solve").join(" ")} />
      </svg>
      <i className="at" />
      <i className="dot" />
    </span>
  );
}

export interface HuntActions {
  onMore: () => void;
  onStop: () => void;
  onClose: () => void;
  onOpen: (url: string) => void;
}

function HuntMenu({ hunt, onMore, onStop, onClose, onOpen }: { hunt: Hunt } & HuntActions) {
  const phase = phaseOf(hunt);
  return (
    <Menu label="More for this hunt">
      {phase === "ready" && (
        <button type="button" onClick={onMore}>
          Look for more
        </button>
      )}
      {phase === "looking" && (
        <button type="button" disabled={hunt.stopping} onClick={onStop}>
          {hunt.stopping ? "Stopping soon" : "Stop looking"}
        </button>
      )}
      {hunt.link && (
        <button type="button" onClick={() => onOpen(hunt.link!)}>
          Open in T3
        </button>
      )}
      <button type="button" onClick={onClose}>
        Close this hunt
      </button>
    </Menu>
  );
}

const Spent = ({ hunt }: { hunt: Hunt }) => (
  <span className="search-cost">
    {hunt.shares ? `Search: ${workText(hunt.cost) || "nothing used yet"}, from ${shareText(hunt.shares)}` : `Search used ${compactTokens(hunt.spent)} of ${compactTokens(hunt.budget)}`}
  </span>
);

function Source({ url, onOpen }: { url: string; onOpen: (url: string) => void }) {
  return (
    <button type="button" className="source-link" onClick={() => onOpen(url)}>
      {hostOf(url)}
      <ExternalLink size={13} aria-hidden="true" />
    </button>
  );
}

const Ghost = ({ i }: { i: number }) => (
  <div className="proposal ghost-card" aria-hidden="true" style={{ "--w": `${[62, 48, 70, 54, 66, 44][i % 6]}%`, "--i": i } as CSSProperties}>
    <i />
    <i />
    <i />
  </div>
);

type Sort = "odds" | "tries" | "full";

export function Proposals({ hunt, launched, money, onLaunch, ...actions }: { hunt: Hunt; launched: Set<string>; money: Money; onLaunch: (items: string[], tokens: number, shares?: Share[]) => Promise<boolean> } & HuntActions) {
  const [tokenMillions, setMillions] = useState(8);
  const shares = useShares(money, ROLES);
  /** Cards only change places once you let go of the slider. */
  const [settled, setSettled] = useState(8);
  const [sort, setSort] = useState<Sort>("odds");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const moving = useRef(false);

  const open = hunt.problems.filter((p) => !p.gone && !launched.has(p.id));
  const ready = open.filter((p) => p.guesses.length);
  const guessing = open.length - ready.length;
  const gone = hunt.problems.filter((p) => p.gone);
  const phase = phaseOf(hunt);
  const chance = (p: Problem) => spread(p.guesses, settled).solve;
  const order = [...ready].sort((a, b) => {
    if (sort === "tries") return a.tries - b.tries || chance(b) - chance(a);
    return (sort === "full" ? Number(b.kind === "full") - Number(a.kind === "full") : 0) || chance(b) - chance(a);
  });
  const chosen = ready.filter((p) => picked.includes(p.id));
  const latest = ready.find((p) => p.id === picked.at(-1));
  // With shares, the odds are for each ticked problem's part. It can fall off the graph's end, and the figure stays honest.
  const millions = shares ? shares.millions / Math.max(1, chosen.length) : tokenMillions;
  const settle = () => {
    if (millions !== settled) rearrange(() => setSettled(millions));
  };

  function rearrange(change: () => void) {
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches || moving.current) return change();
    moving.current = true;
    void document.startViewTransition(() => flushSync(change)).finished.finally(() => (moving.current = false));
  }

  return (
    <section className="tile proposals">
      <div className="head">
        <h2>
          Proposals
          <span className="muted ml-2 font-normal">{guessing ? "Guessing the odds" : phase === "looking" ? "Still looking" : `${ready.length} worth trying`}</span>
        </h2>
        <div className="head-tools">
          <Options<Sort>
            className="seg"
            label="Sort proposals by"
            value={sort}
            onChange={(value) => rearrange(() => setSort(value))}
            options={[
              { value: "odds", label: "Best odds" },
              { value: "tries", label: "Least tried" },
              { value: "full", label: "Full solves first" },
            ]}
          />
          <HuntMenu hunt={hunt} {...actions} />
        </div>
      </div>

      {open.length === 0 && (
        <div className="nothing-left">
          <p>{hunt.problems.length ? "Nothing left to launch here." : "It found nothing worth your tokens."}</p>
          {phase === "ready" && (
            <button type="button" className="btn" onClick={actions.onMore}>
              Look for more
            </button>
          )}
        </div>
      )}

      <div className="cards">
        {order.map((p) => {
          const odds = oddsAt(p.guesses, millions);
          const on = picked.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className="proposal"
              aria-pressed={on}
              style={{ viewTransitionName: `p-${p.id}` } as CSSProperties}
              onClick={() => setPicked(on ? picked.filter((id) => id !== p.id) : [...picked, p.id])}
            >
              <span className="proposal-top">
                <strong>{p.name}</strong>
                <span className="tick" aria-hidden="true">
                  <Check size={13} strokeWidth={3} />
                </span>
              </span>
              <span className="proposal-ask">{p.ask}</span>
              <span className="proposal-odds">
                <span className="num">
                  {odds.solve}
                  <small>%</small>
                </span>
                <span className="muted">
                  Likely {odds.low} to {odds.high}%
                  <br />
                  {odds.wall}% hard wall
                </span>
              </span>
              <OddsGraph guesses={p.guesses} millions={millions} />
              <span className="graph-axis muted">
                <span>{MIN}M</span>
                <span>{MAX}M tokens</span>
              </span>
              <span className="proposal-foot">
                <span>{KINDS[p.kind]}</span>
                <span className="muted">{p.tries ? `${p.tries} failed ${p.tries === 1 ? "try" : "tries"}` : "No known tries"}</span>
              </span>
            </button>
          );
        })}
        {Array.from({ length: guessing }, (_, i) => (
          <Ghost key={i} i={i} />
        ))}
      </div>

      {latest && (
        <p className="why-care">
          <strong>Why {latest.name}?</strong> {latest.matters} <Source url={latest.source} onOpen={actions.onOpen} />
        </p>
      )}
      {gone.length > 0 && <p className="muted mt-3 text-[13px]">Left out: {gone.map((p) => `${p.name} (${p.gone})`).join(", ")}</p>}

      <p className="legend mt-3">
        <span>
          <i className="key line-key" />
          Chance of solving it
        </span>
        <span>
          <i className="key band-key" />
          Lowest to highest guess
        </span>
        <span>
          <i className="key brick-key" />
          Hard wall
        </span>
        <Spent hunt={hunt} />
      </p>

      <div className="spend">
        {shares ? <ShareSliders id="budget" shares={shares} onSettle={settle} /> : <BudgetSlider id="budget" label="Budget for each" millions={tokenMillions} onChange={setMillions} onSettle={settle} />}
        <button
          type="button"
          className="btn solid launch"
          disabled={!chosen.length || busy || (shares !== null && !shares.ready)}
          onClick={() => {
            setBusy(true);
            const part = shares?.split(chosen.length);
            void onLaunch(
              chosen.map((p) => p.id),
              part?.tokens ?? tokenMillions * 1_000_000,
              part?.shares,
            ).then((ok) => {
              setBusy(false);
              if (ok) setPicked([]);
            });
          }}
        >
          {chosen.length ? `Launch ${chosen.length} for ${shares ? shares.text : `${chosen.length * tokenMillions}M`}` : "Pick some to launch"}
        </button>
      </div>
    </section>
  );
}

/** One square per paper, so you watch the sweep eat through the pile. */
export function PaperSweep({ hunt, dives, onDig, onPick, ...actions }: { hunt: Hunt; dives: Dive[]; onDig: (id: string) => void; onPick: (dive: string) => void } & HuntActions) {
  const [open, setOpen] = useState<string | null>(null);
  const suspects = hunt.papers.filter((p) => p.state === "suspect");
  const reading = new Set(hunt.going.filter((j) => j.role === "reader").flatMap((j) => j.about));
  const seen = hunt.papers.filter((p) => p.state === "read" || p.state === "suspect").length;
  const shown = suspects.find((p) => p.id === open) ?? suspects[0];
  const heading = hunt.papers.length ? `${seen} of ${hunt.papers.length} read` : phaseOf(hunt) === "looking" ? "Picking the papers" : "No papers yet";
  return (
    <section className="tile proposals">
      <div className="head">
        <h2>
          Paper sweep
          <span className="muted ml-2 font-normal">{heading}</span>
        </h2>
        <HuntMenu hunt={hunt} {...actions} />
      </div>
      <div className="papers">
        {hunt.papers.map((p, i) =>
          p.state === "suspect" ? (
            <button
              key={p.id}
              type="button"
              className={`paper hit ${p.verdict === "misread" ? "out" : ""}`}
              style={friendColor(p.name)}
              aria-label={p.name}
              title={p.name}
              aria-pressed={shown === p}
              onClick={() => setOpen(p.id)}
            />
          ) : (
            <i
              key={p.id}
              title={p.title}
              className={`paper ${p.state === "read" ? "read" : p.state === "unreadable" ? "skipped" : reading.has(p.id) ? "now" : ""}`}
              style={{ "--i": i % 8 } as CSSProperties}
            />
          ),
        )}
        {!hunt.papers.length && Array.from({ length: hunt.size }, (_, i) => <i key={i} className="paper" />)}
      </div>
      <p className="legend mt-3">
        <span>
          <i className="key paper read" />
          Read, nothing found
        </span>
        <span>
          <i className="key paper now" />
          Reading now
        </span>
        <span>
          <i className="key paper" />
          Not yet
        </span>
        {hunt.papers.some((p) => p.state === "unreadable") && (
          <span>
            <i className="key paper skipped" />
            Couldn't read it
          </span>
        )}
        <Spent hunt={hunt} />
      </p>
      {shown ? (
        <p className="why-care">
          <strong>{shown.name}.</strong> {shown.why || "A second agent is checking whether this is really a mistake."} <Source url={shown.url} onOpen={actions.onOpen} />
        </p>
      ) : (
        <p className="muted mt-3">Papers that look wrong light up here.</p>
      )}
      <div className="suspects">
        {suspects.map((p) => {
          const dive = dives.find((d) => d.from === p.id);
          let action: ReactNode = (
            <button type="button" className="btn" disabled={p.verdict !== "holds_up"} onClick={() => onDig(p.id)}>
              {hunt.shares ? "Dig in" : `Dig in, ${compactTokens(PROMOTED)}`}
            </button>
          );
          if (dive) {
            action = (
              <button type="button" className="btn" onClick={() => onPick(dive.id)}>
                {dive.end ? ENDINGS[dive.end] : dive.todo ? "Running" : "Needs you"}
              </button>
            );
          }
          return (
            <div key={p.id} className={`suspect ${shown === p ? "open" : ""}`} style={friendColor(p.name)}>
              <button type="button" className="cover" onClick={() => setOpen(p.id)}>
                <i className={`paper hit ${p.verdict === "misread" ? "out" : ""}`} />
                {p.name}
              </button>
              <span className="truncate" title={p.finding}>
                {p.finding}
              </span>
              <span className="muted">{p.verdict === "holds_up" ? "Holds up" : p.verdict === "misread" ? "Misread" : "Being rechecked"}</span>
              {action}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function Looking({ hunt, ...actions }: { hunt: Hunt } & HuntActions) {
  return (
    <section className="tile proposals">
      <div className="head">
        <h2>
          Proposals
          <span className="muted ml-2 font-normal">{phaseOf(hunt) === "looking" ? "Looking for problems" : "Waiting for you"}</span>
        </h2>
        <HuntMenu hunt={hunt} {...actions} />
      </div>
      <div className="cards">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Ghost key={i} i={i} />
        ))}
      </div>
      <p className="muted mt-3">Cards show up here once a scout has found problems and three others have guessed the odds.</p>
      <p className="legend mt-3">
        <Spent hunt={hunt} />
      </p>
    </section>
  );
}
