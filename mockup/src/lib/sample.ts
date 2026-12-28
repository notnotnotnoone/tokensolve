import type { Problem } from "./model";

/* Made up, apart from the two history rows marked real. */

const MIN = 60_000;

export interface Idea {
  text: string;
  /** Why it was dropped. Missing while it's still being tried. */
  dead?: string;
}

export interface Run {
  id: string;
  name: string;
  now: string;
  /** Pieces of the proof plan Lean has accepted. Null until there is a plan. */
  pieces: { done: number; total: number } | null;
  /** Shown big until there is a plan. */
  searched?: { value: string; what: string };
  ideas: Idea[];
  lifeline: "Unused" | "Used";
  budget: number;
  used: number;
  startedAgo: number;
  hours: number;
}

export interface Past {
  name: string;
  end: "Solved" | "Hard wall" | "Out of time" | "Beaten to it" | "Misread";
  note: string;
  tokens: number | null;
}

export interface Parked {
  name: string;
  done: number;
  total: number;
  more: number;
}

export interface Suspect {
  id: string;
  /** Which square it is. */
  at: number;
  name: string;
  finding: string;
  verdict: "Holds up" | "Being rechecked" | "Misread";
}

export interface Hunt {
  id: string;
  name: string;
  kind: "solve" | "papers" | "looking";
  problems: Problem[];
  papers?: { total: number; read: number; suspects: Suspect[] };
  running: Run[];
  parked: Parked | null;
}

const p = (id: string, name: string, kind: Problem["kind"], ask: string, tries: number, wall: number, p50: number, p90: number, spread: number): Problem => ({ id, name, kind, ask, tries, wall, p50, p90, spread });

/** Shared by every hunt, so nothing gets tried twice. */
export const HISTORY: Past[] = [
  // Real: PR #388403 on LeftToSolve.
  { name: "Carmichael numbers", end: "Solved", note: "Partial step: the case with 5 prime factors. Merged.", tokens: null },
  // Real: oeis-a399998.
  { name: "A399998", end: "Hard wall", note: "Small jitters break every proof. Needs a new way to control them.", tokens: null },
  { name: "Equal distances", end: "Misread", note: "The paper says n is at least 5, so n = 4 doesn't count.", tokens: 90_000 },
  { name: "Odd cycles", end: "Beaten to it", note: "Someone else's proof was accepted first.", tokens: 2_100_000 },
  { name: "Matching pairs", end: "Out of time", note: "Buried by you. 2 of 5 pieces saved.", tokens: 8_000_000 },
];

export const HUNTS: Hunt[] = [
  {
    id: "graphs",
    name: "Graph theory",
    kind: "solve",
    problems: [
      p("grid", "Grid coloring", "Partial step", "Prove the 9-wide case. Two more cases would finish the whole thing.", 1, 0.1, 20, 300, 2.2),
      p("tours", "Closed tours", "Full solve", "Find one board that breaks a guess published this year.", 0, 0.2, 110, 1400, 4.5),
      p("trees", "Tree labels", "Partial step", "Prove it for trees with one long branch.", 2, 0.16, 34, 420, 2.4),
      p("splits", "Fair splits", "Full solve", "Prove a fair split always exists for three people.", 6, 0.35, 200, 2500, 2.6),
      p("walks", "Short walks", "Full solve", "Find a network where the shortcut rule fails.", 3, 0.28, 90, 1500, 3.2),
      p("pairs", "Perfect pairs", "Full solve", "Prove every big enough network can be paired up.", 41, 0.86, 60, 900, 1.8),
    ],
    running: [
      {
        id: "loops",
        name: "Loop counting",
        now: "Writing piece 8 so Lean accepts it.",
        pieces: { done: 7, total: 12 },
        ideas: [
          { text: "Count loops one size at a time", dead: "Blew up past size 9" },
          { text: "Pair each loop with its mirror", dead: "Some have no mirror" },
          { text: "Remove one point and repeat" },
        ],
        lifeline: "Used",
        budget: 16_000_000,
        used: 9_800_000,
        startedAgo: 372 * MIN,
        hours: 10,
      },
      {
        id: "tangle",
        name: "Tangled networks",
        now: "Checking networks with 17 points.",
        pieces: null,
        searched: { value: "3.4M", what: "networks checked, none break the rule" },
        ideas: [{ text: "Known hard examples", dead: "All obey the rule" }, { text: "Networks up to 17 points" }],
        lifeline: "Unused",
        budget: 8_000_000,
        used: 1_900_000,
        startedAgo: 71 * MIN,
        hours: 5,
      },
    ],
    parked: { name: "Triangle cuts", done: 9, total: 10, more: 2_000_000 },
  },
  {
    id: "geometry",
    name: "Geometry papers",
    kind: "papers",
    problems: [],
    papers: {
      total: 300,
      read: 212,
      suspects: [
        { id: "hull", at: 37, name: "Convex hull bound", finding: "Fails for one set of 6 points", verdict: "Holds up" },
        { id: "tiles", at: 118, name: "Two-shape tiling", finding: "A gap when the angles match", verdict: "Being rechecked" },
        { id: "dist", at: 164, name: "Equal distances", finding: "Breaks at n = 4", verdict: "Misread" },
        { id: "balls", at: 201, name: "Corner packing", finding: "One extra ball fits", verdict: "Being rechecked" },
      ],
    },
    running: [
      {
        id: "hull",
        name: "Convex hull bound",
        now: "Turning the 6-point example into a Lean proof.",
        pieces: { done: 2, total: 4 },
        ideas: [{ text: "Check the 6 points by hand", dead: "Too slow for Lean" }, { text: "Let Lean compute every case" }],
        lifeline: "Unused",
        budget: 4_000_000,
        used: 1_200_000,
        startedAgo: 38 * MIN,
        hours: 3,
      },
    ],
    parked: null,
  },
];
