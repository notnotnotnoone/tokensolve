// TokenShare's small sheet, used to start a hunt.
import { useState } from "react";
import { Options, Sheet } from "./ui";

export function HuntSheet({ onStart, onClose }: { onStart: (text: string, sweep: boolean) => void; onClose: () => void }) {
  const [papers, setPapers] = useState(false);
  const [text, setText] = useState("");
  const [how, setHow] = useState<"sweep" | "deep">("sweep");
  return (
    <Sheet title="New hunt" small onClose={onClose}>
      <h2>New hunt</h2>
      <div className="mt-3">
        <Options
          label="Kind of hunt"
          value={papers ? "papers" : "solve"}
          onChange={(value) => setPapers(value === "papers")}
          options={[
            { value: "solve", label: "Solve problems" },
            { value: "papers", label: "Disprove papers" },
          ]}
        />
      </div>
      <p className="mt-3">
        {papers
          ? "Agents look through recent papers for claims that might be wrong."
          : "Agents look for unsolved problems that are worth your tokens, and check what people already tried."}
      </p>
      <label className="label" htmlFor="ask">
        What are you after?
      </label>
      <textarea
        id="ask"
        className="field ask-field"
        data-first
        placeholder={papers ? "Recent geometry papers" : "Something in graph theory I could finish this week"}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {papers && (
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
            {how === "sweep" ? "Cheap agents test lots of papers. Anything promising becomes a problem of its own." : "You pick from a short list, and each one gets a full swarm."}
          </p>
        </>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn solid" onClick={() => onStart(text, papers && how === "sweep")}>
          Start looking
        </button>
      </div>
    </Sheet>
  );
}
