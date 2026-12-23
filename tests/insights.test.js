import test from "node:test";
import assert from "node:assert/strict";
import { digest, insights, mistakeExercise, mistakesIn } from "../src/lib/insights.js";
import { parsePgn } from "../src/lib/pgn.js";
import { parseLink } from "../src/lib/sources.js";

// Fool's mate: White's g4 allows mate in one.
const fool = parsePgn("1. f3 e5 2. g4 Qh4# 0-1");
const evals = [
  { score: { cp: 30 }, best: "e2e4", pv: ["e2e4"] },
  { score: { cp: -40 }, best: "e7e5", pv: ["e7e5"] },
  { score: { cp: -40 }, best: "e2e4", pv: ["e2e4"] },
  { score: { mate: -1 }, best: "d8h4", pv: ["d8h4"] },
  { score: { mate: 0, winner: "b" }, best: null, pv: [] },
];
const reviewed = (you, id) => ({ ...fool, id, addedAt: 1, you, analysis: { depth: 16, evals, accuracy: { w: 40, b: 99 }, digest: digest(fool, evals) } });

test("a digest names the blunder and why it was one", () => {
  const d = digest(fool, evals);
  assert.equal(d.grades.length, 5);
  assert.equal(d.grades[3], "x");
  assert.equal(d.kinds[3], "allowedMate");
});

test("totals count only your own moves", () => {
  const d = insights([reviewed("w", "a"), reviewed("b", "b"), reviewed(null, "c")]);
  assert.equal(d.games, 2);
  assert.equal(d.white.score, 0);
  assert.equal(d.black.score, 1);
  assert.deepEqual(d.kinds, [["allowedMate", 1]]);
  assert.equal(d.phases.opening.moves, 4);
});

test("mistakes come back as the position before them", () => {
  assert.equal(mistakesIn(reviewed("b", "b")).length, 0);
  const [m] = mistakesIn(reviewed("w", "a"));
  assert.equal(m.key, "a:3");
  const e = mistakeExercise(m);
  assert.equal(e.played, "g2g4");
  assert.deepEqual(e.line, ["e2e4"]);
  assert.match(e.prompt, /2\. g4/);
});

test("game links are recognised", () => {
  assert.deepEqual(parseLink("https://lichess.org/AbCd1234"), { site: "lichess", id: "AbCd1234" });
  assert.deepEqual(parseLink("look https://lichess.org/AbCd1234wxyz ok"), { site: "lichess", id: "AbCd1234" });
  assert.deepEqual(parseLink("https://lichess.org/game/AbCd1234"), { site: "lichess", id: "AbCd1234" });
  assert.deepEqual(parseLink("https://lichess.org/AbCd1234/black#12"), { site: "lichess", id: "AbCd1234" });
  assert.deepEqual(parseLink("https://www.chess.com/game/live/123456789"), { site: "chess.com", id: "123456789" });
  assert.deepEqual(parseLink("https://www.chess.com/live/game/123456789?username=x"), { site: "chess.com", id: "123456789" });
  assert.equal(parseLink("https://lichess.org/training/fork1234"), null);
  assert.equal(parseLink("1. e4 e5"), null);
});
