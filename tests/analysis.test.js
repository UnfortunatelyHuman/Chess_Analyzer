import test from "node:test";
import assert from "node:assert/strict";
import { nodeWorker } from "./helpers.js";
import { Engine, parseInfo } from "../src/lib/engine.js";
import { evaluatePositions, gradeGame, summarise } from "../src/lib/analysis.js";
import { explain, materialSwing } from "../src/lib/coach.js";
import { buildTree, parsePgn } from "../src/lib/pgn.js";
import { mainLine, START_FEN } from "../src/lib/tree.js";
import { openingOf } from "../src/lib/openings.js";

/** A scripted worker, so message ordering can be checked exactly. */
function fakeWorker() {
  const w = { sent: [], postMessage: (m) => w.sent.push(m), terminate() {} };
  w.say = (line) => w.onmessage({ data: line });
  w.boot = () => (w.say("uciok"), w.say("readyok"));
  w.gos = () => w.sent.filter((m) => m.startsWith("go")).length;
  return w;
}

const BLACK_TO_MOVE = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

test("scores are converted to White's point of view", () => {
  const line = "info depth 9 seldepth 10 multipv 2 score cp 40 nodes 1 pv e7e5 g1f3";
  assert.deepEqual(parseInfo(line, BLACK_TO_MOVE).score, { cp: -40 });
  assert.deepEqual(parseInfo(line, START_FEN).score, { cp: 40 });
  assert.equal(parseInfo(line, START_FEN).multipv, 2);
});

test("a new search waits for the old one to finish, and never inherits its output", async () => {
  const w = fakeWorker();
  const engine = new Engine({ createWorker: () => w });
  w.boot();
  const seen = [];
  const a = engine.search({ fen: START_FEN, depth: 20, onInfo: () => seen.push("a") });
  const b = engine.search({ fen: BLACK_TO_MOVE, depth: 20, onInfo: () => seen.push("b") });
  a.stop();
  assert.equal(w.gos(), 1);
  w.say("info depth 5 multipv 1 score cp 10 pv e2e4"); // late output from a
  w.say("bestmove e2e4");
  assert.equal(w.gos(), 2);
  w.say("info depth 5 multipv 1 score cp 10 pv e7e5");
  w.say("bestmove e7e5");
  assert.deepEqual(seen, ["b"]);
  assert.equal((await a.result).best, "e2e4");
  assert.deepEqual((await b.result).lines[0].score, { cp: -10 });
});

test("queued searches can be dropped, and failures are reported", async () => {
  const w = fakeWorker();
  const engine = new Engine({ createWorker: () => w });
  const a = engine.search({ fen: START_FEN, depth: 5 });
  a.stop();
  assert.equal(await a.result, null);
  const b = engine.search({ fen: START_FEN, depth: 5 });
  w.onerror({});
  await assert.rejects(b.result, /couldn't start/);
});

test("material swings only count once captures settle", () => {
  // 1. Rxd5 exd5 loses the exchange of rook for pawn
  const fen = "4k3/8/4p3/3p4/8/8/8/3RK3 w - - 0 1";
  assert.equal(materialSwing(fen, ["d1d5", "e6d5", "e1e2"], "w"), -4);
  assert.equal(materialSwing(fen, ["d1d5", "e6d5"], "w"), 0); // line cut off mid-exchange
});

const analyse = async (pgn, depth) => {
  const nodes = mainLine(buildTree(parsePgn(pgn)));
  const evals = await evaluatePositions(
    nodes.map((n) => n.fen),
    { depth, workers: 2, createEngine: () => new Engine({ createWorker: nodeWorker }) },
  ).promise;
  const grades = gradeGame(nodes, evals);
  return { nodes, evals, grades, ...summarise(nodes, evals, grades) };
};

test("Scholar's Mate: the move that allows mate is the blunder", { timeout: 60000 }, async () => {
  const r = await analyse("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#", 12);
  assert.equal(r.grades[6], "blunder");
  assert.equal(r.grades[7], "best");
  assert.ok(r.accuracy.b < r.accuracy.w);
  const note = explain({ node: r.nodes[6], before: r.evals[5], after: r.evals[6], grade: "blunder" });
  assert.match(note.detail, /Nf6 allows mate next move/);
  assert.notEqual(note.best, "Nf6");
  assert.match(note.bestLine, /^3…/);
  assert.match(explain({ node: r.nodes[7], before: r.evals[6], after: r.evals[7], grade: "best" }).headline, /Checkmate/);
});

test("hanging a queen is explained as losing a queen", { timeout: 60000 }, async () => {
  const r = await analyse("1. e4 e5 2. Nf3 Nc6 3. Bc4 Qg5 4. Nxg5 Nh6", 12);
  assert.equal(r.grades[6], "blunder");
  const args = { node: r.nodes[6], before: r.evals[5], after: r.evals[6], grade: "blunder" };
  assert.match(explain(args).detail, /Black loses a queen/);
  assert.match(explain({ ...args, you: "b" }).detail, /you lose a queen/);
});

test("no material claim that the score contradicts", () => {
  const nodes = mainLine(buildTree(parsePgn("1. e4 d5 2. exd5")));
  const say = (cp) => explain({ node: nodes[3], before: { score: { cp }, best: "e4d5", pv: ["e4d5", "c7c6", "g1f3"] }, after: { score: { cp }, best: "c7c6", pv: ["c7c6", "g1f3", "g8f6"] }, grade: "best" }).detail;
  assert.doesNotMatch(say(20), /wins/);
  assert.match(say(120), /wins a pawn/);
});

test("openings are named", () => {
  const fens = mainLine(buildTree(parsePgn("1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6"))).map((n) => n.fen);
  assert.match(openingOf(fens).name, /Najdorf/);
});
