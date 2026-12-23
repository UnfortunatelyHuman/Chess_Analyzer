import { html } from "htm/preact";
import { computed } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";
import { Chess } from "chess.js";
import { games, openingsReady, practice, recordPractice } from "../store.js";
import { gradeGame } from "../lib/analysis.js";
import { Engine } from "../lib/engine.js";
import { formatScore, matesFor, winPercentFor } from "../lib/score.js";
import { LESSONS } from "../lib/lessons.js";
import { addMove, createRoot, lineText, mainLine, moveLabel, turnOf, uciToMove } from "../lib/tree.js";
import { buildTree } from "../lib/pgn.js";
import { play, playMove } from "../lib/sound.js";
import { Board } from "../components/board.js";
import { MiniBoard } from "../components/mini-board.js";
import { Icon } from "../components/icons.js";

/** Every mistake and blunder from reviewed games (yours only, where we know which side you were). */
const puzzles = computed(() => {
  openingsReady.value;
  return games.value.flatMap((game) => {
    const evals = game.analysis?.evals;
    if (evals?.length !== game.moves.length + 1) return [];
    const nodes = mainLine(buildTree(game));
    return gradeGame(nodes, evals).flatMap((grade, i) => {
      if (grade !== "mistake" && grade !== "blunder") return [];
      if (game.you && nodes[i].color !== game.you) return [];
      const before = nodes[i - 1];
      return [{
        key: `${game.id}:${i}`, gameId: game.id, fen: before.fen, previous: before.uci, answer: evals[i - 1].best, pv: evals[i - 1].pv, score: evals[i - 1].score,
        title: `${game.white} against ${game.black}`, played: `${moveLabel(nodes[i])} ${nodes[i].san}`, playedUci: nodes[i].uci,
      }];
    });
  });
});

const isDue = (p) => (practice.value[p.key]?.due ?? 0) <= Date.now();

const lessonPuzzle = (l) => ({ key: `lesson:${l.id}`, fen: l.fen, previous: null, answer: l.answer, pv: [l.answer], title: l.title, goal: l.goal, why: l.why });

export function Train({ param }) {
  const [queue, setQueue] = useState(null);
  // A link from a report goes straight into that game's mistakes.
  useEffect(() => {
    if (!param) return;
    const mine = puzzles.value.filter((p) => p.gameId === param);
    if (mine.length) setQueue(mine);
  }, [param]);

  if (queue) return html`<${Solve} queue=${queue} onDone=${() => (param ? (location.hash = "#/train") : setQueue(null))} />`;

  const all = puzzles.value;
  const due = all.filter(isDue);
  const learnt = LESSONS.filter((l) => practice.value[`lesson:${l.id}`]?.streak);
  return html`
    <div class="train">
      <section>
        <h1>Practice your own mistakes</h1>
        ${!all.length
          ? html`<p>When you review a game, its mistakes turn into puzzles here. Each one comes back a day later, then after longer gaps as you keep solving it.</p>
              <a class="button primary" href="#/games">Review a game</a>`
          : html`<p>${due.length ? `${due.length} ${due.length === 1 ? "position is" : "positions are"} ready to practice${due.length < all.length ? `, out of ${all.length}` : ""}.` : `You're up to date. The next position is due ${nextDue(all)}.`}</p>
              ${due.length > 0
                ? html`<button type="button" class="primary" onClick=${() => setQueue(due.slice(0, 20))}>Start practicing</button>`
                : html`<button type="button" onClick=${() => setQueue(all.slice(0, 20))}>Practice anyway</button>`}`}
      </section>
      <section>
        <h2>Learn the patterns</h2>
        <p>${learnt.length ? `${learnt.length} of ${LESSONS.length} solved.` : "Short positions that show one idea each."}</p>
        <ul class="lessons">
          ${LESSONS.map((l, i) => html`<li><button type="button" onClick=${() => setQueue(LESSONS.slice(i).map(lessonPuzzle))}>
            <${MiniBoard} fen=${l.fen} /><span>${l.title}</span>${learnt.includes(l) && html`<span class="mark mark-best" title="Solved">✓</span>`}</button></li>`)}
        </ul>
      </section>
    </div>`;
}

const nextDue = (all) =>
  new Date(Math.min(...all.map((p) => practice.value[p.key]?.due ?? Infinity))).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

