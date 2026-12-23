// The game or position open on the analysis board.
import { batch, computed, effect, signal } from "@preact/signals";
import { Engine } from "./lib/engine.js";
import { evaluatePositions, gradeGame, summarise } from "./lib/analysis.js";
import { gradeMove } from "./lib/score.js";
import { addMove, createRoot, lastOf, mainLine, pathTo, removeBranch, uciToMove } from "./lib/tree.js";
import { buildTree } from "./lib/pgn.js";
import { openingOf } from "./lib/openings.js";
import { playMove } from "./lib/sound.js";
import { Chess } from "chess.js";
import { getGame, markActive, openingsReady, settings, updateGame } from "./store.js";
import { digest } from "./lib/insights.js";

export const game = signal(null); // null while exploring a loose position
export const node = signal(createRoot());
export const orientation = signal("w");
export const revision = signal(0); // bumped whenever the tree changes shape
export const engineOn = signal(true);
export const engineError = signal(null);
export const progress = signal(null); // { done, total } while a report is running
export const evals = signal(null); // main-line evaluations, null until the report is done
export const partial = signal([]); // evaluations so far, for the graph
export const live = signal(null); // { node, lines, depth }

let root = node.value;
let report = null;
const known = new Map(); // node id -> { score, best, pv, depth }

export const line = computed(() => (revision.value, mainLine(root)));

export const grades = computed(() => {
  openingsReady.value;
  return evals.value && line.value.length >= evals.value.length ? gradeGame(line.value.slice(0, evals.value.length), evals.value) : null;
});

export const summary = computed(() =>
  grades.value ? summarise(line.value.slice(0, evals.value.length), evals.value, grades.value) : null,
);

export const opening = computed(() => {
  openingsReady.value;
  return openingOf(pathTo(node.value).map((n) => n.fen));
});

/** What we know about a position, from the report or from live analysis. */
export const evalOf = (n) => {
  live.value;
  return known.get(n?.id) ?? null;
};

/** Grade for the move into a node, whether it is in the report or a variation. */
export function gradeOf(n) {
  if (!n?.parent) return null;
  const g = n.main && grades.value?.[n.ply];
  if (g) return g;
  const before = evalOf(n.parent);
  const after = evalOf(n);
  if (!before || !after || Math.min(before.depth, after.depth) < 10) return null;
  return gradeMove({
    before: before.score,
    after: after.score,
    color: n.color,
    played: n.uci,
    best: before.best,
    legalMoves: new Chess(n.parent.fen).moves().length,
  });
}

// Opening things

function start(newRoot, at) {
  stopReport();
  known.clear();
  root = newRoot;
  batch(() => {
    evals.value = null;
    partial.value = [];
    live.value = null;
    node.value = at;
    revision.value++;
  });
}

export function openGame(id) {
  const saved = getGame(id);
  if (!saved) return false;
  if (game.value?.id === id) return true;
  const tree = buildTree(saved);
  batch(() => {
    game.value = saved;
    orientation.value = saved.you ?? "w";
    start(tree, tree);
  });
  if (saved.analysis?.evals.length === saved.moves.length + 1) useEvals(saved.analysis.evals, saved.analysis.depth);
  else runReport();
  return true;
}

export function openPosition(fen) {
  const r = createRoot(fen);
  batch(() => {
    game.value = null;
    orientation.value = "w";
    start(r, r);
  });
}

function useEvals(list, depth) {
  mainLine(root).forEach((n, i) => list[i] && known.set(n.id, { ...list[i], depth }));
  batch(() => {
    evals.value = list;
    partial.value = list;
  });
}

/** Add what the library, insights and training need to a finished set of evaluations. */
export function finishAnalysis(saved, { depth, evals: list }) {
  const nodes = mainLine(buildTree(saved));
  const { accuracy } = summarise(nodes, list, gradeGame(nodes, list));
  // Without the opening names a digest would miss book moves, so leave it for later.
  return { depth, evals: list, accuracy, ...(openingsReady.value ? { digest: digest(saved, list) } : {}) };
}

