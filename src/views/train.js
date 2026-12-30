import { html } from "htm/preact";
import { computed } from "@preact/signals";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { games, openingsReady, practice, puzzles, recordPractice, recordPuzzle, recordRush } from "../store.js";
import { Engine } from "../lib/engine.js";
import { formatScore, matesFor, winPercentFor } from "../lib/score.js";
import { LESSONS } from "../lib/lessons.js";
import { loadPuzzles, pickPuzzle, puzzleById, THEMES, toExercise } from "../lib/puzzles.js";
import { mistakeExercise, mistakesIn } from "../lib/insights.js";
import { COACH, RIVALS } from "../lib/cast.js";
import { lineText } from "../lib/tree.js";
import { getRoot, openPosition, playLine } from "../session.js";
import { Board } from "../components/board.js";
import { MiniBoard } from "../components/mini-board.js";
import { useSolver } from "../components/solver.js";
import { Character, Says } from "../components/character.js";
import { Confetti } from "../components/celebrate.js";
import { Action, lookAt, Workspace } from "../components/workspace.js";
import { SideMark } from "../components/parts.js";
import { Icon } from "../components/icons.js";

/** Every mistake from reviewed games (yours only, where we know which side you were). */
export const mistakes = computed(() => (openingsReady.value, games.value.flatMap(mistakesIn)));
export const dueMistakes = computed(() => mistakes.value.filter((m) => (practice.value[m.key]?.due ?? 0) <= Date.now()));

export function Train({ mode, param }) {
  if (mode === "puzzles") return html`<${Loaded}><${Rated} start=${param} /><//>`;
  if (mode === "rush") return html`<${Loaded}><${Rush} /><//>`;
  if (mode === "mistakes") return html`<${Mistakes} key=${param} gameId=${param} />`;
  if (mode === "patterns") return html`<${Patterns} key=${param} from=${Number(param) || 0} />`;
  return html`<${Overview} />`;
}

