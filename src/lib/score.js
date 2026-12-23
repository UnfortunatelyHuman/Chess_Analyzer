// Evaluations are always from White's point of view:
//   { cp: 35 }            centipawns
//   { mate: 3 }           White mates in 3 (negative: Black mates)
//   { mate: 0, winner }   checkmate is on the board

export const other = (color) => (color === "w" ? "b" : "w");

/** White's winning chances, 0 to 100. Same curve Lichess uses. */
export function winPercent(score) {
  if (!score) return 50;
  if (score.mate !== undefined) {
    if (score.mate === 0) return score.winner === "w" ? 100 : 0;
    return score.mate > 0 ? 100 : 0;
  }
  const cp = Math.max(-1000, Math.min(1000, score.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export const winPercentFor = (score, color) =>
  color === "w" ? winPercent(score) : 100 - winPercent(score);

export function formatScore(score) {
  if (!score) return "–";
  if (score.mate !== undefined) {
    if (score.mate === 0) return "#";
    return `${score.mate < 0 ? "−" : ""}M${Math.abs(score.mate)}`;
  }
  const pawns = score.cp / 100;
  const text = Math.abs(pawns).toFixed(Math.abs(pawns) >= 10 ? 0 : 1);
  if (Number(text) === 0) return "0.0";
  return (pawns > 0 ? "+" : "−") + text;
}

/** Is this score a forced mate for the given side? */
export const matesFor = (score, color) =>
  score?.mate !== undefined &&
  (score.mate === 0 ? score.winner === color : score.mate > 0 === (color === "w"));

/** Accuracy of one move from the winning chances before and after it. */
export function moveAccuracy(before, after) {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const deviation = (xs) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

/**
 * Whole-game accuracy per side: moves in sharp phases weigh more, then the
 * weighted mean is averaged with the harmonic mean so one disaster still counts.
 * `scores` has one entry per position, starting before the first move.
 */
export function gameAccuracy(scores, firstMover = "w") {
  const wins = scores.map(winPercent);
  const moves = wins.length - 1;
  if (moves < 1) return { w: null, b: null };
  const size = Math.max(2, Math.min(8, Math.floor(moves / 10)));
  const windows = [];
  for (let i = 0; i < Math.min(size, wins.length) - 2; i++) windows.push(wins.slice(0, size));
  for (let i = 0; i + size <= wins.length; i++) windows.push(wins.slice(i, i + size));

  const sides = { w: [], b: [] };
  for (let i = 0; i < moves; i++) {
    const color = i % 2 === 0 ? firstMover : other(firstMover);
    const [a, b] = color === "w" ? [wins[i], wins[i + 1]] : [100 - wins[i], 100 - wins[i + 1]];
    const window = windows[Math.min(i, windows.length - 1)];
    const weight = Math.max(0.5, Math.min(12, deviation(window)));
    sides[color].push({ accuracy: moveAccuracy(a, b), weight });
  }
  const total = (list) => {
    if (!list.length) return null;
    const weights = list.reduce((s, x) => s + x.weight, 0);
    const weighted = list.reduce((s, x) => s + x.accuracy * x.weight, 0) / weights;
    const harmonic = list.length / list.reduce((s, x) => s + 1 / Math.max(1, x.accuracy), 0);
    return Math.round(((weighted + harmonic) / 2) * 10) / 10;
  };
  return { w: total(sides.w), b: total(sides.b) };
}

export const GRADES = {
  book: { label: "Book", plural: "Book moves", glyph: "", symbol: "≡", nag: "" },
  best: { label: "Best", plural: "Best moves", glyph: "", symbol: "★", nag: "" },
  good: { label: "Good", plural: "Good moves", glyph: "", symbol: "✓", nag: "" },
  forced: { label: "Only legal move", plural: "Forced moves", glyph: "", symbol: "□", nag: "" },
  inaccuracy: { label: "Inaccuracy", plural: "Inaccuracies", glyph: "?!", symbol: "?!", nag: "$6" },
  mistake: { label: "Mistake", plural: "Mistakes", glyph: "?", symbol: "?", nag: "$2" },
  blunder: { label: "Blunder", plural: "Blunders", glyph: "??", symbol: "??", nag: "$4" },
};

export const isError = (grade) => grade === "inaccuracy" || grade === "mistake" || grade === "blunder";

/** Grade a move by the winning chances it gave away. */
export function gradeMove({ before, after, color, played, best, legalMoves = 2, inBook = false }) {
  if (inBook) return "book";
  if (legalMoves === 1) return "forced";
  if (matesFor(after, color) && after.mate === 0) return "best";
  if (played === best) return "best";
  const loss = winPercentFor(before, color) - winPercentFor(after, color);
  if (loss >= 15) return "blunder";
  if (loss >= 10) return "mistake";
  if (loss >= 5) return "inaccuracy";
  return "good";
}
