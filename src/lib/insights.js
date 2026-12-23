// What a pile of reviewed games says about a player.
import { Chess } from "chess.js";
import { gradeGame } from "./analysis.js";
import { errorKind } from "./coach.js";
import { isError, winPercentFor } from "./score.js";
import { mainLine } from "./tree.js";
import { buildTree } from "./pgn.js";
import { openingOf, openingsLoaded } from "./openings.js";

const LETTERS = { book: "k", best: "b", good: "g", forced: "f", inaccuracy: "i", mistake: "m", blunder: "x" };
const GRADE_OF = Object.fromEntries(Object.entries(LETTERS).map(([g, l]) => [l, g]));

/** Pieces other than pawns and kings, counted in points for both sides together. */
const force = (fen) => [...fen.split(" ")[0]].reduce((n, c) => n + ({ n: 3, b: 3, r: 5, q: 9 }[c.toLowerCase()] ?? 0), 0);

/** A small record of a reviewed game, so totals never need the moves replayed. */
export function digest(game, evals) {
  const nodes = mainLine(buildTree(game));
  const grades = gradeGame(nodes, evals);
  const kinds = {};
  grades.forEach((g, i) => {
    if (isError(g)) kinds[i] = errorKind({ node: nodes[i], before: evals[i - 1], after: evals[i] });
  });
  const opening = openingOf(nodes.map((n) => n.fen));
  const end = nodes.findIndex((n) => force(n.fen) <= 26);
  return {
    v: 1,
    grades: grades.map((g) => LETTERS[g] ?? "-").join(""),
    kinds,
    opening: opening && [opening.eco, opening.name],
    endgame: end < 0 ? nodes.length : end,
  };
}

const cache = new WeakMap();
export function digestOf(game) {
  const a = game.analysis;
  if (a?.evals.length !== game.moves.length + 1) return null;
  if (a.digest?.v === 1) return a.digest;
  if (cache.has(a)) return cache.get(a);
  const d = digest(game, a.evals);
  if (openingsLoaded()) cache.set(a, d); // before that, book moves are still unknown
  return d;
}

export const gradesOf = (game) => [...(digestOf(game)?.grades ?? "")].map((l) => GRADE_OF[l] ?? null);

const seconds = (clock) => clock?.split(":").reduce((s, p) => s * 60 + Number(p), 0);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const firstMover = (game) => game.startFen.split(" ")[1];
const colorAt = (game, ply) => ((ply % 2 === 1) === (firstMover(game) === "w") ? "w" : "b");

export const pointsFor = (game) =>
  game.result === "1/2-1/2" ? 0.5 : game.result === "1-0" ? Number(game.you === "w") : game.result === "0-1" ? Number(game.you === "b") : null;

const OPENING_END = 20;

export function insights(games) {
  const mine = games.filter((g) => g.you && digestOf(g));
  const phases = { opening: [], middlegame: [], endgame: [] };
  const kinds = {};
  const colors = { w: [], b: [] };
  const openings = new Map();
  const clock = { low: { moves: 0, errors: 0 }, calm: { moves: 0, errors: 0 } };
  const trend = [];

  for (const g of mine) {
    const d = digestOf(g);
    const { evals, accuracy } = g.analysis;
    const points = pointsFor(g);
    const own = accuracy?.[g.you] ?? null;
    if (own !== null) trend.push({ id: g.id, value: own, at: g.playedAt ?? g.addedAt, label: g.you === "w" ? g.black : g.white });
    colors[g.you].push({ points, accuracy: own });

    if (d.opening) {
      const family = d.opening[1].split(":")[0];
      const key = `${g.you}${family}`;
      if (!openings.has(key)) openings.set(key, { name: family, color: g.you, games: 0, points: [], accuracy: [] });
      const o = openings.get(key);
      o.games++;
      if (points !== null) o.points.push(points);
      if (own !== null) o.accuracy.push(own);
    }

    for (let i = 1; i < evals.length; i++) {
      if (colorAt(g, i) !== g.you) continue;
      const grade = GRADE_OF[d.grades[i]];
      const phase = i >= d.endgame ? "endgame" : i <= OPENING_END ? "opening" : "middlegame";
      phases[phase].push(Math.max(0, winPercentFor(evals[i - 1].score, g.you) - winPercentFor(evals[i].score, g.you)));
      const serious = grade === "mistake" || grade === "blunder";
      if (serious) kinds[d.kinds[i]] = (kinds[d.kinds[i]] ?? 0) + 1;
      const left = seconds(g.clocks?.[i]);
      const time = seconds(g.clocks?.[i - 1]);
      const remaining = time ?? left;
      if (remaining != null) {
        const bucket = remaining < 30 ? clock.low : clock.calm;
        bucket.moves++;
        if (serious) bucket.errors++;
      }
    }
  }

  const summary = (list) => ({
    games: list.length,
    score: mean(list.map((x) => x.points).filter((x) => x !== null)),
    accuracy: mean(list.map((x) => x.accuracy).filter((x) => x !== null)),
  });
  return {
    games: mine.length,
    unknownSide: games.filter((g) => !g.you && g.analysis).length,
    all: summary([...colors.w, ...colors.b]),
    white: summary(colors.w),
    black: summary(colors.b),
    phases: Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, { moves: v.length, loss: mean(v) }])),
    kinds: Object.entries(kinds).sort((a, b) => b[1] - a[1]),
    openings: [...openings.values()].map((o) => ({ ...o, points: mean(o.points), accuracy: mean(o.accuracy) })).sort((a, b) => b.games - a.games),
    clock,
    trend: trend.sort((a, b) => a.at - b.at),
  };
}

/** Positions to retry: every mistake and blunder, yours only where we know your side. */
export function mistakesIn(game) {
  return gradesOf(game).flatMap((g, ply) =>
    (g === "mistake" || g === "blunder") && (!game.you || colorAt(game, ply) === game.you) ? [{ key: `${game.id}:${ply}`, game, ply }] : [],
  );
}

/** Rebuild the position for one mistake. */
export function mistakeExercise({ key, game, ply }) {
  const chess = new Chess(game.startFen);
  const play = (uci) => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  game.moves.slice(0, ply - 1).forEach(play);
  const before = game.analysis.evals[ply - 1];
  const fen = chess.fen();
  const number = chess.moveNumber();
  const side = chess.turn();
  const { san } = play(game.moves[ply - 1]);
  return {
    key,
    fen,
    previous: game.moves[ply - 2] ?? null,
    line: [before.best],
    pv: before.pv,
    score: before.score,
    played: game.moves[ply - 1],
    prompt: `In the game, ${number}${side === "w" ? "." : "…"} ${san} was played here. What was better?`,
    source: `${game.white} against ${game.black}`,
    gameId: game.id,
  };
}
