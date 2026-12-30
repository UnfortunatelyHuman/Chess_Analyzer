// Nothing read from a file, a link, another site or browser storage is trusted
// to have the right shape. Each function returns a clean copy built from known
// fields only, or null when there is nothing usable.
import { validateFen } from "chess.js";
import { addMove, createRoot, uciToMove } from "./tree.js";

export const MAX_TEXT = 5_000_000; // characters; browser storage holds about this much
export const MAX_PLIES = 2000; // the longest games on record are under 600

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const COLORS = ["w", "b"];
const KINDS = ["lost", "missed", "allowedMate", "missedMate", "drift"];

export const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const object = (v) => (isObject(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : typeof v === "number" ? String(v) : "");
const isDate = (v) => Number.isFinite(v) && Math.abs(v) <= 8.64e15;
const isCount = (v) => Number.isInteger(v) && v >= 0;
const isUci = (v) => typeof v === "string" && UCI.test(v);
const pickEntries = (v, ok) => Object.fromEntries(Object.entries(object(v)).filter(([key, value]) => ok(value, key)));

/** A valid FEN with single spaces, or null. */
export function cleanFen(v) {
  if (typeof v !== "string" || v.length > 120) return null;
  const fen = v.trim().split(/\s+/).join(" ");
  return validateFen(fen).ok ? fen : null;
}

function cleanScore(v) {
  const { cp, mate, winner } = object(v);
  if (mate === 0) return COLORS.includes(winner) ? { mate, winner } : null;
  if (Number.isInteger(mate)) return { mate };
  return Number.isFinite(cp) ? { cp } : null;
}

function cleanDigest(v, positions) {
  const { v: version, grades, kinds, opening, endgame } = object(v);
  if (version !== 1 || typeof grades !== "string" || grades.length !== positions || !isCount(endgame)) return null;
  const known = pickEntries(kinds, (kind) => KINDS.includes(kind));
  // Every mistake and blunder has a cause; without one the totals can't be drawn.
  if ([...grades].some((g, i) => "mx".includes(g) && !known[i])) return null;
  const named = Array.isArray(opening) && opening.length === 2 && opening.every((s) => typeof s === "string");
  return { v: 1, grades, kinds: known, opening: named ? opening.map((s) => text(s)) : null, endgame };
}

/** A finished report, or null if any part is off: it can always be made again. */
function cleanAnalysis(v, positions) {
  const { evals, depth, accuracy, digest } = object(v);
  if (!Array.isArray(evals) || evals.length !== positions) return null;
  const clean = evals.map((e) => {
    const score = cleanScore(e?.score);
    return score && { score, best: isUci(e.best) ? e.best : null, pv: list(e.pv).filter(isUci).slice(0, 10) };
  });
  if (clean.includes(null)) return null;
  const share = (n) => (Number.isFinite(n) ? n : null);
  const summary = cleanDigest(digest, positions);
  return {
    depth: isCount(depth) ? depth : 0,
    evals: clean,
    accuracy: { w: share(accuracy?.w), b: share(accuracy?.b) },
    ...(summary && { digest: summary }),
  };
}

/** A game with only the fields the app uses, each of the right type. */
export function cleanGame(v) {
  const g = object(v);
  const startFen = cleanFen(g.startFen);
  if (!startFen || !Array.isArray(g.moves) || !g.moves.length || g.moves.length > MAX_PLIES || !g.moves.every(isUci)) return null;
  return {
    ...(typeof g.id === "string" && /^[\w-]{1,40}$/.test(g.id) && { id: g.id }),
    white: text(g.white) || "White",
    black: text(g.black) || "Black",
    whiteElo: text(g.whiteElo, 10),
    blackElo: text(g.blackElo, 10),
    result: ["1-0", "0-1", "1/2-1/2"].includes(g.result) ? g.result : "*",
    date: text(g.date, 20),
    event: text(g.event),
    site: text(g.site, 500),
    termination: text(g.termination),
    startFen,
    moves: [...g.moves],
    clocks: list(g.clocks).slice(0, g.moves.length).map((c) => (typeof c === "string" && /^[\d:.]{1,12}$/.test(c) ? c : null)),
    ...(typeof g.speed === "string" && { speed: text(g.speed, 20) }),
    ...(isDate(g.playedAt) && { playedAt: g.playedAt }),
    addedAt: isDate(g.addedAt) ? g.addedAt : 0,
    you: COLORS.includes(g.you) ? g.you : null,
    analysis: cleanAnalysis(g.analysis, g.moves.length + 1),
  };
}

/** Saved games, without any that lack an id or repeat one. */
export function cleanGames(v) {
  const seen = new Set();
  return list(v).map(cleanGame).filter((g) => g?.id && !seen.has(g.id) && seen.add(g.id));
}

/** Can every move be played? Slower than cleanGame, so only for games from outside. */
export function isPlayable({ startFen, moves }) {
  try {
    let node = createRoot(startFen);
    return moves.every((uci) => (node = addMove(node, uciToMove(uci))));
  } catch {
    return false;
  }
}

const CHOICES = {
  theme: ["system", "light", "dark"],
  board: ["wood", "green", "slate"],
  pieces: ["club", "classic"],
  lines: [1, 2, 3, 4, 5],
};

/** Saved settings over the defaults, keeping only values the app could have written. */
export function cleanSettings(v, defaults) {
  const saved = object(v);
  const out = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const value = saved[key];
    if (key === "usernames") {
      out[key] = Object.fromEntries(Object.keys(defaults[key]).map((site) => [site, text(object(value)[site], 60)]));
    } else if (key === "depth") {
      if (Number.isInteger(value) && value >= 1 && value <= 30) out[key] = value;
    } else if (key in CHOICES ? CHOICES[key].includes(value) : typeof value === "boolean") out[key] = value;
  }
  return out;
}

/** Practice history: { [key]: { streak, due } } */
export const cleanPractice = (v) =>
  pickEntries(v, (p, key) => key !== "__proto__" && isCount(p?.streak) && isDate(p.due));

/** Puzzle progress over what a new player starts with. */
export function cleanPuzzles(v, start) {
  const p = object(v);
  return {
    rating: Number.isFinite(p.rating) ? Math.max(400, Math.min(3000, p.rating)) : start.rating,
    played: isCount(p.played) ? p.played : start.played,
    solved: isCount(p.solved) ? p.solved : start.solved,
    seen: pickEntries(p.seen, (n, key) => key !== "__proto__" && (n === 0 || n === 1)),
    history: list(p.history).filter((h) => isDate(h?.at) && Number.isFinite(h.value)).slice(-200),
    rush: isCount(p.rush) ? p.rush : start.rush,
  };
}

export const cleanDays = (v) => list(v).filter((d) => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d)).slice(-400);
export const cleanLinks = (v) => list(v).filter((s) => typeof s === "string" && /^https?:/.test(s)).slice(-500);

/** What was done today: { day, puzzle, game, review } */
export function cleanToday(v) {
  const t = object(v);
  return [t.puzzle, t.game, t.review].every(isCount) ? { day: text(t.day, 10), puzzle: t.puzzle, game: t.game, review: t.review } : {};
}

/** Results against each opponent: { [level]: [won, drawn, lost] } */
export const cleanRecord = (v) => pickEntries(v, (r) => Array.isArray(r) && r.length === 3 && r.every(isCount));
