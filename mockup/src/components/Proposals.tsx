// The big box: everything a hunt found, one budget, one launch button.
import { useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { Check } from "lucide-react";
import { friendColor, hoursFor, oddsAt, solveChance, type Problem } from "../lib/model";
import type { Hunt, Suspect } from "../lib/sample";
import { Options } from "./ui";

const MIN = 2;
const MAX = 64;
const STEPS = 32;

/** Where a budget sits on the slider and on every graph, 0 to 1. */
const along = (millions: number) => Math.log(millions / MIN) / Math.log(MAX / MIN);
const budgetAt = (part: number) => MIN * (MAX / MIN) ** part;

/** Chance of a solve against budget. The band is the error margin, and the bricks are the hard wall it can't pass. */
function OddsGraph({ problem, millions }: { problem: Problem; millions: number }) {
  const line = (cost: number) => Array.from({ length: STEPS + 1 }, (_, i) => `${(i / STEPS) * 100},${100 - solveChance(problem, budgetAt(i / STEPS), cost) * 100}`);
  const spot = { "--x": `${along(millions) * 100}%`, "--y": `${solveChance(problem, millions) * 100}%`, "--wall": `${problem.wall * 100}%` } as CSSProperties;
  return (
    <span className="graph" style={spot} aria-hidden="true">
      <b />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <polygon points={[...line(1 / problem.spread), ...line(problem.spread).reverse()].join(" ")} />
        <polyline points={line(1).join(" ")} />
      </svg>
      <i className="at" />
      <i className="dot" />
    </span>
  );
}

type Sort = "odds" | "tries" | "full";

export function Proposals({ hunt, onLaunch }: { hunt: Hunt; onLaunch: (picked: Problem[], millions: number) => void }) {
  const [millions, setMillions] = useState(8);
  /** Cards only change places once you let go of the slider. */
  const [settled, setSettled] = useState(8);
  const [sort, setSort] = useState<Sort>("odds");
  const [picked, setPicked] = useState<string[]>([]);
  const moving = useRef(false);

  const order = [...hunt.problems].sort((a, b) => {
    if (sort === "tries") return a.tries - b.tries;
    const kind = sort === "full" ? Number(b.kind === "Full solve") - Number(a.kind === "Full solve") : 0;
    return kind || oddsAt(b, settled).solve - oddsAt(a, settled).solve;
  });
  const chosen = hunt.problems.filter((p) => picked.includes(p.id));
  const at = along(millions);

  function rearrange(change: () => void) {
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches || moving.current) return change();
    moving.current = true;
    void document.startViewTransition(() => flushSync(change)).finished.finally(() => (moving.current = false));
  }
  const settle = () => {
    if (millions !== settled) rearrange(() => setSettled(millions));
  };

  return (
    <section className="tile proposals">
      <div className="head">
        <h2>
          Proposals
          <span className="muted ml-2 font-normal">{hunt.problems.length} worth trying</span>
        </h2>
        <Options<Sort>
          className="seg -my-1 -mr-1"
          label="Sort proposals by"
          value={sort}
          onChange={(value) => rearrange(() => setSort(value))}
          options={[
            { value: "odds", label: "Best odds" },
            { value: "tries", label: "Least tried" },
            { value: "full", label: "Full solves first" },
          ]}
        />
      </div>

      <div className="cards">
        {order.map((p) => {
          const odds = oddsAt(p, millions);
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
              <OddsGraph problem={p} millions={millions} />
              <span className="graph-axis muted">
                <span>{MIN}M</span>
                <span>{MAX}M tokens</span>
              </span>
              <span className="proposal-foot">
                <span>{p.kind}</span>
                <span className="muted">{p.tries ? `${p.tries} failed ${p.tries === 1 ? "try" : "tries"}` : "Nobody has tried"}</span>
              </span>
            </button>
          );
        })}
      </div>

      <p className="legend mt-3">
        <span>
          <i className="key line-key" />
          Chance of solving it
        </span>
        <span>
          <i className="key band-key" />
          Error margin
        </span>
        <span>
          <i className="key brick-key" />
          Hard wall
        </span>
      </p>

      <div className="spend">
        <div className="grow">
          <div className="line">
            <label htmlFor="budget" style={{ fontWeight: 550 }}>
              Budget for each
            </label>
            <span className="fig">
              {millions}M tokens, about {hoursFor(millions)}
            </span>
          </div>
          <div className="percent solo" style={{ "--a": "var(--you)", "--b": "var(--you-2)" } as CSSProperties}>
            <input
              id="budget"
              type="range"
              min={0}
              max={100}
              value={Math.round(at * 100)}
              style={{ "--p": at } as CSSProperties}
              aria-valuetext={`${millions} million tokens`}
              onChange={(event) => setMillions(Math.round(budgetAt(Number(event.target.value) / 100)))}
              onPointerUp={settle}
              onKeyUp={settle}
            />
          </div>
        </div>
        <button
          type="button"
          className="btn solid launch"
          disabled={!chosen.length}
          onClick={() => {
            setPicked([]);
            onLaunch(chosen, millions);
          }}
        >
          {chosen.length ? `Launch ${chosen.length} for ${chosen.length * millions}M` : "Pick some to launch"}
        </button>
      </div>
    </section>
  );
}

