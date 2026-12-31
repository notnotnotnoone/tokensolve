import { useEffect, useState } from "react";
import { Plus, Settings, Trophy } from "lucide-react";
import { phaseOf, PROMOTED, type Hunt } from "../backend/hunt.ts";
import { setCatalog } from "../backend/models.ts";
import type { Dive } from "../backend/types.ts";
import { Looking, PaperSweep, Proposals, type HuntActions } from "./components/Proposals";
import { CreditSheet, HuntForm, HuntSheet, SettingsSheet, WinsSheet, type Start } from "./components/Sheets";
import { HistoryTile, LiveTile, NeedsTile, ProblemTile, type Need } from "./components/Tiles";
import { PlansContext } from "../model-kit/ui/Plans";
import type { Share } from "../model-kit/core/wallet.ts";
import { moneyOf } from "./components/Budget";
import { Sheet, SheetNoticeContext } from "./components/ui";
import type { AppState, Commands } from "./lib/api";
import { huntNeeds, huntStatus, needsYou } from "./lib/words";

/** The tab for problems you typed in yourself. */
const OWN = "own";
const LAST_SEEN = "tokensolve.last-seen";

function lastSeen(): number {
  try {
    return Number(localStorage.getItem(LAST_SEEN)) || 0;
  } catch {
    return 0;
  }
}

/** What finished since the window was last open. */
function sinceThen(dives: Dive[], then: number, now: number): string | null {
  const ended = dives.filter((d) => d.end && then && (d.endedAt ?? 0) > then && (d.endedAt ?? 0) <= now);
  if (!ended.length) return null;
  const won = ended.filter((d) => d.end === "solved").length;
  const dead = ended.length - won;
  return `Since last time: ${[won && `${won} solved`, dead && `${dead} dead ${dead === 1 ? "end" : "ends"}`].filter(Boolean).join(", ")}`;
}

