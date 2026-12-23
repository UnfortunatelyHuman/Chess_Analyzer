import { html } from "htm/preact";
import { signal } from "@preact/signals";
import { useState } from "preact/hooks";
import { parseInput } from "../lib/pgn.js";
import { SITES, recentGames } from "../lib/sources.js";
import { addGame, deleteGame, games, notify, setSetting, settings } from "../store.js";
import { openPosition } from "../session.js";
import { MiniBoard } from "../components/mini-board.js";
import { Segmented } from "../components/parts.js";
import { Icon, IconButton } from "../components/icons.js";

const EXAMPLE = `[Event "Paris Opera"]
[Site "Paris"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5
11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

const showResult = (r) => ({ "1-0": "1–0", "0-1": "0–1", "1/2-1/2": "½–½" })[r] ?? "–";

const open = (game) => (location.hash = `#/review/${game.id}`);

function importText(text) {
  const parsed = parseInput(text);
  if (parsed.fen) {
    openPosition(parsed.fen);
    location.hash = "#/board";
    return;
  }
  const saved = parsed.games.map((g) => addGame(g));
  if (saved.length === 1) return open(saved[0]);
  const skipped = parsed.errors.length;
  notify(`${saved.length} games added.${skipped ? ` ${skipped} couldn't be read.` : ""}`);
}

// Kept outside the component so the list is still there on the way back from a review.
const found = signal(null); // { site, name, list }

function FromAccount({ site }) {
  const saved = settings.value.usernames;
  const [name, setName] = useState(saved[site] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const list = await recentGames(site, name);
      found.value = { site, name: name.trim(), list };
      setSetting("usernames", { ...settings.value.usernames, [site]: name.trim() });
    } catch (err) {
      found.value = null;
      setError(err.message);
    }
    setBusy(false);
  };

  const results = found.value?.site === site ? found.value : null;
  return html`
    <form class="import-form" onSubmit=${submit}>
      <label class="field"><span>${SITES[site]} username</span>
        <input value=${name} onInput=${(e) => setName(e.target.value)} autocapitalize="none" autocorrect="off" spellcheck=${false} autocomplete="off" />
      </label>
      <button class="primary" disabled=${busy}>${busy ? "Finding games…" : "Find games"}</button>
    </form>
    ${error && html`<p class="error" role="alert">${error}</p>`}
    ${results && html`
      <ul class="found" aria-label=${`Recent games by ${results.name}`}>
        ${results.list.map((g) => html`<li><button type="button" onClick=${() => open(addGame(g, g.you))}>
          <span class="outcome ${outcome(g)}">${{ won: "Won", lost: "Lost", drew: "Drew" }[outcome(g)] ?? "–"}</span>
          <span class="found-who"><span class="player-side ${g.you}"></span>vs ${g.you === "w" ? g.black : g.white}
            <small>${g.you === "w" ? g.blackElo : g.whiteElo}</small></span>
          <span class="found-when">${g.speed} ${g.playedAt ? new Date(g.playedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""}</span>
        </button></li>`)}
      </ul>`}`;
}

const outcome = (g) =>
  g.result === "1/2-1/2" ? "drew" : g.result === "*" || !g.you ? "" : (g.result === "1-0") === (g.you === "w") ? "won" : "lost";

function FromText() {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const submit = (value) => {
    try {
      setError("");
      importText(value);
    } catch (e) {
      setError(e.message);
    }
  };
  const readFile = async (file) => file && submit(await file.text());
  return html`
    <form class="import-form paste" onSubmit=${(e) => (e.preventDefault(), submit(text))}
      onDragOver=${(e) => e.preventDefault()} onDrop=${(e) => (e.preventDefault(), readFile(e.dataTransfer.files[0]))}>
      <label class="field"><span>PGN moves or a FEN position</span>
        <textarea rows="6" value=${text} onInput=${(e) => setText(e.target.value)} placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5" spellcheck=${false}></textarea>
      </label>
      <div class="row">
        <button class="primary">Review game</button>
        <label class="button"><${Icon} name="file" />Open a .pgn file
          <input type="file" accept=".pgn,.txt" class="visually-hidden" onChange=${(e) => (readFile(e.target.files[0]), (e.target.value = ""))} />
        </label>
      </div>
      ${error && html`<p class="error" role="alert">${error}</p>`}
    </form>`;
}

export function Games() {
  const { lichess, ...rest } = settings.value.usernames;
  const [tab, setTab] = useState(found.value?.site ?? (lichess && !rest["chess.com"] ? "lichess" : "chess.com"));
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = games.value.filter((g) => !q || `${g.white} ${g.black} ${g.event} ${g.date}`.toLowerCase().includes(q));
  return html`
    <div class="games">
      <section class="import">
        <h1>Which game do you want to look at?</h1>
        <${Segmented} label="Where the game is" value=${tab} onChange=${setTab}
          options=${[...Object.entries(SITES), ["paste", "Paste or file"]]} />
        ${tab === "paste" ? html`<${FromText} />` : html`<${FromAccount} key=${tab} site=${tab} />`}
      </section>
      <section class="library">
        <header>
          <h2>Your games</h2>
          ${games.value.length > 5 && html`<input type="search" aria-label="Search your games" placeholder="Search players or events" value=${query} onInput=${(e) => setQuery(e.target.value)} />`}
        </header>
        ${!games.value.length && html`
          <div class="blank example">
            <${MiniBoard} fen="1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 w k - 0 17" />
            <div><p>Games you review are kept here, in this browser.</p>
              <p>To see how a review works, try Morphy's Opera Game from 1858. He has just given up his queen, and it's mate next move.</p>
              <button type="button" onClick=${() => open(addGame(parseInput(EXAMPLE).games[0], null))}>Open the example</button></div>
          </div>`}
        ${games.value.length > 0 && !list.length && html`<p class="empty">No games match “${query}”.</p>`}
        <ul class="game-list">
          ${list.map((g) => html`<${GameRow} key=${g.id} game=${g} />`)}
        </ul>
      </section>
    </div>`;
}

function GameRow({ game: g }) {
  const acc = g.analysis?.accuracy;
  const side = (color, name, elo) => html`
    <span class="game-side ${g.you === color ? "is-you" : ""}">
      <span class="player-side ${color}"></span><span class="game-name">${name}</span>${elo && html`<small>${elo}</small>`}
      <span class="game-acc">${acc?.[color] != null ? `${Math.round(acc[color])}%` : ""}</span>
    </span>`;
  return html`
    <li>
      <a href=${`#/review/${g.id}`}>
        <span class="game-players">${side("w", g.white, g.whiteElo)}${side("b", g.black, g.blackElo)}</span>
        <span class="game-meta"><strong>${showResult(g.result)}</strong><span>${g.date || `${Math.ceil(g.moves.length / 2)} moves`}</span></span>
      </a>
      <${IconButton} icon="trash" label=${`Delete ${g.white} against ${g.black}`} onClick=${() => deleteGame(g.id)} />
    </li>`;
}
