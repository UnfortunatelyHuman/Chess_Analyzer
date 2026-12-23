// Full-game analysis: score every position, then grade every move.
import { Chess } from "chess.js";
import { Engine } from "./engine.js";
import { gameAccuracy, gradeMove, isError } from "./score.js";
import { turnOf } from "./tree.js";
import { openingAt } from "./openings.js";

export const poolSize = () => Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

/**
 * Score a list of positions. Each worker takes a run of neighbouring positions,
 * so what it learned about one carries over to the next.
 * Calls onProgress(evals, done). Returns { promise, cancel }.
 */
export function evaluatePositions(fens, { depth, workers = poolSize(), createEngine = () => new Engine(), onProgress }) {
  const evals = Array(fens.length).fill(null);
  const engines = [];
  let cancelled = false;
  let done = 0;
  const count = Math.min(workers, fens.length);

  const run = async (engine, from, to) => {
    for (let i = from; i < to && !cancelled; i++) {
      const r = await engine.search({ fen: fens[i], depth }).result;
      if (!r || cancelled) return;
      const top = r.lines[0];
      evals[i] = { score: top.score, best: r.best, pv: top.pv.slice(0, 10) };
      onProgress?.(evals, ++done);
    }
  };

  const promise = (async () => {
    try {
      await Promise.all(
        Array.from({ length: count }, (_, k) => {
          const engine = createEngine();
          engines.push(engine);
          const at = (n) => Math.round((n * fens.length) / count);
          return run(engine, at(k), at(k + 1));
        }),
      );
      return cancelled ? null : evals;
    } finally {
      engines.forEach((e) => e.terminate());
    }
  })();

  return {
    promise,
    cancel() {
      cancelled = true;
      engines.forEach((e) => e.terminate());
    },
  };
}

/** Grade each main-line move. Entry i describes the move that led to nodes[i]. */
export function gradeGame(nodes, evals) {
  const grades = [null];
  let inBook = true;
  for (let i = 1; i < nodes.length; i++) {
    const before = evals[i - 1];
    const after = evals[i];
    inBook &&= Boolean(openingAt(nodes[i].fen));
    grades.push(
      before && after
        ? gradeMove({
            before: before.score,
            after: after.score,
            color: nodes[i].color,
            played: nodes[i].uci,
            best: before.best,
            legalMoves: new Chess(nodes[i - 1].fen).moves().length,
            inBook,
          })
        : null,
    );
  }
  return grades;
}

export function summarise(nodes, evals, grades) {
  const counts = { w: {}, b: {} };
  grades.forEach((g, i) => {
    if (g) counts[nodes[i].color][g] = (counts[nodes[i].color][g] ?? 0) + 1;
  });
  return {
    accuracy: gameAccuracy(evals.map((e) => e.score), turnOf(nodes[0].fen)),
    counts,
    moments: grades.flatMap((g, i) => (isError(g) ? [i] : [])),
  };
}