// Reports

export function runReport() {
  const current = game.value;
  if (!current) return;
  stopReport();
  const nodes = mainLine(root).slice(0, current.moves.length + 1);
  const { depth } = settings.value;
  engineError.value = null;
  evals.value = null;
  progress.value = { done: 0, total: nodes.length };
  const job = (report = evaluatePositions(
    nodes.map((n) => n.fen),
    {
      depth,
      onProgress(list, done) {
        batch(() => {
          partial.value = [...list];
          progress.value = { done, total: nodes.length };
        });
      },
    },
  ));
  job.promise
    .then((list) => {
      if (!list || report !== job) return;
      const analysis = { depth, evals: list };
      batch(() => {
        useEvals(list, depth);
        updateGame(current.id, { analysis: finishAnalysis(current, analysis) });
        markActive("review");
        progress.value = null;
      });
    })
    .catch((e) => {
      if (report !== job) return;
      batch(() => {
        engineError.value = e.message;
        progress.value = null;
      });
    });
}

export function stopReport() {
  report?.cancel();
  report = null;
  progress.value = null;
}

export function setYou(you) {
  updateGame(game.value.id, { you });
  game.value = { ...game.value, you };
  if (you) orientation.value = you;
}

// Moving around

export function goTo(n, { sound = true } = {}) {
  if (!n || n === node.value) return;
  const forward = n.parent === node.value;
  node.value = n;
  if (sound && forward) playMove(n);
}
export const next = () => goTo(node.value.children[0]);
export const back = () => goTo(node.value.parent);
export const first = () => goTo(root);
export const last = () => goTo(lastOf(node.value));
export const flip = () => (orientation.value = orientation.value === "w" ? "b" : "w");

export function playUci(uci) {
  const child = addMove(node.value, uciToMove(uci));
  if (!child) return false;
  revision.value++;
  goTo(child);
  return true;
}

/** Add a line of moves from a position and step to its first move (or `upTo`). */
export function playLine(from, ucis, upTo = 0) {
  let n = from;
  let target = null;
  ucis.forEach((uci, i) => {
    n = n && addMove(n, uciToMove(uci));
    if (i === upTo) target = n;
  });
  revision.value++;
  goTo(target);
}

export function deleteVariation(n) {
  let top = n;
  while (top.parent && !top.parent.main) top = top.parent;
  const inside = pathTo(node.value).includes(top);
  const parent = removeBranch(top);
  revision.value++;
  if (inside) goTo(parent);
}

export const getRoot = () => root;

// Live analysis follows whatever position is on the board

const watching = signal(false);
export const watch = (on) => (watching.value = on);
let engine = null;
let search = null;
let timer;

export function retryEngine() {
  engine?.terminate();
  engine = null;
  engineError.value = null;
  if (game.value && !evals.value) runReport();
}

effect(() => {
  const n = node.value;
  const { depth, lines } = settings.value;
  const on = watching.value && engineOn.value && !engineError.value;
  clearTimeout(timer);
  search?.stop();
  search = null;
  if (!on) return;
  timer = setTimeout(() => {
    engine ??= new Engine({ hash: 64 });
    const mine = (search = engine.search({
      fen: n.fen,
      depth: depth + 2,
      multipv: lines,
      onInfo: ({ lines, depth }) => {
        if (search !== mine) return;
        show(n, lines, depth);
      },
    }));
    mine.result
      .then((r) => r && search === mine && show(n, r.lines, r.depth, true))
      .catch((e) => (engineError.value = e.message));
  }, 90);
});

function show(n, lines, depth, done = false) {
  if (!lines.length) return;
  const old = known.get(n.id);
  // The report already scored main-line positions; keep its numbers so grades don't flicker.
  if (!old || (depth >= old.depth && !(n.main && evals.value?.[n.ply]))) {
    known.set(n.id, { score: lines[0].score, best: lines[0].pv[0] ?? null, pv: lines[0].pv, depth });
  }
  live.value = { node: n, lines: [...lines], depth, done };
}
