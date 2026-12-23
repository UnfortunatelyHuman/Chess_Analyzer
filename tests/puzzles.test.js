import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { nextRating, pickPuzzle, puzzleById, setPuzzles, THEMES, toExercise } from "../src/lib/puzzles.js";
import { uciToMove } from "../src/lib/tree.js";

const raw = JSON.parse(readFileSync(new URL("../data/puzzles.json", import.meta.url)));
setPuzzles(raw);

test("every puzzle can be played to the end, and ends on the solver's move", () => {
  for (const [id] of raw.puzzles) {
    const p = puzzleById(id);
    const chess = new Chess(p.fen);
    for (const uci of p.moves) assert.doesNotThrow(() => chess.move(uciToMove(uci)), `${id} ${uci}`);
    assert.equal(p.moves.length % 2, 0, id);
    if (p.themes.some((t) => t.startsWith("mateIn"))) assert.ok(chess.isCheckmate(), `${id} should end in mate`);
  }
});

test("every theme has a name and enough puzzles", () => {
  assert.deepEqual([...raw.themes].sort(), Object.keys(THEMES).sort());
  const counts = raw.themes.map((_, i) => raw.puzzles.filter((p) => p[4].includes(i)).length);
  assert.ok(Math.min(...counts) >= 40, `smallest theme has ${Math.min(...counts)}`);
});

test("picks are near the rating, unseen, and on theme", () => {
  const first = pickPuzzle({ rating: 1500 });
  assert.ok(Math.abs(first.rating - 1500) < 60);
  for (let i = 0; i < 30; i++) assert.notEqual(pickPuzzle({ rating: 1500, seen: { [first.id]: 1 } }).id, first.id);
  assert.ok(pickPuzzle({ rating: 900, theme: "fork" }).themes.includes("fork"));
  const all = Object.fromEntries(raw.puzzles.map(([id]) => [id, 1]));
  assert.ok(pickPuzzle({ rating: 1500, seen: all }), "starts over once everything has been seen");
});

test("solving raises the rating and failing lowers it, by more when it's a surprise", () => {
  assert.ok(nextRating(1000, 1000, true, 0) > 1000);
  assert.ok(nextRating(1000, 1000, false, 0) < 1000);
  assert.ok(nextRating(1000, 1400, true, 0) > nextRating(1000, 700, true, 0));
  assert.ok(nextRating(1000, 1000, true, 100) < nextRating(1000, 1000, true, 0));
});

test("an exercise starts with the opponent's move", () => {
  const e = toExercise(pickPuzzle({ rating: 1200, theme: "mateIn2" }));
  assert.equal(e.line.length, 3);
  assert.ok(new Chess(e.fen).move(uciToMove(e.setup)));
});
