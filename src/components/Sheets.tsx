// TokenShare's sheets: starting a hunt, getting credit, your wins, and settings.
import { Fragment, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { StartHunt } from "../../backend/hunt.ts";
import { spread } from "../../backend/odds.ts";
import {
  EFFORT_NAMES,
  LEVELS,
  allModels,
  MODES,
  PROVIDERS,
  PROVIDER_NAMES,
  type Provider,
  effortsFor,
  findModel,
  resolveEffort,
  type Effort,
  type Mode,
  type Pick,
} from "../../backend/models.ts";
import type { FlexrouterInfo } from "../../backend/flexrouter.ts";
import type { BorrowEntry } from "../../backend/tokenshare.ts";
import { ROLES, type AnyRole, type Dive, type Launch } from "../../backend/types.ts";
import type { AppState } from "../lib/api";
import { compactTokens } from "../lib/model";
import { hostOf } from "../lib/words";
import { AimSlider, BudgetSlider, ShareSliders, useShares, type Money } from "./Budget";
import { ModelStats, ModelTable } from "../../model-kit/ui/Models";
import { Plans } from "../../model-kit/ui/Plans";
import { Options, Sheet } from "./ui";

type Kind = "solve" | "papers" | "own";
/** Who a search sends, by what it's doing. */
const HUNT_JOBS: Record<"solve" | "sweep" | "deep", AnyRole[]> = { solve: ["scout", "guesser"], sweep: ["field", "reader", "rechecker"], deep: ["field", "reader", "rechecker"] };
export type Start = { hunt: StartHunt & { projectos?: boolean; coma?: boolean; borrow?: string; workers?: string } } | { own: Launch & { projectos?: boolean; coma?: boolean; borrow?: string; workers?: string } };

const ABOUT: Record<Kind, string> = {
  solve: "Agents look for unsolved problems that are worth your tokens, and check what people already tried.",
  papers: "Agents look through recent papers for claims that might be wrong.",
  own: "Already have a problem? It goes straight to the agents.",
};

export function HuntForm({ problem, money, onStart, onCancel, projectos, coma, borrow = [], flexrouter = null }: { problem: string | null; money: Money; onStart: (start: Start) => Promise<boolean>; onCancel?: () => void; projectos?: boolean; coma?: boolean; borrow?: BorrowEntry[]; flexrouter?: FlexrouterInfo | null }) {
  const [kind, setKind] = useState<Kind>("solve");
  // Shown only when `hos` is installed, set up, and the ProjectOS server answers.
  const [report, setReport] = useState(false);
  // Shown only when the `coma` command is on PATH.
  const [keepAwake, setKeepAwake] = useState(false);
  // Only the TokenShare entries T3 Code really has ("Squad's Claude Code"); "" means use my own plans.
  const [borrowId, setBorrowId] = useState("");
  // Only the buckets flexrouter advertises and T3 Code runs through `flexrouter acp`; "" means the usual picks.
  const [workerBucket, setWorkerBucket] = useState("");
  const buckets = flexrouter?.available ? flexrouter.buckets : [];
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [how, setHow] = useState<"sweep" | "deep">("sweep");
  const [aim, setAim] = useState(1);
  const [size, setSize] = useState(40);
  const [promote, setPromote] = useState(0);
  const [part, setPart] = useState<"full" | "partial">("full");
  const [millions, setMillions] = useState(4);
  const [busy, setBusy] = useState(false);
  const own = kind === "own";
  const sweep = kind === "papers" && how === "sweep";
  // A sweep that digs in by itself also needs models for the digging.
  const sharing = useShares(money, own ? ROLES : [...HUNT_JOBS[kind === "solve" ? "solve" : how], ...(sweep && promote ? ROLES : [])]);
  const ready = !problem && !busy && (!own || Boolean(name.trim() && text.trim())) && (!sharing || sharing.ready);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        setBusy(true);
        const budget = millions * 1_000_000;
        const toProjectos = report && projectos ? { projectos: true } : {};
        const withComa = keepAwake && coma ? { coma: true } : {};
        const borrowing = borrowId && borrow.some((entry) => entry.id === borrowId) ? { borrow: borrowId } : {};
        const workers = workerBucket && buckets.includes(workerBucket) ? { workers: workerBucket } : {};
        const start: Start = own
          ? { own: { name: name.trim(), ask: text.trim(), kind: part, budget, ...(sharing && { budget: sharing.split(1).tokens, shares: sharing.split(1).shares }), ...toProjectos, ...withComa, ...borrowing, ...workers } }
          : { hunt: { ask: text, kind: kind === "solve" ? "solve" : how, aim: kind === "solve" ? aim : undefined, size, promote: sweep ? promote * 1_000_000 : 0, budget, ...(sharing && { budget: sharing.split(1).tokens, shares: sharing.split(1).shares }), ...toProjectos, ...withComa, ...borrowing, ...workers } };
        void onStart(start).then((ok) => !ok && setBusy(false));
      }}
    >
      <Options
        label="Kind of hunt"
        value={kind}
        onChange={(value) => {
          setKind(value);
          setMillions(value === "solve" ? 4 : 8);
        }}
        options={[
          { value: "solve", label: "Solve problems" },
          { value: "papers", label: "Disprove papers" },
          { value: "own", label: "I have one" },
        ]}
      />
      <p className="mt-3">{ABOUT[kind]}</p>
      {own && (
        <>
          <label className="label" htmlFor="name">
            Name
          </label>
          <input id="name" className="field" maxLength={60} placeholder="Grid coloring" value={name} onChange={(event) => setName(event.target.value)} />
        </>
      )}
      <label className="label" htmlFor="ask">
        {own ? "What should it prove?" : "What are you after?"}
      </label>
      <textarea
        id="ask"
        className="field ask-field"
        data-first
        placeholder={own ? "Paste the problem or a link to it" : kind === "papers" ? "Recent geometry papers" : "Something in graph theory, or leave this empty"}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {kind === "solve" && <AimSlider aim={aim} onChange={setAim} />}
      {own && (
        <>
          <span className="label">What would this be?</span>
          <Options
            label="What would this be?"
            value={part}
            onChange={setPart}
            options={[
              { value: "full", label: "A full solve" },
              { value: "partial", label: "A partial step" },
            ]}
          />
        </>
      )}
      {kind === "papers" && (
        <>
          <span className="label">How?</span>
          <Options
            label="How?"
            value={how}
            onChange={setHow}
            options={[
              { value: "sweep", label: "Sweep many" },
              { value: "deep", label: "Dig into a few" },
            ]}
          />
          <p className="muted mt-2 text-[13px]">
            {sweep ? "Cheaper agents test lots of papers, and a second agent double-checks anything that looks wrong." : "You get a short list with odds, and pick which ones to launch."}
          </p>
        </>
      )}
      {sweep && (
        <>
          <span className="label">Papers</span>
          <Options label="Papers" value={size} onChange={setSize} options={[20, 40, 80, 160].map((n) => ({ value: n, label: String(n) }))} />
          <span className="label">Dig into suspects by itself</span>
          <Options label="Dig into suspects by itself" value={promote} onChange={setPromote} options={[0, 4, 8, 16].map((n) => ({ value: n, label: n ? `Up to ${sharing ? n / 4 : `${n}M`}` : "Ask me" }))} />
          {sharing && promote > 0 && <p className="muted mt-2 text-[13px]">Each one takes a quarter as much again as the search.</p>}
        </>
      )}
      <div className="mt-4">
        {sharing ? <ShareSliders id="search-budget" shares={sharing} /> : <BudgetSlider id="search-budget" label={own ? "Budget" : "Budget for the search"} millions={millions} onChange={setMillions} />}
      </div>
      <Plans />
      {borrow.length > 0 && (
        <>
          <label className="label" htmlFor="borrow-quota">
            Borrow quota from TokenShare
          </label>
          <select id="borrow-quota" className="field" value={borrowId} onChange={(event) => setBorrowId(event.target.value)}>
            <option value="">Off: use my own plans</option>
            {borrow.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
          {borrowId && (
            <p className="muted mt-2 text-[13px]">
              Every agent in this {own ? "problem" : "search"} runs on {borrow.find((entry) => entry.id === borrowId)?.name}. Those turns run on the lender's computer on their plan, the way TokenShare works, and the cost goes on their share.
            </p>
          )}
        </>
      )}
      {buckets.length > 0 && (
        <>
          <label className="label" htmlFor="worker-bucket">
            Workers on flexrouter
          </label>
          <select id="worker-bucket" className="field" value={workerBucket} onChange={(event) => setWorkerBucket(event.target.value)}>
            <option value="">Off: usual model picks</option>
            {buckets.map((bucket) => (
              <option key={bucket} value={bucket}>
                {bucket}
              </option>
            ))}
          </select>
          {workerBucket && (
            <p className="muted mt-2 text-[13px]">
              The low-priority jobs — translator, writer, scouts, readers, guessers, fields — run on the flexrouter bucket “{workerBucket}” through T3 Code and its free-tier quota. The Lead, Oracle, Referee and Rechecker stay on your strongest plans. Flexrouter picks the model inside the bucket and fails over when one is busy.
            </p>
          )}
        </>
      )}
      {projectos && (
        <label className="check">
          <input type="checkbox" checked={report} onChange={(event) => setReport(event.target.checked)} />
          <span>
            Report progress to ProjectOS
            <span className="muted block text-[13px]">
              Makes a box for this {own ? "problem" : "search"} with <code>hos add</code> and adds a <code>hos update</code> line to each agent's prompt. When a proof is solved, the box is marked done.
            </span>
          </span>
        </label>
      )}
      {coma && (
        <label className="check">
          <input type="checkbox" checked={keepAwake} onChange={(event) => setKeepAwake(event.target.checked)} />
          <span>
            Keep awake with coma
            <span className="muted block text-[13px]">Turns coma Auto on and opens coma, so a closed lid on battery keeps the dive going.</span>
          </span>
        </label>
      )}
      {problem && (
        <p className="blocked" role="alert">
          {problem}
        </p>
      )}
      <div className="actions">
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn solid" disabled={!ready}>
          {own ? "Launch" : "Start"} with {sharing ? sharing.text : `${millions + (sweep ? promote : 0)}M`}
        </button>
      </div>
    </form>
  );
}