function needOf(hunt: Hunt): Need[] {
  const why = huntNeeds(hunt);
  if (!why) return [];
  const phase = phaseOf(hunt);
  return [{ hunt, why, can: phase === "parked" ? "fund" : phase === "needs_you" ? "retry" : "answer" }];
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"hunt" | "wins" | "settings" | "credit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened] = useState(() => ({ at: Date.now(), last: lastSeen() }));
  // LynxPace is asked about once: a no is remembered.
  const [lynxDismissed, setLynxDismissed] = useState(() => {
    try {
      return localStorage.getItem("tokensolve.lynxpace-no") === "1";
    } catch {
      return false;
    }
  });
  const [lynxBusy, setLynxBusy] = useState(false);
  // After a yes, don't ask again this session even if the feed is slow to come up.
  const [lynxStarted, setLynxStarted] = useState(false);

  useEffect(() => {
    window.tokensolve.onState(setState);
    void window.tokensolve.invoke("state").then((reply) => (reply.ok ? setState(reply.state) : setError(reply.error)));
    const seen = () => {
      try {
        localStorage.setItem(LAST_SEEN, String(Date.now()));
      } catch {
        /* It just won't say what happened since last time. */
      }
    };
    addEventListener("pagehide", seen);
    return () => removeEventListener("pagehide", seen);
  }, []);

  async function call<K extends keyof Commands>(command: K, args: Commands[K]) {
    const reply = await window.tokensolve.invoke(command, args);
    setError(reply.ok ? null : reply.error);
    if (reply.ok) setState(reply.state);
    return reply;
  }

  if (!state) return error ? <p className="p-6">{error}</p> : null;

  setCatalog(state.catalog);
  const { dives } = state;
  const money = moneyOf(state);
  const hunts = state.hunts.filter((h) => !h.closed);
  const mine = dives.filter((d) => !d.huntId);
  const hunt = hunts.find((h) => h.id === tab) ?? (tab === OWN && mine.length ? null : (hunts[0] ?? null));
  const here = hunt ? dives.filter((d) => d.huntId === hunt.id) : mine;
  const running = here.filter((d) => d.todo).sort((a, b) => a.createdAt - b.createdAt);
  // Your own problems have no cards, so the newest one fills the space.
  const shown = dives.find((d) => d.id === detail) ?? (hunt ? null : (running[0] ?? here.find((d) => !d.end) ?? here[0] ?? null));
  const history = dives.filter((d) => d.end).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
  const waiting = here.filter(needsYou).sort((a, b) => Number(b === shown) - Number(a === shown));
  const needs: Need[] = [...waiting.map((dive) => ({ dive })), ...(hunt ? needOf(hunt) : [])];
  // Shown only when a `lynxpace` command is on PATH, its feed is not answering, and another sheet isn't open.
  const askLynx = !lynxDismissed && !lynxStarted && state.lynx.canStart && !state.lynx.running && !sheet;
  function dismissLynx() {
    setLynxDismissed(true);
    try {
      localStorage.setItem("tokensolve.lynxpace-no", "1");
    } catch {
      /* It just asks again next time. */
    }
  }

  function go(id: string) {
    setTab(id);
    setDetail(null);
  }
  function pick(id: string) {
    setDetail(id);
    if (dives.find((d) => d.id === id)?.todo) setFocus(id);
  }
  async function start(input: Start): Promise<boolean> {
    const reply = "hunt" in input ? await call("startHunt", input.hunt) : await call("launch", input.own);
    if (!reply.ok) return false;
    go("hunt" in input ? reply.id! : OWN);
    if ("own" in input) setDetail(reply.id!);
    setSheet(null);
    return true;
  }
  const open = (url: string) => void call("open", { url });
  const close = () => {
    setSheet(null);
    setError(null);
  };

  let left = (
    <section className="tile proposals first-run">
      <h2>What should it look for?</h2>
      <HuntForm problem={state.problem} money={money} onStart={start} projectos={state.projectos.available} coma={state.coma.available} borrow={state.borrow.entries} flexrouter={state.flexrouter} />
    </section>
  );
  if (shown) {
    left = (
      <ProblemTile key={shown.id} dive={shown} onBack={hunt ? () => setDetail(null) : null} onOpen={open} onWrite={() => void call("writeUp", { id: shown.id })} onCredit={() => setSheet("credit")} />
    );
  } else if (hunt) {
    const { id } = hunt;
    const actions: HuntActions = {
      onMore: () => void call("moreHunt", { id }),
      onStop: () => void call("stopHunt", { id }),
      onClose: () => void call("closeHunt", { id }),
      onOpen: open,
    };
    const launch = async (items: string[], tokens: number, shares?: Share[]) => {
      const reply = await call("launchCards", { id, items, tokens, shares });
      if (reply.ok) setFocus(reply.id ?? null);
      return reply.ok;
    };
    if (hunt.kind === "sweep") left = <PaperSweep key={id} hunt={hunt} dives={here} onDig={(paper) => void launch([paper], PROMOTED)} onPick={pick} {...actions} />;
    else if (!hunt.problems.length && phaseOf(hunt) !== "ready") left = <Looking hunt={hunt} {...actions} />;
    else left = <Proposals key={id} hunt={hunt} launched={new Set(here.map((d) => d.from!))} money={money} onLaunch={launch} {...actions} />;
  }

  return (
    <SheetNoticeContext value={error}>
      <PlansContext value={{ view: state.plans, save: async (next) => (await call("savePlans", next)).ok, Dialog: Sheet }}>
      <div className="app">
        <header className="bar">
          <h1>TokenSolve</h1>
          <span className="bar-note">{state.demo ? "Demo with pretend agents" : sinceThen(dives, opened.last, opened.at)}</span>
          <button type="button" className="btn icon" aria-label="Your wins" title="Your wins" onClick={() => setSheet("wins")}>
            <Trophy size={16} aria-hidden="true" />
          </button>
          <button type="button" className="btn icon" aria-label="Settings" title="Settings" onClick={() => setSheet("settings")}>
            <Settings size={16} aria-hidden="true" />
          </button>
        </header>

        <nav className="hunts" aria-label="Hunts">
          {hunts.map((h) => {
            const its = dives.filter((d) => d.huntId === h.id);
            return (
              <button key={h.id} type="button" aria-current={h === hunt} onClick={() => go(h.id)}>
                <strong>{h.name}</strong>
                <span>{huntStatus(h, its)}</span>
                {(its.some(needsYou) || huntNeeds(h)) && <em>Needs you</em>}
              </button>
            );
          })}
          {mine.length > 0 && (
            <button type="button" aria-current={!hunt} onClick={() => go(OWN)}>
              <strong>Your own</strong>
              <span>
                {mine.length} {mine.length === 1 ? "problem" : "problems"}
                {mine.some((d) => d.todo) && `, ${mine.filter((d) => d.todo).length} running`}
              </span>
              {mine.some(needsYou) && <em>Needs you</em>}
            </button>
          )}
          {(hunts.length > 0 || mine.length > 0) && (
            <button type="button" className="new" onClick={() => setSheet("hunt")}>
              <Plus size={16} aria-hidden="true" />
              New hunt
            </button>
          )}
        </nav>

        <main className="scroll">
          <div className="board hunt-board">
            {left}
            <LiveTile limits={state.limits} running={running} focus={focus} onFocus={setFocus} onStop={(id) => void call("stop", { id })} onPick={pick} etas={state.lynx.etas} allDoneByIso={state.lynx.allDoneByIso} power={state.power} />
            <NeedsTile
              needs={needs}
              onFund={(need, tokens) => void ("dive" in need ? call("fund", { id: need.dive.id, tokens }) : call("fundHunt", { id: need.hunt.id, tokens }))}
              onShare={(id, percent) => void call("addShare", { id, percent })}
              onBury={(dive) => void call("bury", { id: dive.id })}
              onRetry={(need) => void ("dive" in need ? call("retry", { id: need.dive.id }) : call("retryHunt", { id: need.hunt.id }))}
              onOpen={open}
            />
            <HistoryTile history={history} onPick={pick} />
          </div>
        </main>

        {askLynx && (
          <Sheet title="LynxPace" small onClose={dismissLynx}>
            <h2>Start LynxPace?</h2>
            <p>LynxPace is on this computer. It watches the coding agents running here and estimates how long each one has left. Start it to see a time-left line on your running dives.</p>
            <p className="muted mt-2 text-[13px]">Everything stays on this computer. "Not now" is remembered, so TokenSolve won't ask again.</p>
            <div className="actions">
              <button type="button" className="btn" onClick={dismissLynx}>
                Not now
              </button>
              <button
                type="button"
                className="btn solid"
                data-first
                disabled={lynxBusy}
                onClick={() => {
                  setLynxBusy(true);
                  setLynxStarted(true);
                  void call("startLynxpace", undefined).then(() => setLynxBusy(false));
                }}
              >
                {lynxBusy ? "Starting" : "Start LynxPace"}
              </button>
            </div>
          </Sheet>
        )}
        {sheet === "hunt" && <HuntSheet problem={state.problem} money={money} onStart={start} onClose={close} projectos={state.projectos.available} coma={state.coma.available} borrow={state.borrow.entries} flexrouter={state.flexrouter} />}
        {sheet === "settings" && <SettingsSheet settings={state.settings} onSave={async (next) => (await call("saveSettings", next)).ok} onClose={close} />}
        {sheet === "wins" && (
          <WinsSheet
            dives={dives}
            onPick={(id) => {
              pick(id);
              close();
            }}
            onClose={close}
          />
        )}
        {sheet === "credit" && shown?.credit?.state === "ready" && (
          <CreditSheet
            dive={shown}
            name={state.settings.name}
            onOpen={open}
            onFiles={() => void call("showFiles", { id: shown.id })}
            onPublish={async () => (await call("publish", { id: shown.id })).ok}
            onClose={close}
          />
        )}
        <div role="status" aria-live="polite">
          {error && !sheet && (
            <div className="toast">
              <span>{error}</span>
              <button type="button" className="btn" onClick={() => setError(null)}>
                Dismiss
              </button>
            </div>
          )}
        </div>
      </div>
      </PlansContext>
    </SheetNoticeContext>
  );
}
