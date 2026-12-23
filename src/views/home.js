import { html } from "htm/preact";
import { signal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { Chess } from "chess.js";
import { byNewest, games, GOALS, goalsMet, install, installPrompt, phone, puzzles, streak, today, week } from "../store.js";
import * as m from "../match.js";
import { RIVALS } from "../lib/cast.js";
import { loadPuzzles, pickPuzzle } from "../lib/puzzles.js";
import { uciToMove } from "../lib/tree.js";
import { accounts, sync, syncing } from "../import.js";
import { choose } from "./play.js";
import { dueMistakes } from "./train.js";
import { Connect, GameRow } from "./games.js";
import { Character, Says } from "../components/character.js";
import { MiniBoard } from "../components/mini-board.js";
import { Icon } from "../components/icons.js";

// One puzzle waits on the home screen until it has been tried.
const waiting = signal(null);
function preparePuzzle() {
  if (waiting.value && !(waiting.value.id in puzzles.value.seen)) return;
  loadPuzzles().then(() => {
    const p = pickPuzzle({ rating: puzzles.value.rating, seen: puzzles.value.seen });
    const chess = new Chess(p.fen);
    chess.move(uciToMove(p.moves[0]));
    waiting.value = { id: p.id, fen: chess.fen(), last: p.moves[0], turn: chess.turn(), mate: p.themes.find((t) => t.startsWith("mateIn")) };
  }, () => {});
}

const MATES = { mateIn1: "mate in one", mateIn2: "mate in two", mateIn3: "mate in three" };

/** The most useful thing the coach could say right now: { mood, title, text } */
function greeting() {
  const days = streak();
  const due = dueMistakes.value.length;
  const hour = new Date().getHours();
  const hello = hour < 5 ? "Still up?" : hour < 12 ? "Good morning!" : hour < 18 ? "Good afternoon!" : "Good evening!";
  if (goalsMet()) return { mood: "happy", title: "All done for today!", text: "Everything from here is just for fun." };
  if (!activity()) return { mood: "happy", title: "Hi, I'm Coach.", text: "I'll go through your games with you and help you get better. Let's start with a puzzle." };
  if (due >= 5) return { mood: "idle", title: hello, text: `${due} positions from your own games are ready for another try.` };
  if (days > 1) return { mood: "happy", title: hello, text: `${days} days in a row. Let's keep it going.` };
  return { mood: "happy", title: hello, text: "Warm up with a puzzle?" };
}
const activity = () => puzzles.value.played > 0 || games.value.length > 0 || streak() > 0;

export function Home() {
  useEffect(() => (preparePuzzle(), m.resume()), []);
  const say = greeting();
  const playing = m.match.value && !m.outcome.value ? m.match.value : null;
  const recent = byNewest(games.value).slice(0, 4);
  return html`
    <div class="page-body home">
      <header class="home-top">
        <h1>Chess Analyzer</h1>
        ${phone.value && html`<a class="icon-btn" href="#/settings" aria-label="Settings"><${Icon} name="settings" /></a>`}
      </header>
      <${Says} big mood=${say.mood} look=${[0.6, 0.8]}><strong class="bubble-title">${say.title}</strong><p>${say.text}</p><//>

      <${Puzzle} />
      <${Today} />

      <section class="cast"><h2>${playing ? "Your game" : "Who's up for a game?"}</h2>
        ${playing
          ? html`<a class="resume" href="#/play" style=${{ "--tile": RIVALS[playing.level].fill }}><${Character} who=${RIVALS[playing.level]} mood="thinking" />
              <span><strong>${RIVALS[playing.level].name} is waiting</strong><small>Move ${Math.floor(m.node.value.ply / 2) + 1}</small></span><span class="button primary">Resume</span></a>`
          : html`<div class="cast-row">${RIVALS.map((r, i) => html`
              <a href="#/play" class="cast-tile" style=${{ "--tile": r.fill }} onClick=${() => choose(i)}><${Character} who=${r} /><strong>${r.name}</strong><small>${m.LEVELS[i].name}</small></a>`)}</div>`}
      </section>

      <section class="home-games">
        <header class="section-head"><h2>Your games</h2>
          ${accounts().length > 0
            ? html`<button type="button" onClick=${sync} disabled=${syncing.value}><${Icon} name="refresh" size=${18} />${syncing.value ? "Checking…" : "Get new games"}</button>`
            : recent.length > 0 && html`<a href="#/games">Add games</a>`}
        </header>
        ${!accounts().length && !recent.length
          ? html`<p class="quiet">Bring in your recent games and find out where each one turned.</p><${Connect} />`
          : html`<ul class="game-list">${recent.map((g) => html`<${GameRow} key=${g.id} game=${g} />`)}</ul>
              ${games.value.length > recent.length && html`<a class="button" href="#/games">All ${games.value.length} games</a>`}`}
      </section>

      <a class="board-link" href="#/board"><${Icon} name="board" size=${26} /><span><strong>Analysis board</strong><small>Set up any position and see what the engine thinks</small></span></a>

      ${installPrompt.value && html`
        <section class="install"><${Icon} name="install" size=${28} /><p><strong>Keep it on your home screen</strong><br />It opens full screen and works offline.</p>
          <button type="button" onClick=${install}>Install</button></section>`}
    </div>`;
}

function Puzzle() {
  const p = waiting.value;
  const side = p?.turn === "b" ? "Black" : "White";
  return html`
    <a class="hero" href=${`#/train/puzzles/${p?.id ?? ""}`}>
      ${p ? html`<${MiniBoard} fen=${p.fen} orientation=${p.turn} lastMove=${p.last} />` : html`<span class="mini"></span>`}
      <span class="hero-text"><strong>${p?.mate ? `${side} has ${MATES[p.mate]}` : `${side} to move and win`}</strong>
        <span>Can you find it?</span><span class="button primary big">Solve it</span></span>
    </a>`;
}

function Today() {
  const now = today();
  const days = streak();
  const goals = [
    ["puzzle", `Solve ${GOALS.puzzle} puzzles`, "#/train/puzzles"],
    ["game", "Play a game", "#/play"],
    ["review", "Review a game", "#/games"],
  ];
  return html`
    <section class="today">
      <header class="section-head"><h2>Today</h2>${days > 0 && html`<span class="streak"><${Icon} name="flame" size=${20} />${days} ${days === 1 ? "day" : "days"} in a row</span>`}</header>
      <ol class="week" aria-label="The last seven days">${week().map((d) => html`<li class="${d.active ? "active" : ""} ${d.now ? "now" : ""}"><span>${d.active ? "✓" : ""}</span>${d.name}</li>`)}</ol>
      <ul class="goals">${goals.map(([id, name, href]) => {
        const n = Math.min(now[id], GOALS[id]);
        const met = n >= GOALS[id];
        return html`<li><a href=${href} class=${met ? "met" : ""}><span class="goal-tick">${met ? "✓" : ""}</span><span>${name}</span>
          ${GOALS[id] > 1 && html`<span class="goal-count">${n} of ${GOALS[id]}</span>`}</a></li>`;
      })}</ul>
    </section>`;
}
