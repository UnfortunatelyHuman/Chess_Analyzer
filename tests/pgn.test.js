import test from "node:test";
import assert from "node:assert/strict";
import { buildTree, parseInput, parsePgn, splitPgn, toPgn } from "../src/lib/pgn.js";
import { addMove, gameEnd, lastOf, mainLine, material, needsPromotion, START_FEN, legalDests, lineText } from "../src/lib/tree.js";

const CHESSCOM = `[Event "Live Chess"]
[White "alice"]
[Black "bob"]
[Result "1-0"]
[WhiteElo "1500"]
[TimeControl "600"]

1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:50]} 2. Qh5 {[%clk 0:09:40]} 2... Nc6 {[%clk 1:09:41]} 3. Bc4 Nf6 4. Qxf7# 1-0`;

test("reads players, result and clocks", () => {
  const g = parsePgn(CHESSCOM);
  assert.equal(g.white, "alice");
  assert.equal(g.whiteElo, "1500");
  assert.equal(g.result, "1-0");
  assert.equal(g.moves.length, 7);
  assert.deepEqual(g.clocks.slice(0, 5), ["09:58", "09:50", "09:40", "1:09:41", null]);
});

test("accepts bare moves, and headers with no blank line", () => {
  assert.equal(parsePgn("1. e4 e5 2. Nf3").moves.length, 3);
  assert.equal(parsePgn('[White "A"]\n[Black "B"]\n1. e4 e5').white, "A");
  assert.equal(parsePgn('[White "A"] [Black "B"] 1. e4 e5 *').black, "B");
});

test("keeps the main line when variations are present", () => {
  const g = parsePgn("1. e4 (1. d4 d5 (1... Nf6)) 1... e5 $1 {a comment} 2. Nf3 *");
  assert.deepEqual(g.moves, ["e2e4", "e7e5", "g1f3"]);
});

test("starts from the FEN header, including Black to move", () => {
  const g = parsePgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4p3/K7 b - - 0 40"]\n\n40... e1=Q+ 41. Ka2 *');
  const root = buildTree(g);
  assert.equal(root.fen, "4k3/8/8/8/8/8/4p3/K7 b - - 0 40");
  assert.equal(root.children[0].uci, "e2e1q");
  assert.match(toPgn(g, root), /40\.\.\. e1=Q\+ 41\. Ka2/);
});

test("splits files holding several games", () => {
  assert.equal(splitPgn(`${CHESSCOM}\n\n${CHESSCOM}\n`).length, 2);
  const r = parseInput(`${CHESSCOM}\n\n[White "x"]\n\n1. e4 e4 *`);
  assert.equal(r.games.length, 1);
  assert.equal(r.errors.length, 1);
});

test("explains bad input", () => {
  assert.throws(() => parseInput("1. e4 Ke4"), /isn't a legal move|doesn't read/);
  assert.throws(() => parseInput("hello there"), /doesn't read|No game|no moves/);
  assert.throws(() => parseInput("8/8/8/8/8/8/8/8 w - - 0 1"), /isn't valid/);
  assert.throws(() => parsePgn('[Variant "Atomic"]\n\n1. e4 e5'), /Atomic/);
});

test("recognises a FEN", () => {
  assert.deepEqual(parseInput(START_FEN), { fen: START_FEN });
  assert.ok(parseInput("4k3/8/8/8/8/8/8/K6R w - -").fen.endsWith("0 1"));
});

test("round-trips variations, clocks and odd names through PGN", () => {
  const g = parsePgn(CHESSCOM);
  g.white = 'Al "Ace" Ice';
  const root = buildTree(g);
  const alt = addMove(root.children[0], "c5");
  addMove(alt, "Nf3");
  const text = toPgn(g, root, [null, null, null, { grade: "inaccuracy", score: { cp: -20 } }]);
  assert.match(text, /2\. Qh5 \$6 \{\s\[%eval -0\.20\]/);
  assert.match(text, /\(1\.\.\. c5 2\. Nf3\)/);
  const back = parsePgn(text);
  assert.deepEqual(back.moves, g.moves);
  assert.deepEqual(back.clocks, g.clocks);
});

test("the tree reuses moves and marks variations", () => {
  const root = buildTree(parsePgn("1. e4 e5 2. Nf3"));
  const e4 = root.children[0];
  assert.equal(addMove(root, { from: "e2", to: "e4" }), e4);
  const d4 = addMove(root, "d4");
  assert.equal(d4.main, false);
  assert.equal(addMove(d4, "d5").main, false);
  assert.equal(addMove(root, "e5"), null);
  assert.equal(mainLine(root).length, 4);
  assert.equal(addMove(lastOf(root), "Nc6").main, true);
});

test("board helpers", () => {
  assert.equal(legalDests(START_FEN).get("g1").length, 2);
  assert.equal(needsPromotion("7k/P7/8/8/8/8/8/K7 w - - 0 1", "a7", "a8"), true);
  assert.equal(material("4k3/8/8/8/8/8/8/K6R w - - 0 1").balance, 5);
  assert.equal(gameEnd("7k/5Q2/8/8/8/8/8/K7 b - - 0 1").reason, "stalemate");
  assert.equal(gameEnd(START_FEN), null);
  assert.equal(lineText(START_FEN, ["e2e4", "e7e5", "g1f3"]), "1. e4 e5 2. Nf3");
});
