import { html } from "htm/preact";
import { exportBackup, games, importBackup, install, installPrompt, notify, setSetting, settings } from "../store.js";
import { readFile } from "../import.js";
import { Segmented } from "../components/parts.js";

const Toggle = ({ name, title, about }) => html`
  <label class="setting"><span><strong>${title}</strong><small>${about}</small></span>
    <span class="switch"><input type="checkbox" role="switch" checked=${settings.value[name]} onChange=${(e) => setSetting(name, e.target.checked)} /></span></label>`;

const Choice = ({ name, title, about, options }) => html`
  <div class="setting"><span><strong>${title}</strong>${about && html`<small>${about}</small>`}</span>
    <${Segmented} label=${title} value=${settings.value[name]} onChange=${(v) => setSetting(name, v)} options=${options} /></div>`;

function download() {
  const url = URL.createObjectURL(new Blob([exportBackup()], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `chess-analyzer-${new Date().toLocaleDateString("sv")}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function restore(file) {
  if (!file) return;
  try {
    const n = importBackup(await readFile(file));
    notify(n ? `${n} ${n === 1 ? "game" : "games"} restored.` : "Everything in that backup is already here.");
  } catch {
    notify("That file isn't a Chess Analyzer backup.");
  }
}

export function Settings() {
  return html`
    <div class="page-body settings">
      <h1>Settings</h1>
      <section><h2>Analysis</h2>
        <${Choice} name="depth" title="Report depth" about="Deeper is more reliable and takes longer. Existing reports keep the depth they were made with." options=${[[13, "Quick"], [16, "Standard"], [20, "Deep"]]} />
        <${Choice} name="lines" title="Engine lines" about="How many candidate moves to show." options=${[1, 2, 3, 4, 5].map((n) => [n, String(n)])} />
        <${Toggle} name="evalBar" title="Evaluation bar" about="Show who is ahead beside the board." />
        <${Toggle} name="arrows" title="Best-move arrow" about="Draw the engine's choice on the board." />
      </section>
      <section><h2>Board</h2>
        <${Choice} name="theme" title="Theme" options=${[["system", "System"], ["light", "Light"], ["dark", "Dark"]]} />
        <${Choice} name="board" title="Board color" options=${[["wood", "Wood"], ["green", "Green"], ["slate", "Blue"]]} />
        <${Choice} name="pieces" title="Pieces" options=${[["club", "Club"], ["classic", "Classic"]]} />
        <${Toggle} name="coordinates" title="Coordinates" about="Label the ranks and files." />
        <${Toggle} name="sound" title="Sounds" about="Play a knock when pieces move." />
        ${"vibrate" in navigator && html`<${Toggle} name="haptics" title="Vibration" about="A small buzz when pieces move, on phones." />`}
        <${Toggle} name="blindfold" title="Blindfold" about="Hide the pieces and play from memory." />
      </section>
      <section><h2>Your data</h2>
        <div class="setting"><span><strong>Backup</strong><small>${games.value.length} ${games.value.length === 1 ? "game is" : "games are"} stored in this browser only.</small></span>
          <span class="row"><button type="button" onClick=${download}>Download</button>
            <label class="button">Restore<input type="file" accept=".json" class="visually-hidden" onChange=${(e) => (restore(e.target.files[0]), (e.target.value = ""))} /></label></span></div>
      </section>
      ${installPrompt.value && html`<section><h2>App</h2><div class="setting"><span><strong>Install</strong><small>Opens full screen from your home screen, and works offline.</small></span>
        <button type="button" onClick=${install}>Install</button></div></section>`}
      <section class="for-keys"><h2>Keyboard, on the analysis board</h2>
        <dl class="keys"><dt>← →</dt><dd>Previous and next move</dd><dt>↑ ↓</dt><dd>Start and end of the game</dd><dt>F</dt><dd>Flip the board</dd><dt>Right-click and drag</dt><dd>Draw an arrow</dd></dl>
      </section>
      <p class="quiet">Analysis by <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js 19</a>, board by <a href="https://github.com/lichess-org/chessground">Chessground</a>, both under the GPL. <a href="https://github.com/UnfortunatelyHuman/Chess_Analyzer">Source code</a></p>
    </div>`;
}
