// The rules for solving a position, shared by every kind of exercise.
//
// An exercise is { key, fen, setup?, line, previous? }: `setup` is a move the
// opponent makes first, and `line` alternates your moves with the replies.
// `judge(node)` may accept a move that isn't in the line.
import { useEffect, useRef, useState } from "preact/hooks";
import { Chess } from "chess.js";
import { addMove, createRoot, turnOf, uciToMove } from "../lib/tree.js";
import { play, playMove } from "../lib/sound.js";

/** Use inside a component keyed by exercise.key, so each one starts fresh. */
export function useSolver(exercise, { onResult, judge = null, retry = true }) {
  const start = useRef(null);
  start.current ??= createRoot(exercise.fen);
  const [state, setState] = useState({ node: start.current, step: 0, phase: exercise.setup ? "setup" : "try", text: "" });
  const [hint, setHint] = useState(0); // 0 none, 1 which piece, 2 the move
  const reported = useRef(false);
  const timers = useRef([]);
  const alive = useRef(true);
  const later = (ms, fn) => timers.current.push(setTimeout(fn, ms));
  const report = (outcome) => {
    if (reported.current) return;
    reported.current = true;
    onResult?.(outcome);
  };

  useEffect(() => {
    if (exercise.setup) {
      later(450, () => {
        const node = addMove(start.current, uciToMove(exercise.setup));
        playMove(node);
        setState({ node, step: 0, phase: "try", text: "" });
      });
    }
    return () => {
      alive.current = false;
      timers.current.forEach(clearTimeout);
    };
  }, []);

  const color = exercise.setup ? (turnOf(exercise.fen) === "w" ? "b" : "w") : turnOf(exercise.fen);

  const solved = (node, text = "") => {
    report(hint ? "helped" : "solved");
    play("right");
    setState({ node, step: exercise.line.length, phase: "solved", text });
  };
  const wrong = (from, node, step, text) => {
    report("failed");
    play("wrong");
    setState({ node, from, step, phase: "wrong", text });
    if (retry && !text) later(700, () => setState((s) => (s.phase === "wrong" ? { node: from, step, phase: "try", text: "", missed: true } : s)));
  };

  const accept = (node, step) => {
    setHint((h) => (h ? 0.5 : 0)); // the hint is used up but still counts as help
    const reply = exercise.line[step + 1];
    if (!reply) return solved(node, exercise.why);
    setState({ node, step: step + 1, phase: "reply", text: "" });
    later(380, () => {
      const next = addMove(node, uciToMove(reply));
      playMove(next);
      setState({ node: next, step: step + 2, phase: "try", text: "" });
    });
  };

  const onMove = (uci) => {
    if (state.phase !== "try") return false;
    const { node: from, step } = state;
    const node = addMove(from, uciToMove(uci));
    if (!node) return false;
    playMove(node);
    if (node.uci === exercise.line[step]) return void accept(node, step);
    if (new Chess(node.fen).isCheckmate()) return void solved(node, exercise.why);
    if (!judge) return void wrong(from, node, step, "");
    setState({ node, from, step, phase: "checking", text: "" });
    judge(node).then((r) => {
      if (!alive.current) return;
      if (r.ok) solved(node, r.text);
      else wrong(from, node, step, r.text);
    });
  };

  const again = () => setState((s) => ({ node: s.from, step: s.step, phase: "try", text: "", missed: true }));

  /** Play the rest of the solution out on the board. */
  const reveal = () => {
    report("failed");
    timers.current.forEach(clearTimeout);
    let node = state.from ?? state.node;
    let { step } = state;
    const tick = () => {
      node = addMove(node, uciToMove(exercise.line[step++]));
      playMove(node);
      const done = step >= exercise.line.length;
      setState({ node, step, phase: done ? "shown" : "showing", text: done ? (exercise.why ?? "") : "" });
      if (!done) later(750, tick);
    };
    tick();
  };

  const answer = state.phase === "try" ? exercise.line[state.step] : null;
  const arrows = hint >= 1 && answer ? [{ uci: hint >= 2 ? answer : answer.slice(0, 2).repeat(2), brush: "green" }] : [];
  const { node, phase } = state;
  return {
    ...state,
    color,
    onMove,
    again,
    reveal,
    hint,
    askHint: () => setHint((h) => (h >= 1 ? 2 : 1)),
    over: phase === "solved" || phase === "shown",
    board: {
      fen: node.fen,
      lastMove: node.uci ?? exercise.previous ?? null,
      orientation: color,
      movable: phase === "try" ? color : null,
      onMove,
      arrows,
      grade: phase === "solved" ? "best" : phase === "wrong" ? "mistake" : null,
    },
  };
}
