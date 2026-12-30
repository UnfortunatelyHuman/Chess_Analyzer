import { html } from "htm/preact";
import { useState } from "preact/hooks";
import { parseInput } from "../lib/pgn.js";
import { SITES } from "../lib/sources.js";
import { pointsFor } from "../lib/insights.js";
import { addGame, byNewest, deleteGame, games, notify, settings } from "../store.js";
import { batch as reviewing, clearQueue, enqueue, needsReview, queue } from "../queue.js";
import { accounts, connect, disconnect, importText, open, readFile, sync, syncing } from "../import.js";
import { MiniBoard } from "../components/mini-board.js";
import { Segmented } from "../components/parts.js";
import { Icon, IconButton } from "../components/icons.js";
import { Sheet } from "../components/sheet.js";

const EXAMPLE = `[Event "Paris Opera"]
[Site "Paris"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5
11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

/** The form that links an account and brings in its recent games. */
export function Connect({ onDone }) {
  const names = settings.value.usernames;
  const [site, setSite] = useState(names["chess.com"] && !names.lichess ? "lichess" : "chess.com");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const n = await connect(site, name);
      notify(`${n} ${n === 1 ? "game" : "games"} added.`, { label: "Review them all", run: reviewAll });
      onDone?.();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  return html`
    <form class="connect" onSubmit=${submit}>
      <${Segmented} label="Site" value=${site} onChange=${(s) => (setSite(s), setError(""))} options=${Object.entries(SITES)} />
      <div class="connect-row">
        <input value=${name} onInput=${(e) => setName(e.target.value)} aria-label=${`Your ${SITES[site]} username`} placeholder=${`Your ${SITES[site]} username`}
          autocapitalize="none" autocorrect="off" spellcheck=${false} autocomplete="off" enterkeyhint="go" />
        <button class="primary" disabled=${busy || !name.trim()}>${busy ? "Finding…" : "Get games"}</button>
      </div>
      ${error && html`<p class="error" role="alert">${error}</p>`}
    </form>`;
}

function Paste({ onDone }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (read) => {
    setError("");
    setBusy(true);
    try {
      await importText(await read());
      onDone();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };
  const openFile = (file) => file && submit(() => readFile(file));
  return html`
    <form class="paste" onSubmit=${(e) => (e.preventDefault(), submit(() => text))}
      onDragOver=${(e) => e.preventDefault()} onDrop=${(e) => (e.preventDefault(), openFile(e.dataTransfer.files[0]))}>
      <label class="field"><span>A Lichess game link, PGN moves, or a FEN position</span>
        <textarea rows="4" value=${text} onInput=${(e) => setText(e.target.value)} placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5" spellcheck=${false}></textarea></label>
      <div class="row">
        <button class="primary" disabled=${busy || !text.trim()}>${busy ? "Opening…" : "Open it"}</button>
        <label class="button"><${Icon} name="file" size=${18} />Choose a .pgn file
          <input type="file" accept=".pgn,.txt" class="visually-hidden" onChange=${(e) => (openFile(e.target.files[0]), (e.target.value = ""))} /></label>
      </div>
      ${error && html`<p class="error" role="alert">${error}</p>`}
    </form>`;
}

function AddSheet({ onClose }) {
  return html`
    <${Sheet} title="Add games" onClose=${onClose}>
      <h2>From your account</h2>
      ${accounts().map(([site, name]) => html`<p class="account"><span><strong>${name}</strong> on ${SITES[site]}</span><button type="button" class="link" onClick=${() => disconnect(site)}>Disconnect</button></p>`)}
      ${accounts().length < 2 && html`<${Connect} onDone=${onClose} />`}
      <h2>From a link or a file</h2>
      <${Paste} onDone=${onClose} />
    <//>`;
}

const unreviewed = () => byNewest(games.value).filter(needsReview);
function reviewAll() {
  enqueue(unreviewed().map((g) => g.id));
}

const FILTERS = {
  all: ["All", () => true],
  won: ["Won", (g) => pointsFor(g) === 1],
  lost: ["Lost", (g) => g.you && pointsFor(g) === 0],
  new: ["Not reviewed", needsReview],
};

