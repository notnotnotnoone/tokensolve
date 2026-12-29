// What's known about each model, beside the pickers.
import { useContext } from "react";
import { allModels, findModel, PROVIDER_NAMES, resolveEffort, type Pick } from "../core/models.ts";
import type { Tool } from "../core/plans.ts";
import type { Rating } from "../core/scores.ts";
import { statsOf } from "../core/stats.ts";
import { PlansContext } from "./Plans";
import "./layout.css";

const ASSUMED: Record<Tool, string> = { claude: "Claude Pro", google: "Google AI Pro", opencode: "OpenCode Go" };
const useChosen = () => useContext(PlansContext).view?.chosen ?? ASSUMED;

/** A tilde marks an estimate. */
const score = (r: Rating | null) => (r ? `${r.estimate ? "~" : ""}${Math.round(r.score)}` : "none");
const money = (n: number | null) => (n === null ? "unknown" : `$${n.toLocaleString("en-US")}`);

export function ModelStats({ pick }: { pick: Pick }) {
  const chosen = useChosen();
  const model = findModel(pick.model, pick.provider);
  if (!model) return null;
  const { research, general, monthly } = statsOf(model, resolveEffort(pick.model, pick.effort, pick.provider), chosen);
  return (
    <p className="model-kit muted mk-stats mk-tiny">
      Research {score(research)}, general {score(general)}, {monthly === null ? "plan use unknown" : `${money(monthly)} of it a month on your plan`}
    </p>
  );
}

export function ModelTable() {
  const chosen = useChosen();
  const rows = allModels()
    .map((model) => ({ model, ...statsOf(model, resolveEffort(model.id, "high", model.provider), chosen) }))
    .sort((a, b) => (b.research?.score ?? -1) - (a.research?.score ?? -1));
  return (
    <details className="model-kit mk-gap3 mk-small">
      <summary>Compare every model</summary>
      <p className="muted mk-gap2">
        Scores are at High effort, out of 100. Research is research-level physics problems. Scores are from Artificial Analysis. A month is that model alone, at API list prices, with no offers. ~ is an estimate. Plans: {Object.values(chosen).join(", ")}.
      </p>
      <table className="mk-gap2 mk-table">
        <thead>
          <tr className="text-left">
            <th>Model</th>
            <th>Research</th>
            <th>General</th>
            <th>A month</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ model, research, general, monthly }) => (
            <tr key={`${model.provider}|${model.id}`}>
              <td>
                {model.name}
                {model.provider !== "claudeAgent" && <span className="muted"> {PROVIDER_NAMES[model.provider]}</span>}
              </td>
              <td className="fig">{score(research)}</td>
              <td>{score(general)}</td>
              <td>{money(monthly)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