export function HuntSheet({ problem, money, onStart, onClose, projectos, coma, borrow, flexrouter }: { problem: string | null; money: Money; onStart: (start: Start) => Promise<boolean>; onClose: () => void; projectos?: boolean; coma?: boolean; borrow?: BorrowEntry[]; flexrouter?: FlexrouterInfo | null }) {
  return (
    <Sheet title="New hunt" small onClose={onClose}>
      <h2>New hunt</h2>
      <HuntForm problem={problem} money={money} onStart={onStart} onCancel={onClose} projectos={projectos} coma={coma} borrow={borrow} flexrouter={flexrouter} />
    </Sheet>
  );
}

interface CreditProps {
  dive: Dive;
  name: string;
  onOpen: (url: string) => void;
  onFiles: () => void;
  onPublish: () => Promise<boolean>;
  onClose: () => void;
}

export function CreditSheet({ dive, name, onOpen, onFiles, onPublish, onClose }: CreditProps) {
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const credit = dive.credit!;
  const message = [
    credit.message,
    "How it was made: AI agents found and wrote this proof. I chose the problem and ran the agents. Lean checked the proof by computer.",
    credit.published && `Files: ${credit.published}`,
    name,
  ]
    .filter(Boolean)
    .join("\n\n");
  return (
    <Sheet title="Get credit" locked={busy} onClose={onClose}>
      <h2>{credit.title}</h2>
      {credit.already && (
        <p className="blocked" role="alert">
          Someone may have got there first: {credit.already}
        </p>
      )}
      <p className="credit-text">{credit.explain}</p>

      <h3>1. Put it on your GitHub</h3>
      {credit.published ? (
        <p>
          It's public now.{" "}
          <button type="button" className="source-link" onClick={() => onOpen(credit.published!)}>
            See it
            <ExternalLink size={13} aria-hidden="true" />
          </button>
        </p>
      ) : (
        <>
          <p>This shows the date you had it and gives people the files to check. It goes in a public repo called math-results, where anyone can see it.</p>
          <div className="row-actions">
            <button type="button" className="btn" onClick={onFiles}>
              Look at the files first
            </button>
            <button
              type="button"
              className="btn solid"
              disabled={busy}
              onClick={() => {
                if (!asking) return setAsking(true);
                setBusy(true);
                void onPublish().then(() => {
                  setBusy(false);
                  setAsking(false);
                });
              }}
            >
              {busy ? "Publishing" : asking ? "Yes, make it public" : "Publish"}
            </button>
          </div>
        </>
      )}

      <h3>2. Send it</h3>
      <p>{credit.where}</p>
      <pre className="message-box">{message}</pre>
      {!name && <p className="muted mt-2 text-[13px]">Add your name in Settings so it's on your results.</p>}
      <div className="row-actions">
        <button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(message).then(() => setCopied(true))}>
          {copied ? "Copied" : "Copy message"}
        </button>
        <button type="button" className="btn solid" onClick={() => onOpen(credit.url)}>
          Open {hostOf(credit.url)}
        </button>
      </div>
      <p className="muted mt-3 text-[13px]">Nothing is sent for you. Read the message first, and only send what you'd stand behind.</p>
    </Sheet>
  );
}

