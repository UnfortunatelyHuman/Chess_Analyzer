// Picking puzzles and keeping a puzzle rating.

let data = null;

export async function loadPuzzles() {
  if (data) return data;
  const res = await fetch(new URL("../../data/puzzles.json", import.meta.url));
  if (!res.ok) throw new Error("The puzzles couldn't be loaded. Check your connection and try again.");
  setPuzzles(await res.json());
  return data;
}

export function setPuzzles(raw) {
  data = raw.puzzles.map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(" "), rating, themes: themes.map((t) => raw.themes[t]) }));
}

export const THEMES = {
  mateIn1: "Mate in one",
  mateIn2: "Mate in two",
  mateIn3: "Mate in three",
  fork: "Fork",
  pin: "Pin",
  skewer: "Skewer",
  discoveredAttack: "Discovered attack",
  hangingPiece: "Hanging piece",
  deflection: "Deflection",
  attraction: "Attraction",
  sacrifice: "Sacrifice",
  backRankMate: "Back-rank mate",
  trappedPiece: "Trapped piece",
  defensiveMove: "Defensive move",
  quietMove: "Quiet move",
  promotion: "Promotion",
  advancedPawn: "Advanced pawn",
  exposedKing: "Exposed king",
  opening: "Opening",
  middlegame: "Middlegame",
  endgame: "Endgame",
};

/** An unseen puzzle close to a rating; the theme is optional. Falls back to seen ones when all are used up. */
export function pickPuzzle({ rating, theme = null, seen = {}, avoid = new Set(), random = Math.random }) {
  const pool = data.filter((p) => (!theme || p.themes.includes(theme)) && !avoid.has(p.id));
  const fresh = pool.filter((p) => !(p.id in seen));
  const list = (fresh.length ? fresh : pool).sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating));
  return list[Math.floor(random() * Math.min(12, list.length))] ?? null;
}

export const puzzleById = (id) => data?.find((p) => p.id === id) ?? null;

/** Elo, moving faster while the rating is new. */
export function nextRating(rating, puzzleRating, solved, played) {
  const expected = 1 / (1 + 10 ** ((puzzleRating - rating) / 400));
  const k = played < 20 ? 48 : played < 60 ? 28 : 16;
  return Math.round(Math.max(400, Math.min(3000, rating + k * ((solved ? 1 : 0) - expected))));
}

/** Database puzzles begin with the opponent's move; the solver answers it. */
export const toExercise = (p) => ({
  key: `puzzle:${p.id}`,
  id: p.id,
  fen: p.fen,
  setup: p.moves[0],
  line: p.moves.slice(1),
  rating: p.rating,
  themes: p.themes,
});
