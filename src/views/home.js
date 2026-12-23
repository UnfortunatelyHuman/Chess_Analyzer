import { html } from "htm/preact";
import { signal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { Chess } from "chess.js";
import { byNewest, games, install, installPrompt, phone, puzzles, streak } from "../store.js";
import * as m from "../match.js";
import { loadPuzzles, pickPuzzle } from "../lib/puzzles.js";
import { uciToMove } from "../lib/tree.js";
import { accounts, sync, syncing } from "../import.js";
import { dueMistakes } from "./train.js";
import { Connect, GameRow } from "./games.js";
import { MiniBoard } from "../components/mini-board.js";
import { PieceIcon } from "../components/parts.js";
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

export function Home() {
  useEffect(() => (preparePuzzle(), m.resume()), []);
  const days = streak();
  const playing = m.match.value && !m.outcome.value ? m.match.value : null;
  const due = dueMistakes.value.length;
  const recent = byNewest(games.value).slice(0, 4);
  return html`
    <div class="page-body home">
      <header class="home-top">
        <h1>Chess Analyzer</h1>
        ${days > 0 && html`<span class="streak" title="Days in a row"><${Icon} name="flame" size=${20} />${days} ${days === 1 ? "day" : "days"}</span>`}
        ${phone.value && html`<a class="icon-btn" href="#/settings" aria-label="Settings"><${Icon} name="settings" /></a>`}
      </header>

      <${Hero} />

      <nav class="tiles" aria-label="Start something">
        <a class="tile" href="#/play"><${PieceIcon} role="knight" color="white" /><strong>${playing ? "Resume your game" : "Play the engine"}</strong>
          <small>${playing ? `Against ${m.LEVELS[playing.level].name.toLowerCase()}, move ${Math.floor(m.node.value.ply / 2) + 1}` : "Seven levels"}</small></a>
        <a class="tile dark" href="#/train/rush"><${PieceIcon} role="rook" color="black" /><strong>Puzzle rush</strong>
          <small>${puzzles.value.rush ? `Your best is ${puzzles.value.rush}` : "Three minutes"}</small></a>
        <a class="tile dark" href=${due ? "#/train/mistakes" : "#/train"}><${PieceIcon} role="bishop" color="white" /><strong>${due ? "Fix your mistakes" : "Train"}</strong>
          <small>${due ? `${due} ready to practice` : "Themes and patterns"}</small></a>
        <a class="tile" href="#/board"><${PieceIcon} role="queen" color="black" /><strong>Analysis board</strong><small>Try any position</small></a>
      </nav>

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

      ${installPrompt.value && html`
        <section class="install"><${Icon} name="install" size=${28} /><p><strong>Keep it on your home screen</strong><br />It opens full screen and works offline.</p>
          <button type="button" onClick=${install}>Install</button></section>`}
    </div>`;
}

const MATES = { mateIn1: "mate in one", mateIn2: "mate in two", mateIn3: "mate in three" };

function Hero() {
  const p = waiting.value;
  const side = p?.turn === "b" ? "Black" : "White";
  return html`
    <a class="hero" href=${`#/train/puzzles/${p?.id ?? ""}`}>
      ${p ? html`<${MiniBoard} fen=${p.fen} orientation=${p.turn} lastMove=${p.last} />` : html`<span class="mini"></span>`}
      <span class="hero-text">
        <strong>${p?.mate ? `${side} has ${MATES[p.mate]}` : `${side} to move and win`}</strong>
        <span>Can you find it?</span>
        <span class="button primary big">Solve it</span>
      </span>
    </a>`;
}