/** One square per paper, so you watch the sweep eat through the pile. */
export function PaperSweep({ papers, onPromote, running }: { papers: NonNullable<Hunt["papers"]>; running: string[]; onPromote: (suspect: Suspect) => void }) {
  const [open, setOpen] = useState(papers.suspects[0]?.id);
  const bySquare = new Map(papers.suspects.map((s) => [s.at, s]));
  return (
    <section className="tile proposals">
      <div className="head">
        <h2>
          Paper sweep
          <span className="muted ml-2 font-normal">
            {papers.read} of {papers.total} read
          </span>
        </h2>
        <span className="muted">One square is one paper</span>
      </div>
      <div className="papers">
        {Array.from({ length: papers.total }, (_, i) => {
          const s = bySquare.get(i);
          if (s) {
            return (
              <button
                key={i}
                type="button"
                className={`paper hit ${s.verdict === "Misread" ? "out" : ""}`}
                style={friendColor(s.name)}
                aria-label={s.name}
                title={s.name}
                aria-pressed={open === s.id}
                onClick={() => setOpen(s.id)}
              />
            );
          }
          return <i key={i} className={`paper ${i < papers.read ? "read" : i < papers.read + 8 ? "now" : ""}`} style={{ "--i": i % 8 } as CSSProperties} />;
        })}
      </div>
      <p className="legend mt-3">
        <span>
          <i className="key paper read" />
          Read, nothing wrong
        </span>
        <span>
          <i className="key paper now" />
          Reading now
        </span>
        <span>
          <i className="key paper" />
          Not yet
        </span>
      </p>
      {!papers.suspects.length && <p className="muted mt-3">Papers that look wrong light up here.</p>}
      <div className="suspects">
        {papers.suspects.map((s) => (
          <div key={s.id} className={`suspect ${open === s.id ? "open" : ""}`} style={friendColor(s.name)}>
            <button type="button" className="cover" onClick={() => setOpen(s.id)}>
              <i className={`paper hit ${s.verdict === "Misread" ? "out" : ""}`} />
              {s.name}
            </button>
            <span className="truncate" title={s.finding}>
              {s.finding}
            </span>
            <span className="muted">{s.verdict}</span>
            {running.includes(s.id) ? (
              <span className="now-tag">Running</span>
            ) : (
              <button type="button" className="btn" disabled={s.verdict === "Misread"} onClick={() => onPromote(s)}>
                Dig deeper
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function Looking({ name }: { name: string }) {
  return (
    <section className="tile proposals">
      <div className="head">
        <h2>
          Proposals
          <span className="muted ml-2 font-normal">Looking into {name}</span>
        </h2>
      </div>
      <div className="cards" aria-hidden="true">
        {[62, 48, 70, 54, 66, 44].map((w, i) => (
          <div key={i} className="proposal ghost-card" style={{ "--w": `${w}%`, "--i": i } as CSSProperties}>
            <i />
            <i />
            <i />
          </div>
        ))}
      </div>
      <p className="muted mt-3">Cards show up here as scouts find problems and check that nobody has solved them already.</p>
    </section>
  );
}
