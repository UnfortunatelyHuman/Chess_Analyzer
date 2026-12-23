import test from "node:test";
import assert from "node:assert/strict";
import { formatScore, gameAccuracy, gradeMove, moveAccuracy, winPercent } from "../src/lib/score.js";

test("winning chances are symmetric and mates are decisive", () => {
  assert.equal(winPercent({ cp: 0 }), 50);
  assert.ok(Math.abs(winPercent({ cp: 150 }) + winPercent({ cp: -150 }) - 100) < 1e-9);
  assert.equal(winPercent({ mate: 4 }), 100);
  assert.equal(winPercent({ mate: -4 }), 0);
  assert.equal(winPercent({ mate: 0, winner: "b" }), 0);
});

test("scores read naturally", () => {
  assert.equal(formatScore({ cp: 134 }), "+1.3");
  assert.equal(formatScore({ cp: -50 }), "−0.5");
  assert.equal(formatScore({ cp: -2 }), "0.0");
  assert.equal(formatScore({ mate: -3 }), "−M3");
});

test("moves are graded from the mover's side", () => {
  const drop = { before: { cp: 50 }, after: { cp: -300 }, played: "a2a3", best: "e2e4" };
  assert.equal(gradeMove({ ...drop, color: "w" }), "blunder");
  assert.equal(gradeMove({ ...drop, color: "b" }), "good");
  assert.equal(gradeMove({ ...drop, color: "w", played: "e2e4" }), "best");
  assert.equal(gradeMove({ ...drop, color: "w", legalMoves: 1 }), "forced");
});

test("walking into mate is a blunder; staying in a lost position is not", () => {
  const base = { played: "g8f6", best: "g7g6", color: "b" };
  assert.equal(gradeMove({ ...base, before: { cp: 20 }, after: { mate: 1 } }), "blunder");
  assert.equal(gradeMove({ ...base, before: { mate: 5 }, after: { mate: 3 } }), "good");
});

test("accuracy", () => {
  assert.equal(moveAccuracy(50, 60), 100);
  assert.ok(moveAccuracy(60, 30) < 30);
  const flat = Array(21).fill({ cp: 20 });
  assert.deepEqual(gameAccuracy(flat), { w: 100, b: 100 });
  const blunder = flat.map((s, i) => (i > 9 ? { cp: 800 } : s)); // Black's 5th move
  const acc = gameAccuracy(blunder);
  assert.equal(acc.w, 100);
  assert.ok(acc.b < 75, `got ${acc.b}`);
});
