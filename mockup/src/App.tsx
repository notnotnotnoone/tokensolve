// Mockup on TokenShare's frontend. Sample data only: nothing here starts an agent.
import { useRef, useState } from "react";
import { Plus, Settings } from "lucide-react";
import { Looking, PaperSweep, Proposals } from "./components/Proposals";
import { HuntSheet } from "./components/Sheets";
import { HistoryTile, LiveTile, NeedsTile } from "./components/Tiles";
import { MILLIONS_PER_HOUR } from "./lib/model";
import { HISTORY, HUNTS, type Hunt, type Past, type Run } from "./lib/sample";

function statusOf(hunt: Hunt): string {
  if (hunt.kind === "looking") return "Just started looking";
  const parts = [hunt.papers ? `${hunt.papers.read} of ${hunt.papers.total} papers` : `${hunt.problems.length} proposals`];
  if (hunt.running.length) parts.push(`${hunt.running.length} running`);
  return parts.join(", ");
}

const fresh = (run: Pick<Run, "id" | "name" | "now" | "budget" | "hours"> & Partial<Run>): Run => ({
  pieces: null,
  ideas: [{ text: "Read what others tried" }],
  lifeline: "Unused",
  used: 0,
  startedAgo: 0,
  ...run,
});

export default function App() {
  const [opened] = useState(() => Date.now());
  const [hunts, setHunts] = useState(HUNTS);
  const [history, setHistory] = useState(HISTORY);
  const [huntId, setHuntId] = useState(HUNTS[0].id);
  const [focus, setFocus] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<number>(undefined);
  const hunt = hunts.find((h) => h.id === huntId) ?? hunts[0];

  function say(text: string) {
    setNotice(text);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(null), 4500);
  }
  const change = (next: Partial<Hunt>) => setHunts((all) => all.map((h) => (h.id === hunt.id ? { ...h, ...next } : h)));
  const finish = (past: Past) => setHistory((all) => [past, ...all]);
  function launch(runs: Run[], next: Partial<Hunt> = {}) {
    change({ ...next, running: [...runs, ...hunt.running] });
    setFocus(runs[0].id);
  }

  function answer(fund: boolean) {
    const parked = hunt.parked;
    if (!parked) return;
    const { name, done, total, more } = parked;
    if (fund) {
      const run = fresh({
        id: "parked",
        name,
        now: "Picking up where it stopped.",
        pieces: { done, total },
        ideas: [{ text: "Finish the last piece" }],
        budget: more,
        hours: more / 1_000_000 / MILLIONS_PER_HOUR,
      });
      launch([run], { parked: null });
    } else {
      change({ parked: null });
      finish({ name, end: "Out of time", note: `Buried by you. ${done} of ${total} pieces saved.`, tokens: 8_000_000 });
    }
  }

  return (
    <div className="app">
      <header className="bar">
        <h1>Math Harness</h1>
        <span className="bar-note">Sample data</span>
        <button type="button" className="btn icon" aria-label="Settings" title="Settings" onClick={() => say("Settings aren't part of this mockup.")}>
          <Settings size={16} aria-hidden="true" />
        </button>
      </header>

      <nav className="hunts" aria-label="Hunts">
        {hunts.map((h) => (
          <button key={h.id} type="button" aria-current={h === hunt} onClick={() => setHuntId(h.id)}>
            <strong>{h.name}</strong>
            <span>{statusOf(h)}</span>
            {h.parked && <em>Needs you</em>}
          </button>
        ))}
        <button type="button" className="new" onClick={() => setAsking(true)}>
          <Plus size={16} aria-hidden="true" />
          New hunt
        </button>
      </nav>

      <main className="scroll">
        <div className="board hunt-board">
          {hunt.papers ? (
            <PaperSweep
              key={hunt.id}
              papers={hunt.papers}
              running={hunt.running.map((r) => r.id)}
              onPromote={(s) => launch([fresh({ id: s.id, name: s.name, now: "Rereading the paper first.", budget: 4_000_000, hours: 3 })])}
            />
          ) : hunt.kind === "looking" ? (
            <Looking name={hunt.name} />
          ) : (
            <Proposals
              key={hunt.id}
              hunt={hunt}
              onLaunch={(picked, millions) =>
                launch(
                  picked.map((p) => fresh({ id: p.id, name: p.name, now: "Reading what others tried first.", budget: millions * 1_000_000, hours: millions / MILLIONS_PER_HOUR })),
                  { problems: hunt.problems.filter((p) => !picked.includes(p)) },
                )
              }
            />
          )}
          <LiveTile
            running={hunt.running}
            focus={focus}
            opened={opened}
            onFocus={setFocus}
            onStop={(run) => {
              change({ running: hunt.running.filter((r) => r !== run) });
              finish({ name: run.name, end: "Out of time", note: "Stopped by you. Its notes are saved.", tokens: run.used });
            }}
          />
          <NeedsTile parked={hunt.parked} onAnswer={answer} />
          <HistoryTile history={history} />
        </div>
      </main>

      {asking && (
        <HuntSheet
          onClose={() => setAsking(false)}
          onStart={(text, sweep) => {
            const id = `new-${hunts.length}`;
            const papers = sweep ? { total: 300, read: 0, suspects: [] } : undefined;
            setHunts((all) => [...all, { id, name: text.trim() || "Anything good", kind: sweep ? "papers" : "looking", problems: [], papers, running: [], parked: null }]);
            setHuntId(id);
            setAsking(false);
            say("In the real app, this starts a thread in T3 Code.");
          }}
        />
      )}
      <div role="status" aria-live="polite">
        {notice && (
          <div className="toast">
            <span>{notice}</span>
            <button type="button" className="btn" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
