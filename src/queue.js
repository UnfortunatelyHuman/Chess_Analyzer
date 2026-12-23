// Reviews games one after another in the background. A game you are looking at
// always comes first: its report takes the engine, and the queue waits.
import { effect, signal } from "@preact/signals";
import { evaluatePositions } from "./lib/analysis.js";
import { mainLine } from "./lib/tree.js";
import { buildTree } from "./lib/pgn.js";
import { finishAnalysis, progress } from "./session.js";
import { games, getGame, notify, settings, updateGame } from "./store.js";

export const queue = signal([]); // game ids still to do, the current one first
export const batch = signal(null); // { done, total, part } for the whole run
let job = null;

export const needsReview = (g) => g.analysis?.evals.length !== g.moves.length + 1;

export function enqueue(ids) {
  const fresh = ids.filter((id) => !queue.value.includes(id) && needsReview(getGame(id)));
  if (!fresh.length) return 0;
  queue.value = [...queue.value, ...fresh];
  batch.value = { done: batch.value?.done ?? 0, total: (batch.value?.total ?? 0) + fresh.length, part: 0 };
  return fresh.length;
}

export function clearQueue() {
  stop();
  queue.value = [];
  batch.value = null;
}

function stop() {
  job?.cancel();
  job = null;
}

function advance() {
  queue.value = queue.value.slice(1);
  if (queue.value.length) batch.value = { ...batch.value, done: batch.value.done + 1, part: 0 };
  else {
    const n = batch.value.total;
    batch.value = null;
    notify(n === 1 ? "The game has been reviewed." : `${n} games reviewed.`, { label: "See insights", run: () => (location.hash = "#/insights") });
  }
}

effect(() => {
  const id = queue.value[0];
  if (progress.value) return stop();
  if (!id || job) return;
  const game = games.peek().find((g) => g.id === id);
  if (!game || !needsReview(game)) return void queueMicrotask(advance);
  const { depth } = settings.peek();
  const fens = mainLine(buildTree(game)).map((n) => n.fen);
  const mine = (job = evaluatePositions(fens, {
    depth,
    onProgress: (_, done) => job === mine && batch.value && (batch.value = { ...batch.value, part: done / fens.length }),
  }));
  mine.promise
    .then((evals) => {
      if (job !== mine || !evals) return;
      job = null;
      if (getGame(id)) updateGame(id, { analysis: finishAnalysis(getGame(id), { depth, evals }) });
      advance();
    })
    .catch((e) => {
      if (job !== mine) return;
      clearQueue();
      notify(e.message);
    });
});
