// Turns three separate guesses into the line, the error margin and the bricks on a card.
export interface Guess {
  /** Chance that no budget would be enough, 0 to 1. */
  wall: number;
  /** Millions of tokens by which half, then nine in ten, of the solvable cases are done. */
  p50: number;
  p90: number;
}
export interface Odds {
  /** Whole percents. */
  solve: number;
  low: number;
  high: number;
  wall: number;
}

const middle = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};

/** One guess's chance of a solve, 0 to 1. More budget raises it, but never past the wall. */
export function chance({ wall, p50, p90 }: Guess, millions: number): number {
  const steep = Math.log(9) / Math.log(p90 / p50);
  return (1 - wall) / (1 + (p50 / millions) ** steep);
}

/** The middle guess, with the lowest and highest as the margin. 0 to 1. */
export function spread(guesses: Guess[], millions: number): { solve: number; low: number; high: number; wall: number } {
  const all = guesses.map((g) => chance(g, millions));
  return { solve: middle(all), low: Math.min(...all), high: Math.max(...all), wall: middle(guesses.map((g) => g.wall)) };
}

export function oddsAt(guesses: Guess[], millions: number): Odds {
  const { solve, low, high, wall } = spread(guesses, millions);
  const percent = (part: number) => Math.round(part * 100);
  return { solve: percent(solve), low: percent(low), high: percent(high), wall: percent(wall) };
}