export function Games() {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const q = query.trim().toLowerCase();
  const list = byNewest(games.value).filter((g) => FILTERS[filter][1](g) && (!q || `${g.white} ${g.black} ${g.event} ${g.date}`.toLowerCase().includes(q)));
  const left = unreviewed().filter((g) => !queue.value.includes(g.id)).length;
  const busy = reviewing.value;
  return html`
    <div class="page-body games">
      <header class="section-head"><h1>Games</h1>
        ${accounts().length > 0 && html`<${IconButton} icon="refresh" label="Get new games" onClick=${sync} disabled=${syncing.value} />`}
        <button type="button" class="primary" onClick=${() => setAdding(true)}><${Icon} name="plus" size=${18} />Add games</button>
      </header>

      ${busy ? html`
        <section class="queue" aria-live="polite">
          <p><strong>Reviewing game ${Math.min(busy.done + 1, busy.total)} of ${busy.total}</strong> <button type="button" class="link" onClick=${clearQueue}>Stop</button></p>
          <div class="progress"><span style=${{ transform: `scaleX(${(busy.done + busy.part) / busy.total})` }}></span></div>
          <p class="quiet">Carry on using the app. Keep it open until it's done.</p>
        </section>`
      : left > 0 && games.value.length > 1 && html`
        <section class="queue"><p>${left} ${left === 1 ? "game hasn't" : "games haven't"} been reviewed yet.</p><button type="button" onClick=${reviewAll}>Review ${left === 1 ? "it" : "them all"}</button></section>`}

      ${!games.value.length ? html`
        <section class="first-games">
          <h2>Start with your own games</h2>
          <p class="quiet">Every game you bring in is checked move by move, on this device.</p>
          <${Connect} />
          <div class="example"><${MiniBoard} fen="1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 w k - 0 17" />
            <div><p>No games to hand? Try Morphy's Opera Game from 1858. He has just given up his queen, and it's mate next move.</p>
              <button type="button" onClick=${() => open(addGame(parseInput(EXAMPLE).games[0], null))}>Open the example</button></div></div>
        </section>`
      : html`
        ${games.value.length > 5 && html`<div class="filters">
          <${Segmented} label="Show" value=${filter} onChange=${setFilter} options=${Object.entries(FILTERS).map(([id, [name]]) => [id, name])} />
          <input type="search" aria-label="Search your games" placeholder="Search by player" value=${query} onInput=${(e) => setQuery(e.target.value)} /></div>`}
        ${!list.length && html`<p class="empty">No games match.</p>`}
        <ul class="game-list">${list.map((g) => html`<${GameRow} key=${g.id} game=${g} onDelete=${() => deleteGame(g.id)} />`)}</ul>`}
      ${adding && html`<${AddSheet} onClose=${() => setAdding(false)} />`}
    </div>`;
}

const count = (n) => `${n} ${n === 1 ? "move" : "moves"}`;
const RESULTS = { "1-0": "1–0", "0-1": "0–1", "1/2-1/2": "½–½" };
const day = (g) => (g.playedAt ? new Date(g.playedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : g.date?.replace(/\.\?\?/g, "").replaceAll(".", "-") || "");

/** One line per game: from your side when we know it, neutral otherwise. */
export function GameRow({ game: g, onDelete }) {
  const points = g.you ? pointsFor(g) : null;
  const accuracy = g.you && g.analysis?.accuracy?.[g.you];
  const outcome = points === 1 ? ["won", "Won"] : points === 0 ? ["lost", "Lost"] : points === 0.5 ? ["drew", "Drew"] : ["", RESULTS[g.result] ?? "–"];
  const elo = g.you && (g.you === "w" ? g.blackElo : g.whiteElo);
  return html`
    <li>
      <a href=${`#/review/${g.id}`}>
        <span class="outcome ${outcome[0]}">${outcome[1]}</span>
        <span class="game-who">
          <span class="game-name">${g.you ? html`<span class="player-side ${g.you}" title=${g.you === "w" ? "You had White" : "You had Black"}></span>${g.you === "w" ? g.black : g.white}` : `${g.white} against ${g.black}`}${elo && html` <small>${elo}</small>`}</span>
          <small>${[day(g), g.speed, count(Math.ceil(g.moves.length / 2))].filter(Boolean).join(", ")}</small>
        </span>
        <span class="game-acc">${accuracy != null && accuracy !== false ? html`${Math.round(accuracy)}%<small>accuracy</small>`
          : queue.value[0] === g.id ? html`<small>Reviewing</small>` : needsReview(g) ? html`<small class="todo">Review</small>` : ""}</span>
      </a>
      ${onDelete && html`<${IconButton} icon="trash" label=${`Delete ${g.white} against ${g.black}`} onClick=${onDelete} />`}
    </li>`;
}
