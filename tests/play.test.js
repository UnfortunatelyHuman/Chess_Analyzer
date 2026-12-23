import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { nodeWorker } from "./helpers.js";
import { Engine } from "../src/lib/engine.js";
import { LESSONS } from "../src/lib/lessons.js";
import { matesFor, winPercentFor } from "../src/lib/score.js";

test("every lesson's answer is legal and holds up against the engine", { timeout: 60000 }, async (t) => {
  const engine = new Engine({ createWorker: nodeWorker });
  t.after(() => engine.terminate());
  for (const { id, fen, answer } of LESSONS) {
    const chess = new Chess(fen);
    const best = (await engine.search({ fen, depth: 14 }).result).lines[0].score;
    chess.move({ from: answer.slice(0, 2), to: answer.slice(2, 4), promotion: answer[4] });
    const after = (await engine.search({ fen: chess.fen(), depth: 14 }).result).lines[0].score;
    assert.ok(winPercentFor(best, "w") - winPercentFor(after, "w") < 4, `${id}: ${JSON.stringify([best, after])}`);
    assert.ok(winPercentFor(after, "w") > 80 || matesFor(after, "w"), `${id} should be winning: ${JSON.stringify(after)}`);
  }
});