function Overview() {
  const p = puzzles.value;
  const all = mistakes.value;
  const due = dueMistakes.value.length;
  const learnt = LESSONS.filter((l) => practice.value[`lesson:${l.id}`]?.streak);
  return html`
    <div class="page-body train">
      <h1>Train</h1>
      <div class="train-top">
        <a class="feature" href="#/train/puzzles" style=${{ "--tile": COACH.fill }}>
          <span class="feature-figure">${p.rating}</span><${Character} mood="happy" />
          <h2>Puzzles at your level</h2>
          <p>${p.played ? `Your puzzle rating, after ${p.played} ${p.played === 1 ? "puzzle" : "puzzles"}.` : "Where everyone starts. It settles after a few puzzles."}</p>
          <span class="button primary">Solve puzzles</span>
        </a>
        <a class="feature" href="#/train/rush" style=${{ "--tile": RIVALS[2].fill }}>
          <span class="feature-figure">${p.rush || "3:00"}</span><${Character} who=${RIVALS[2]} mood="shocked" />
          <h2>Puzzle rush</h2>
          <p>${p.rush ? "Your best score. Three minutes, three mistakes." : "Solve as many as you can in three minutes. Three mistakes end it."}</p>
          <span class="button">Start a rush</span>
        </a>
        <div class="feature" style=${{ "--tile": RIVALS[1].fill }}>
          <span class="feature-figure">${due}</span><${Character} who=${RIVALS[1]} mood=${due ? "sad" : "happy"} />
          <h2>Your own mistakes</h2>
          <p>${!all.length ? "When you review a game, its mistakes come here as puzzles."
            : due ? `Ready to practice, out of ${all.length} from your games.`
            : `You're up to date. The next one is due ${nextDue(all)}.`}</p>
          ${all.length ? html`<a class="button" href="#/train/mistakes">${due ? "Practice them" : "Practice anyway"}</a>` : html`<a class="button" href="#/games">Review a game</a>`}
        </div>
      </div>
      <section>
        <h2>Pick a theme</h2>
        <ul class="themes">
          ${Object.entries(THEMES).map(([id, name]) => html`<li><a class="chip" href=${`#/train/puzzles/${id}`}>${name}</a></li>`)}
        </ul>
      </section>
      <section>
        <h2>Learn the patterns</h2>
        <p class="quiet">${learnt.length ? `${learnt.length} of ${LESSONS.length} solved.` : "One idea at a time, each in a single move."}</p>
        <ul class="lessons">
          ${LESSONS.map((l, i) => html`<li><a href=${`#/train/patterns/${i}`}>
            <${MiniBoard} fen=${l.fen} /><span>${l.title}</span>${learnt.includes(l) && html`<span class="mark mark-best" title="Solved">✓</span>`}</a></li>`)}
        </ul>
      </section>
    </div>`;
}

const nextDue = (all) =>
  new Date(Math.min(...all.map((m) => practice.value[m.key]?.due ?? Infinity))).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

/** Waits for the puzzle file before showing its children. */
function Loaded({ children }) {
  const [state, setState] = useState("loading");
  const load = () => (setState("loading"), loadPuzzles().then(() => setState("ready"), (e) => setState(e.message)));
  useEffect(() => void load(), []);
  if (state === "ready") return children;
  if (state === "loading") return html`<p class="page-body quiet">Setting up the board…</p>`;
  return html`<div class="page-body blank"><h1>No puzzles yet</h1><p>${state}</p><button type="button" class="primary" onClick=${load}>Try again</button></div>`;
}

const SIDE = { w: "White", b: "Black" };

const PRAISE = ["That's it!", "Beautiful.", "Spot on.", "You saw it!", "Exactly right.", "Lovely move."];
const praise = (key) => PRAISE[[...key].reduce((n, c) => n + c.charCodeAt(0), 0) % PRAISE.length];

/** How the last exercises went, newest on the right. */
const Trail = ({ results }) => html`<ol class="trail" aria-label="This session">${results.slice(-9).map((o) => html`<li class=${o} title=${{ solved: "Solved", helped: "Solved with a hint", failed: "Missed" }[o]}>${{ solved: "✓", helped: "~", failed: "✕" }[o]}</li>`)}</ol>`;

/**
 * One exercise on the board. The solver keeps its own state, so give this a key.
 * `after(outcome)` returns what to say once it's over.
 */
function Exercise({ exercise, judge, onResult, onNext, nextLabel = "Next", top, title, prompt, after, trail = null }) {
  const [outcome, setOutcome] = useState(null);
  const solver = useSolver(exercise, { judge, onResult: (o) => (setOutcome(o), onResult?.(o)) });
  const { phase, text, color, over, missed } = solver;
  const side = SIDE[color];
  const [mood, headline] = {
    setup: ["idle", "Watch this move…"],
    try: missed ? ["thinking", "Not that one. Look again."] : solver.step > 0 ? ["happy", "Yes! What's next?"] : ["idle", prompt ?? `${side} to move. What's best?`],
    reply: ["happy", "Yes!"],
    checking: ["thinking", "Let me check that…"],
    wrong: ["sad", text ? "Hmm, not quite." : "Not that one."],
    solved: outcome === "solved" ? ["happy", praise(exercise.key)] : ["happy", "Got there in the end."],
    showing: ["idle", "Here's how it goes."],
    shown: ["idle", "That's the idea."],
  }[phase];
  const analyze = () => {
    openPosition(exercise.fen);
    playLine(getRoot(), exercise.setup ? [exercise.setup, ...exercise.line] : exercise.line);
    location.hash = "#/board";
  };
  return html`
    <${Workspace} title=${title} back="#/train" top=${top}
      scene=${html`<${Says} mood=${mood} look=${lookAt(solver.board.lastMove, color)}><strong>${headline}</strong>${text && html`<p>${text}</p>`}<//>`}
      under=${html`<p class="solving-as"><${SideMark} color=${color} />You're playing ${side}</p>`}
      board=${html`<${Board} ...${solver.board} label=${title} />`}
      actions=${over
        ? html`<${Action} icon="search" label="Analyze" onClick=${analyze} /><${Action} main icon="next" label=${nextLabel} onClick=${onNext} />`
        : phase === "wrong" && text
          ? html`<${Action} icon="eye" label="Solution" onClick=${solver.reveal} /><${Action} main icon="undo" label="Try again" onClick=${solver.again} />`
          : html`<${Action} icon="hint" label=${solver.hint >= 1 ? "Show the move" : "Hint"} onClick=${solver.askHint} disabled=${phase !== "try" || solver.hint >= 2} />
            <${Action} icon="eye" label="Solution" onClick=${solver.reveal} disabled=${phase !== "try"} />`}>
      ${over && html`<section class="after">${after?.(outcome)}</section>`}
      ${trail}
    <//>`;
}

function Rated({ start }) {
  const theme = Object.hasOwn(THEMES, start ?? "") ? start : null;
  const pick = (avoid) => pickPuzzle({ rating: puzzles.peek().rating, theme, seen: puzzles.peek().seen, avoid: new Set(avoid) });
  const [puzzle, setPuzzle] = useState(() => (!theme && puzzleById(start)) || pick([]));
  const [change, setChange] = useState(0);
  const [results, setResults] = useState([]);
  const run = results.length - 1 - results.findLastIndex((o) => o !== "solved");
  const exercise = useMemo(() => toExercise(puzzle), [puzzle]);
  const { rating } = puzzles.value;
  const result = (o) => {
    setChange(recordPuzzle(puzzle, o));
    setResults([...results, o]);
  };
  const next = () => {
    setChange(0);
    setPuzzle(pick([puzzle.id]));
  };
  return html`<${Exercise} key=${puzzle.id} exercise=${exercise} title=${theme ? THEMES[theme] : "Puzzles"} onResult=${result} onNext=${next} trail=${html`${results.length > 0 && html`<${Trail} results=${results} />`}${run > 0 && run % 5 === 0 && html`<${Confetti} key=${run} count=${26} />`}`}
    top=${html`<div class="run"><strong>${theme ? THEMES[theme] : "Puzzles"}</strong>
      ${run > 1 && html`<span class="run-streak"><${Icon} name="flame" size=${18} />${run}</span>`}
      <span class="run-rating" aria-label=${`Your puzzle rating is ${rating}`}>${rating}${change !== 0 && html`<span class=${change > 0 ? "up" : "down"}>${change > 0 ? "+" : "−"}${Math.abs(change)}</span>`}</span></div>`}
    after=${(o) => html`<p>Rated ${puzzle.rating}. ${puzzle.themes.map((t) => THEMES[t]).filter(Boolean).join(", ")}.${o === "helped" ? " Your rating stays put because you used a hint." : ""}</p>`} />`;
}

// Rush

const RUSH_SECONDS = 180;
const STRIKES = 3;

function Rush() {
  const [round, setRound] = useState(0);
  return html`<${RushRound} key=${round} again=${() => setRound(round + 1)} />`;
}

function RushRound({ again }) {
  const used = useRef(new Set());
  const take = (score) => {
    const p = pickPuzzle({ rating: Math.min(2600, 500 + score * 55), avoid: used.current });
    used.current.add(p.id);
    return toExercise(p);
  };
  const [state, setState] = useState(() => ({ score: 0, strikes: 0, exercise: take(0) }));
  const [left, setLeft] = useState(RUSH_SECONDS);
  const [best, setBest] = useState(false);
  const ends = useRef(Date.now() + RUSH_SECONDS * 1000);
  const over = left <= 0 || state.strikes >= STRIKES;
  useEffect(() => {
    if (over) return setBest(recordRush(state.score));
    const t = setInterval(() => setLeft(Math.max(0, (ends.current - Date.now()) / 1000)), 200);
    return () => clearInterval(t);
  }, [over]);
  const result = (o) => setTimeout(() => setState((s) => {
    if (s.strikes >= STRIKES || Date.now() >= ends.current) return s;
    const score = s.score + (o === "solved" ? 1 : 0);
    return { score, strikes: s.strikes + (o === "solved" ? 0 : 1), exercise: take(score) };
  }), o === "solved" ? 350 : 700);

  if (over) {
    return html`<div class="page-body finish">${best && html`<${Confetti} />`}
      <span class="feature-figure">${state.score}</span>
      <${Says} big mood=${best ? "happy" : "idle"}><strong class="bubble-title">${best ? "A new best!" : left <= 0 ? "Time's up." : "Three misses, and that's the rush."}</strong>
        <p>${best ? "That beats every rush before it." : puzzles.value.rush ? `Your best is ${puzzles.value.rush}. Another go?` : "The first few are the easiest, so take your time on them."}</p><//>
      <div class="row"><button type="button" class="primary big" onClick=${again}>Go again</button><a class="button big" href="#/train">Done</a></div>
    </div>`;
  }
  return html`<${RushBoard} key=${state.exercise.key} ...${state} left=${left} onResult=${result} />`;
}

function RushBoard({ exercise, score, strikes, left, onResult }) {
  const solver = useSolver(exercise, { onResult, retry: false });
  const side = SIDE[solver.color];
  const s = Math.ceil(left);
  return html`
    <${Workspace} title="Puzzle rush" back="#/train"
      top=${html`<div class="run"><strong>Solved ${score}</strong>
        <span class="strikes" role="img" aria-label=${`${strikes} of ${STRIKES} mistakes`}>${Array.from({ length: STRIKES }, (_, i) => html`<span class=${i < strikes ? "struck" : ""}>✕</span>`)}</span>
        <span class="clock running ${s <= 20 ? "low" : ""}">${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}</span></div>`}
      scene=${html`<${Says} mood=${{ solved: "happy", reply: "happy", wrong: "shocked" }[solver.phase] ?? "idle"} look=${lookAt(solver.board.lastMove, solver.color)}>
        <strong>${{ wrong: "Missed it!", solved: "Yes!", reply: "Yes! And now?" }[solver.phase] ?? `${side} to move!`}</strong><//>`}
      under=${html`<p class="solving-as"><${SideMark} color=${solver.color} />You're playing ${side}</p>`}
      board=${html`<${Board} ...${solver.board} label="Puzzle" />`} />`;
}

// Sets: your own mistakes, and the patterns

function SetRun({ set, title, judge, prompt, after, record }) {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState([]);
  const exercise = useMemo(() => set(index), [index]);
  if (!exercise) {
    const right = results.filter((o) => o === "solved").length;
    return html`<div class="page-body finish"><${Confetti} /><${Says} big mood="happy"><strong class="bubble-title">That's the set done!</strong><p>${results.length ? `${right} of ${results.length} solved cleanly. Anything you missed comes back next time.` : "There's nothing waiting here right now."}</p><//><a class="button primary big" href="#/train">Back to training</a></div>`;
  }
  return html`<${Exercise} key=${exercise.key} exercise=${exercise} title=${title} judge=${judge?.(exercise)} prompt=${exercise.prompt}
    trail=${results.length > 0 && html`<${Trail} results=${results} />`}
    onResult=${(o) => (recordPractice(exercise.key, o === "solved"), setResults([...results, o]))} onNext=${() => setIndex(index + 1)} nextLabel=${index + 1 < set.size ? "Next" : "Finish"}
    top=${html`<div class="run"><strong>${title}</strong><span class="run-rating">${index + 1} of ${set.size}</span></div>`}
    after=${() => after?.(exercise)} />`;
}

const asSet = (list, build) => Object.assign((i) => (list[i] ? build(list[i]) : null), { size: list.length });

function Patterns({ from }) {
  const set = useMemo(() => asSet(LESSONS.slice(from), (l) => ({ key: `lesson:${l.id}`, fen: l.fen, line: [l.answer], why: l.why, prompt: l.goal })), []);
  return html`<${SetRun} set=${set} title="Patterns" />`;
}

function Mistakes({ gameId }) {
  const engine = useRef(null);
  useEffect(() => () => engine.current?.terminate(), []);
  // Fixed when the session starts, so solving one doesn't reshuffle the rest.
  const set = useMemo(() => {
    const list = gameId ? mistakes.peek().filter((m) => m.game.id === gameId) : (dueMistakes.peek().length ? dueMistakes : mistakes).peek().slice(0, 20);
    return asSet(list, mistakeExercise);
  }, []);
  const judge = (exercise) => async (node) => {
    if (node.uci === exercise.played) return { ok: false, text: "That's the move from the game. Look for something better." };
    try {
      engine.current ??= new Engine();
      const r = await engine.current.search({ fen: node.fen, depth: 16 }).result;
      const score = r.lines[0].score;
      const loss = winPercentFor(exercise.score, node.color) - winPercentFor(score, node.color);
      const keepsMate = !matesFor(exercise.score, node.color) || matesFor(score, node.color);
      if (loss < 4 && keepsMate) return { ok: true, text: `That works too (${formatScore(score)}). The engine's first choice was ${lineText(exercise.fen, exercise.line)}.` };
      return { ok: false, text: `${node.san} leaves it at ${formatScore(score)}. You can do better than that.` };
    } catch {
      return { ok: false, text: "The engine couldn't check that move. Try the strongest move you see." };
    }
  };
  return html`<${SetRun} set=${set} title="Your mistakes" judge=${judge}
    after=${(e) => html`${e.pv.length > 1 && html`<p class="san">${lineText(e.fen, e.pv, 8)}</p>`}<p class="quiet">From ${e.source}. <a href=${`#/review/${e.gameId}`}>Open the game</a></p>`} />`;
}
