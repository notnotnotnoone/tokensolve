// Your plans: what each has left, and where you correct it.
import { createContext, useContext, useState, type ComponentType, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { COMPANIES, companyOf, monthlyOf, REPORT_URL, type PlanSettings, type PlanView, type Tool } from "../core/plans.ts";
import { SUBSIDIES, SUBSIDIES_COPIED } from "../core/subsidies.ts";
import { Dialog, type DialogProps } from "./Dialog";
import "./layout.css";

/** `Dialog` is where an app puts its own pop-up, so the editor looks like the rest of it. */
export const PlansContext = createContext<{ view: PlanView | null; save: (settings: PlanSettings) => Promise<boolean>; Dialog?: ComponentType<DialogProps> }>({ view: null, save: async () => false });

const longDay = (date: Date) => date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const copied = new Date(`${SUBSIDIES_COPIED}T00:00`);

/** How old the copied chart is, said plainly. */
function Age() {
  const days = Math.max(0, Math.floor((Date.now() - copied.getTime()) / 864e5));
  return (
    <p className="muted mk-gap2">
      Today is {longDay(new Date())}. The chart was copied {longDay(copied)}, {days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`}.
      {days > 14 ? " It's stale." : ""}
    </p>
  );
}

/** Every plan on the chart, grouped by company. */
function PlanOptions() {
  return COMPANIES.map((company) => (
    <optgroup key={company} label={company}>
      {SUBSIDIES.filter((s) => s.company === company).map((s) => (
        <option key={s.plan} value={s.plan}>
          {s.plan}
        </option>
      ))}
    </optgroup>
  ));
}

export function Plans() {
  const { view, Dialog: Popup = Dialog } = useContext(PlansContext);
  const [editing, setEditing] = useState(false);
  if (!view) return null;
  return (
    <div className="model-kit mk-gap4 mk-small">
      <span style={{ fontWeight: 550 }}>Your plans right now</span>
      {view.lines.map(({ plan, upTo, note }) => (
        <div className="line" key={plan}>
          <span>{plan}</span>
          <span className="muted">
            {upTo ? <span className="fig">Up to {dollars(upTo)}, </span> : null}
            {note}
          </span>
        </div>
      ))}
      <p className="muted mk-gap2">These are maximums, in API list prices rather than charges. We'll keep checking your real usage and update them.</p>
      <Age />
      <button type="button" className="btn mk-gap2" onClick={() => setEditing(true)}>
        Change plans or fix a figure
      </button>
      {editing &&
        createPortal(
          // Outside the form it's drawn in, and closing it mustn't close what's underneath.
          <div className="model-kit" {...({ onCancel: (event: SyntheticEvent) => event.stopPropagation() } as object)} onMouseDown={(event) => event.stopPropagation()}>
            <Popup title="Your plans" onClose={() => setEditing(false)}>
              <Editor view={view} />
              <div className="actions">
                <button type="button" className="btn solid" onClick={() => setEditing(false)}>
                  Done
                </button>
              </div>
            </Popup>
          </div>,
          document.body,
        )}
    </div>
  );
}

const TOOL_NAMES: Record<Tool, string> = { claude: "Claude", google: "Gemini", opencode: "OpenCode" };

function Editor({ view }: { view: PlanView }) {
  const { save } = useContext(PlansContext);
  const { settings, chosen } = view;
  const change = (over: Partial<PlanSettings>) => void save({ ...settings, ...over });
  return (
    <>
      <h2>Your plans</h2>
      {(Object.keys(TOOL_NAMES) as Tool[]).map((tool) => (
        <label key={tool} className="label">
          {TOOL_NAMES[tool]}
          <select className="field mk-gap1" value={chosen[tool]} onChange={(event) => change({ chosen: { ...settings.chosen, [tool]: event.target.value } })}>
            {SUBSIDIES.filter((s) => s.company === companyOf(tool)).map((s) => (
              <option key={s.plan} value={s.plan}>
                {s.plan}, ${s.price}/mo
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className="label">
        Add another plan
        <select className="field mk-gap1" value="" onChange={(event) => change({ extra: [...new Set([...settings.extra, event.target.value])] })}>
          <option value="" disabled>
            Pick from {SUBSIDIES.length} plans
          </option>
          <PlanOptions />
        </select>
      </label>
      {settings.extra.map((plan) => (
        <div className="line mk-gap2" key={plan}>
          <span>{plan}</span>
          <button type="button" className="btn" aria-label={`Remove ${plan}`} onClick={() => change({ extra: settings.extra.filter((p) => p !== plan) })}>
            Remove
          </button>
        </div>
      ))}
      <label className="mk-gap4 mk-row">
        <input type="checkbox" checked={settings.allOpenCode} onChange={(event) => change({ allOpenCode: event.target.checked })} />
        Offer every OpenCode model, not just DeepSeek V4.1 Flash and Hy4.1 flash
      </label>
      <Fix settings={settings} change={change} />
      <Offers settings={settings} change={change} />
      <Share view={view} change={change} />
      <Chart />
    </>
  );
}

type Change = (over: Partial<PlanSettings>) => void;

function Fix({ settings, change }: { settings: PlanSettings; change: Change }) {
  const [plan, setPlan] = useState("");
  const [price, setPrice] = useState("");
  const [monthly, setMonthly] = useState("");
  const found = SUBSIDIES.find((s) => s.plan === plan);
  const chart = found ? monthlyOf(plan, {}) : null;
  const put = (name: string, fix?: PlanSettings["fixes"][string]) => {
    const { [name]: _, ...rest } = settings.fixes;
    change({ fixes: fix ? { ...rest, [name]: fix } : rest });
  };
  return (
    <>
      <h3 className="mk-gap6">A figure is wrong</h3>
      <label className="label">
        Which plan
        <select
          className="field mk-gap1"
          value={plan}
          onChange={(event) => {
            setPlan(event.target.value);
            setPrice(String(settings.fixes[event.target.value]?.price ?? ""));
            setMonthly(String(settings.fixes[event.target.value]?.monthly ?? ""));
          }}
        >
          <option value="" disabled>
            Pick a plan
          </option>
          <PlanOptions />
        </select>
      </label>
      {found && (
        <>
          <label className="label">
            Real price a month, in dollars
            <input className="field mk-gap1" type="number" min="0" step="any" placeholder={String(found.price)} value={price} onChange={(event) => setPrice(event.target.value)} />
          </label>
          <label className="label">
            Real use it buys a month, in dollars, with no offers
            <input className="field mk-gap1" type="number" min="0" step="any" placeholder={chart ? String(Math.round(chart)) : "not measured"} value={monthly} onChange={(event) => setMonthly(event.target.value)} />
          </label>
          <button type="button" className="btn mk-gap2" disabled={!(Number(price) > 0 || Number(monthly) > 0)} onClick={() => put(plan, { price: Number(price) || undefined, monthly: Number(monthly) || undefined })}>
            Save my figure
          </button>
        </>
      )}
      {Object.entries(settings.fixes).map(([name, fix]) => (
        <div className="line mk-gap2" key={name}>
          <span>
            {name}: {[fix.price && `$${fix.price}/mo`, fix.monthly && `${dollars(fix.monthly)} of use`].filter(Boolean).join(", ")}
          </span>
          <button type="button" className="btn" aria-label={`Undo ${name}`} onClick={() => put(name)}>
            Undo
          </button>
        </div>
      ))}
    </>
  );
}

function Offers({ settings, change }: { settings: PlanSettings; change: Change }) {
  const [company, setCompany] = useState("Anthropic");
  const [times, setTimes] = useState("2");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  return (
    <>
      <h3 className="mk-gap6">Offers</h3>
      {settings.promos.map((p, i) => (
        <div className="line mk-gap2" key={i}>
          <span>
            {p.company}: {p.times}x, {longDay(new Date(p.from.length === 10 ? `${p.from}T00:00` : p.from))} to {longDay(new Date(p.to.length === 10 ? `${p.to}T00:00` : p.to))}
          </span>
          <button type="button" className="btn" aria-label={`Remove the ${p.company} offer`} onClick={() => change({ promos: settings.promos.filter((_, j) => j !== i) })}>
            Remove
          </button>
        </div>
      ))}
      <label className="label">
        Who's running it
        <select className="field mk-gap1" value={company} onChange={(event) => setCompany(event.target.value)}>
          {COMPANIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="label">
        How many times further usage goes
        <input className="field mk-gap1" type="number" min="0.1" max="20" step="any" value={times} onChange={(event) => setTimes(event.target.value)} />
      </label>
      <label className="label">
        First day
        <input className="field mk-gap1" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
      </label>
      <label className="label">
        Last day
        <input className="field mk-gap1" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
      </label>
      <button type="button" className="btn mk-gap2" disabled={!(Number(times) >= 0.1 && from && to && from <= to)} onClick={() => change({ promos: [...settings.promos, { company, times: Number(times), from, to }] })}>
        Add offer
      </button>
    </>
  );
}

function Share({ view, change }: { view: PlanView; change: Change }) {
  const [copiedReport, setCopiedReport] = useState(false);
  const text = view.report ? JSON.stringify(view.report, null, 2) : "";
  return (
    <>
      <h3 className="mk-gap6">Share your numbers</h3>
      <label className="mk-gap2 mk-row">
        <input type="checkbox" checked={view.settings.share} onChange={(event) => change({ share: event.target.checked })} />
        Share what 1% of my plan turns out to be worth, to sharpen everyone's figures
      </label>
      <p className="muted mk-gap2 mk-small">
        {REPORT_URL ? "Sent once a day while this is on." : "Nothing is sent yet, because there's no server to send it to. Your choice is saved, and you can copy the report yourself."} It holds no account, file names or prompts. The server keeps a scrambled form of your internet address, only to count you once a day.
      </p>
      {text && (
        <details className="mk-gap2">
          <summary>See exactly what's shared</summary>
          <pre className="mk-gap2 mk-tiny" style={{ maxHeight: 200, overflow: "auto" }}>
            {text}
          </pre>
          <button type="button" className="btn mk-gap2" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopiedReport(true))}>
            {copiedReport ? "Copied" : "Copy report"}
          </button>
        </details>
      )}
    </>
  );
}

/** Every plan on the copied chart, best value first. */
function Chart() {
  return (
    <details className="mk-gap6">
      <summary>What every plan is worth</summary>
      <p className="muted mk-gap2">Use per month at API list prices, from SemiAnalysis and Real API Pricing. Claude's include the 2x offer that ends Jan 3.</p>
      {[...SUBSIDIES]
        .sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
        .map(({ plan, price, value, models, guessed }) => (
          <div className="mk-gap2" key={plan}>
            <div className="line">
              <span>
                {plan}, ${price}/mo
              </span>
              <span className="fig">{value === null ? "not measured" : `${dollars(price * value)} (${value}x)`}</span>
            </div>
            {Object.keys(models).length > 0 && (
              <p className="muted">
                {Object.entries(models)
                  .map(([model, x]) => `${model} ${x === null ? "not measured" : `${x}x`}${guessed.includes(model) ? " (estimated)" : ""}`)
                  .join(", ")}
              </p>
            )}
          </div>
        ))}
    </details>
  );
}