function Solve({ queue, onDone }) {
  const [index, setIndex] = useState(0);
  const [state, setState] = useState({ phase: "try" }); // try | checking | wrong | solved | shown
  const [hinted, setHinted] = useState(false);
  const engine = useRef(null);
  const clean = useRef(true); // solved first time, with no help
  useEffect(() => () => engine.current?.terminate(), []);
  const puzzle = queue[index];
  const color = turnOf(puzzle?.fen ?? " w");

  if (!puzzle) {
    return html`<div class="blank wide"><h1>That's the set done</h1><p>Anything you missed will be waiting next time.</p>
      <button type="button" class="primary" onClick=${onDone}>Back to training</button></div>`;
  }

  const finish = (phase, extra = {}) => {
    recordPractice(puzzle.key, phase === "solved" && clean.current);
    setState({ phase, ...extra });
    play(phase === "solved" ? "right" : "move");
  };

  const attempt = async (uci) => {
    const node = addMove(createRoot(puzzle.fen), uciToMove(uci));
    if (!node) return false;
    playMove(node);
    if (node.uci === puzzle.answer || new Chess(node.fen).isCheckmate()) return finish("solved", { node, text: puzzle.why ?? "That's the engine's choice." });
    const wrong = (text) => {
      clean.current = false;
      play("wrong");
      setState({ phase: "wrong", node, text });
    };
    if (puzzle.why) return wrong("That isn't the pattern here. Look again.");
    if (node.uci === puzzle.playedUci) return wrong("That's the move from the game. Look for something better.");
    setState({ phase: "checking", node });
    try {
      engine.current ??= new Engine();
      const r = await engine.current.search({ fen: node.fen, depth: 16 }).result;
      if (!r) return;
      const score = r.lines[0].score;
      const loss = winPercentFor(puzzle.score, color) - winPercentFor(score, color);
      const keepsMate = !matesFor(puzzle.score, color) || matesFor(score, color);
      if (loss < 4 && keepsMate) finish("solved", { node, text: `That works too (${formatScore(score)}). The engine's first choice was ${lineText(puzzle.fen, [puzzle.answer])}.` });
      else wrong(`${node.san} leaves it at ${formatScore(score)}. You can do better than that.`);
    } catch {
      wrong("The engine couldn't check that move. Try the strongest move you see.");
    }
  };

  const retry = () => setState({ phase: "try" });
  const next = () => {
    clean.current = true;
    setHinted(false);
    setIndex(index + 1);
    setState({ phase: "try" });
  };
  const show = () => {
    clean.current = false;
    finish("shown", { node: addMove(createRoot(puzzle.fen), uciToMove(puzzle.answer)), text: puzzle.why ?? "" });
  };

  const { phase, node, text } = state;
  const done = phase === "solved" || phase === "shown";
  const headline = { try: `Find the best move for ${color === "w" ? "White" : "Black"}`, checking: "Checking that move", wrong: "Not that one", solved: "Solved", shown: "Here's the answer" }[phase];
  return html`
    <div class="workspace">
      <div class="stage"><div class="stage-inner">
        <${Board} key=${puzzle.key} fen=${node?.fen ?? puzzle.fen} orientation=${color} lastMove=${node?.uci ?? puzzle.previous} movable=${phase === "try" ? color : null}
          onMove=${attempt} grade=${done ? "best" : phase === "wrong" ? "mistake" : null} arrows=${hinted && phase === "try" ? [{ uci: puzzle.answer.slice(0, 2).repeat(2), brush: "engine" }] : []} />
      </div></div>
      <aside class="panel">
        <section class="coach ${phase === "wrong" ? "tone-mistake" : done ? "tone-best" : ""}" aria-live="polite">
          <h1 class="as-h2">${headline}</h1>
          ${phase === "try" && html`<p>${puzzle.goal ?? `In the game, ${puzzle.played} was played here. What was better?`}</p>`}
          ${text && html`<p>${text}</p>`}
          ${done && puzzle.pv.length > 1 && html`<p class="san">${lineText(puzzle.fen, puzzle.pv, 8)}</p>`}
          <div class="row">
            ${phase === "wrong" && html`<button type="button" class="primary" onClick=${retry}>Try again</button>`}
            ${done && html`<button type="button" class="primary" onClick=${next}>${index + 1 < queue.length ? "Next position" : "Finish"}</button>`}
            ${phase === "try" && !hinted && html`<button type="button" onClick=${() => ((clean.current = false), setHinted(true))}><${Icon} name="hint" size=${16} />Which piece?</button>`}
            ${!done && phase !== "checking" && html`<button type="button" onClick=${show}>Show answer</button>`}
          </div>
        </section>
        <p class="quiet">${puzzle.title}. Position ${index + 1} of ${queue.length}.
          ${puzzle.gameId && html` <a href=${`#/review/${puzzle.gameId}`}>Open the game</a>`}</p>
        <footer class="panel-footer"><button type="button" onClick=${onDone}><${Icon} name="close" size=${16} />Stop practicing</button></footer>
      </aside>
    </div>`;
}
