import test from "node:test";
import assert from "node:assert/strict";
import { reaction, RIVALS } from "../src/lib/cast.js";
import { addMove, createRoot, uciToMove } from "../src/lib/tree.js";
import { drawPiece, SHAPES } from "../src/lib/shapes.js";

test("every level has someone to play, with something to say", () => {
  assert.equal(RIVALS.length, 7); // one per entry of LEVELS in match.js, which needs a browser
  for (const r of RIVALS) {
    assert.ok(SHAPES[r.role], r.name);
    for (const kind of ["hello", "takes", "loses", "checks", "checked", "castles", "quiet", "won", "lost", "drew"]) assert.ok(r[kind]?.length, `${r.name} ${kind}`);
    assert.match(drawPiece(r.role, { fill: "#fff", shade: "#eee", line: "#000", face: { mood: "shocked" } }), /class="eye"/);
  }
});

test("opponents react to what happened, from their own side", () => {
  const pip = RIVALS[0];
  const play = (n, ...moves) => moves.reduce((at, uci) => addMove(at, uciToMove(uci)), n);
  const taken = play(createRoot(), "e2e4", "d7d5", "e4d5");
  assert.ok(pip.loses.includes(reaction(pip, { node: taken, you: "w" }).text));
  assert.ok(pip.takes.includes(reaction(pip, { node: taken, you: "b" }).text));
  const check = play(createRoot(), "e2e4", "f7f6", "d1h5");
  assert.equal(reaction(pip, { node: check, you: "w" }).mood, "shocked");
  assert.equal(reaction(pip, { node: check, you: "b" }).mood, "happy");
  assert.ok(pip.lost.includes(reaction(pip, { node: check, you: "w", over: { result: "1-0" } }).text));
  assert.ok(pip.won.includes(reaction(pip, { node: check, you: "b", over: { result: "1-0" } }).text));
});
