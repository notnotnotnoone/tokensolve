// One problem at a time. The proposals board comes next.
import { useEffect, useState, type CSSProperties } from "react";
import { Plus } from "lucide-react";
import type { Dive } from "../backend/types.ts";
import { HistoryTile, LiveTile, NeedsTile, ProblemTile } from "./components/Tiles";
import { Options } from "./components/ui";
import type { AppState, Commands } from "./lib/api";
import { phaseText } from "./lib/words";

const MIN = 1;
const MAX = 64;

function NewProblem({ problem, onLaunch }: { problem: string | null; onLaunch: (input: Commands["launch"]) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [ask, setAsk] = useState("");
  const [kind, setKind] = useState<Dive["kind"]>("full");
  const [millions, setMillions] = useState(8);
  const [busy, setBusy] = useState(false);
  const at = Math.log(millions / MIN) / Math.log(MAX / MIN);
  const ready = Boolean(name.trim() && ask.trim()) && !problem && !busy;
  return (
    <form
      className="tile proposals new-problem"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        setBusy(true);
        void onLaunch({ name: name.trim(), ask: ask.trim(), kind, budget: millions * 1_000_000 }).then((ok) => !ok && setBusy(false));
      }}
    >
      <div className="head">
        <h2>New problem</h2>
      </div>
      <label className="label" htmlFor="name">
        Name
      </label>
      <input id="name" className="field" maxLength={60} placeholder="Odd sums" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="label" htmlFor="ask">
        What should it prove?
      </label>
      <textarea id="ask" className="field ask-field" placeholder="Paste the problem, or describe it in your own words. Links are fine." value={ask} onChange={(e) => setAsk(e.target.value)} />
      <span className="label">What would this be?</span>
      <Options
        label="What would this be?"
        value={kind}
        onChange={setKind}
        options={[
          { value: "full", label: "A full solve" },
          { value: "partial", label: "A partial step" },
        ]}
      />
      {problem && (
        <p className="blocked" role="alert">
          {problem}
        </p>
      )}
      <div className="spend">
        <div className="grow">
          <div className="line">
            <label htmlFor="budget" style={{ fontWeight: 550 }}>
              Budget
            </label>
            <span className="fig">{millions}M tokens</span>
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
              onChange={(e) => setMillions(Math.round(MIN * (MAX / MIN) ** (Number(e.target.value) / 100)))}
            />
          </div>
        </div>
        <button type="submit" className="btn solid launch" disabled={!ready}>
          Launch
        </button>
      </div>
    </form>
  );
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.harness.onState(setState);
    void window.harness.invoke("state").then((reply) => {
      if (!reply.ok) return setError(reply.error);
      setState(reply.state);
      setPicked(reply.state.dives.find((d) => !d.end)?.id ?? null);
    });
  }, []);

  async function call<K extends keyof Commands>(command: K, args: Commands[K]) {
    const reply = await window.harness.invoke(command, args);
    setError(reply.ok ? null : reply.error);
    if (reply.ok) setState(reply.state);
    return reply;
  }

  if (!state) return error ? <p className="p-6">{error}</p> : null;
  const open = state.dives.filter((d) => !d.end).sort((a, b) => a.createdAt - b.createdAt);
  const history = state.dives.filter((d) => d.end).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
  const dive = state.dives.find((d) => d.id === picked) ?? null;
  const waiting = (d: Dive) => d.phase === "parked" || d.phase === "needs_you";
  const needs = dive && waiting(dive) ? dive : (open.find(waiting) ?? null);

  return (
    <div className="app">
      <header className="bar">
        <h1>Math Harness</h1>
        {state.demo && <span className="bar-note">Demo with pretend agents</span>}
      </header>

      <nav className="hunts" aria-label="Problems">
        {open.map((d) => (
          <button key={d.id} type="button" aria-current={d === dive} onClick={() => setPicked(d.id)}>
            <strong>{d.name}</strong>
            <span>{d.waitingOn ?? phaseText(d)}</span>
            {waiting(d) && <em>Needs you</em>}
          </button>
        ))}
        <button type="button" className="new" aria-current={!dive} onClick={() => setPicked(null)}>
          <Plus size={16} aria-hidden="true" />
          New problem
        </button>
      </nav>

      <main className="scroll">
        <div className="board hunt-board">
          {dive ? (
            <ProblemTile key={dive.id} dive={dive} onOpen={(url) => void call("open", { url })} />
          ) : (
            <NewProblem
              problem={state.problem}
              onLaunch={async (input) => {
                const reply = await call("launch", input);
                if (reply.ok && reply.id) setPicked(reply.id);
                return reply.ok;
              }}
            />
          )}
          <LiveTile dive={dive ?? open.find((d) => d.todo) ?? null} onStop={() => void call("stop", { id: (dive ?? open.find((d) => d.todo))!.id })} />
          <NeedsTile
            dive={needs}
            onFund={(tokens) => void call("fund", { id: needs!.id, tokens })}
            onBury={() => void call("bury", { id: needs!.id })}
            onRetry={() => void call("retry", { id: needs!.id })}
          />
          <HistoryTile history={history} onPick={setPicked} />
        </div>
      </main>

      <div role="status" aria-live="polite">
        {error && (
          <div className="toast">
            <span>{error}</span>
            <button type="button" className="btn" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