export function WinsSheet({ dives, onPick, onClose }: { dives: Dive[]; onPick: (id: string) => void; onClose: () => void }) {
  const wins = dives.filter((d) => d.end === "solved");
  const guessed = dives.filter((d) => d.end && d.guesses.length);
  const expected = guessed.reduce((sum, d) => sum + spread(d.guesses, d.budget / 1_000_000).solve, 0);
  return (
    <Sheet title="Your wins" onClose={onClose}>
      <h2>Your wins</h2>
      {!wins.length && <p className="muted">Nothing yet. Every solved problem shows up here in one plain sentence.</p>}
      <ol className="win-list">
        {wins.map((d) => (
          <li key={d.id}>
            <button type="button" className="win-name" onClick={() => onPick(d.id)}>
              {d.name}
            </button>
            <p>{d.summary}</p>
            <p className="muted text-[13px]">
              {compactTokens(d.spent)} tokens, {new Date(d.endedAt ?? d.createdAt).toLocaleDateString()}
              {d.credit?.published ? ", on your GitHub" : ""}
            </p>
          </li>
        ))}
      </ol>
      {guessed.length > 0 && (
        <p className="muted mt-3 text-[13px]">
          How good are the odds? Across {guessed.length} finished {guessed.length === 1 ? "problem" : "problems"}, the scouts expected about {expected.toFixed(1)} solved. The real number is{" "}
          {guessed.filter((d) => d.end === "solved").length}.
        </p>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </Sheet>
  );
}

const MODE_NAMES: Record<Mode, string> = { auto: "Auto", light: "Light", balanced: "Balanced", strongest: "Strongest", own: "My own" };
const MODE_ABOUT: Record<Mode, string> = {
  auto: "Picks the cheapest model that's smart enough for each job, from the plans you give a share of. It moves up after a failed try.",
  light: "Makes tokens go furthest. The judges stay on Opus.",
  balanced: "Strong where it counts, cheaper for the simple jobs.",
  strongest: "The best model for the hard jobs. It uses up your plan the fastest.",
  own: "Pick the model and effort for each job.",
};
const JOBS: [AnyRole, string][] = [
  ["lead", "Works on the proof"],
  ["oracle", "Helps when it's stuck"],
  ["referee", "Judges the result"],
  ["translator", "Writes problems in Lean"],
  ["writer", "Writes up wins"],
  ["scout", "Finds problems"],
  ["guesser", "Guesses the odds"],
  ["field", "Picks papers"],
  ["reader", "Reads papers"],
  ["rechecker", "Double-checks suspects"],
];

export function SettingsSheet({ settings, onSave, onClose }: { settings: AppState["settings"]; onSave: (settings: AppState["settings"]) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState(settings.name);
  const [mode, setMode] = useState(settings.mode);
  const [own, setOwn] = useState(settings.models);
  const picks = mode === "own" ? own : mode === "auto" ? null : LEVELS[mode];
  /** Changing one row of a ready-made set turns it into your own, starting from that set. */
  const change = (role: AnyRole, over: Partial<Pick>) => {
    if (!picks) return;
    setOwn({ ...picks, [role]: { ...picks[role], ...over } });
    setMode("own");
  };
  return (
    <Sheet title="Settings" small onClose={onClose}>
      <h2>Settings</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSave({ name, mode, models: own }).then((ok) => ok && onClose());
        }}
      >
        <label className="label" htmlFor="your-name">
          Your name on results
        </label>
        <input id="your-name" className="field" data-first maxLength={80} placeholder="How you want to be credited" value={name} onChange={(event) => setName(event.target.value)} />
        <h3>Models</h3>
        <Options label="Models" value={mode} onChange={setMode} options={MODES.map((value) => ({ value, label: MODE_NAMES[value] }))} />
        <p className="muted mt-2 text-[13px]">{MODE_ABOUT[mode]}</p>
        {picks && (
          <div className="model-rows">
            {JOBS.map(([role, label]) => {
              const { provider, model, effort } = picks[role];
              const efforts = effortsFor(model, provider);
              return (
                <Fragment key={role}>
                  <div>
                    <span>{label}</span>
                    <select
                      aria-label={`${label}: model`}
                      value={`${provider}|${model}`}
                      onChange={(event) => {
                        const [from, next] = event.target.value.split("|") as [Provider, string];
                        change(role, { provider: from, model: next, effort: resolveEffort(next, effort, from) });
                      }}
                    >
                      {!findModel(model, provider) && <option value={`${provider}|${model}`}>{model}</option>}
                      {PROVIDERS.map((from) => (
                        <optgroup key={from} label={PROVIDER_NAMES[from]}>
                          {allModels()
                            .filter((m) => m.provider === from)
                            .map((m) => (
                              <option key={m.id} value={`${from}|${m.id}`}>
                                {m.name}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                    <select aria-label={`${label}: effort`} disabled={!efforts.length} value={resolveEffort(model, effort, provider)} onChange={(event) => change(role, { effort: event.target.value as Effort })}>
                      {!efforts.length && <option value={effort}>Standard</option>}
                      {efforts.map((value) => (
                        <option key={value} value={value}>
                          {EFFORT_NAMES[value]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <ModelStats pick={picks[role]} />
                </Fragment>
              );
            })}
          </div>
        )}
        <ModelTable />
        <p className="muted mt-3 text-[13px]">Changes apply from each agent's next shift.</p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn solid">
            Save
          </button>
        </div>
      </form>
    </Sheet>
  );
}
