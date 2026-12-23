import { html } from "htm/preact";
import { useEffect, useState } from "preact/hooks";
import * as m from "../match.js";
import { mainLine, START_FEN, turnOf } from "../lib/tree.js";
import { other } from "../lib/score.js";
import { parseInput } from "../lib/pgn.js";
import { phone } from "../store.js";
import { Board } from "../components/board.js";
import { PieceIcon, PlayerBar, Segmented } from "../components/parts.js";
import { MoveList, MoveStrip } from "../components/moves.js";
import { Action, Workspace } from "../components/workspace.js";

export function Play({ fen }) {
  useEffect(m.resume, []);
  return m.match.value && !fen ? html`<${Game} />` : html`<${Setup} from=${fen} />`;
}

// Remember the last choices for as long as the page is open.
const choices = { you: "w", level: 1, time: "none", start: 0, custom: "" };

function Setup({ from }) {
  const [form, setForm] = useState({ ...choices, ...(from ? { start: -1, custom: from, you: turnOf(from) } : {}) });
  const [error, setError] = useState("");
  const set = (changes) => setForm((f) => Object.assign(choices, { ...f, ...changes }) && { ...choices });
  const custom = form.start === -1;

  const submit = (e) => {
    e.preventDefault();
    let fen = m.STARTS[form.start]?.fen;
    if (custom) {
      try {
        fen = parseInput(form.custom).fen;
        if (!fen) throw new Error("Paste a FEN position here. To review a whole game, use Games.");
      } catch (err) {
        return setError(err.message);
      }
    }
    const you = form.you === "random" ? (Math.random() < 0.5 ? "w" : "b") : form.you;
    if (from) choices.start = 0;
    m.begin({ you, level: form.level, time: form.time, fen });
    if (from) location.replace("#/play");
  };

  const groups = m.STARTS.reduce((g, x) => (((g[x.group] ??= []).push(x)), g), {});
  return html`
    <form class="setup" onSubmit=${submit}>
      <h1>Who do you want to play?</h1>
      <fieldset class="rivals"><legend class="visually-hidden">Opponent</legend>
        ${m.LEVELS.map((l, i) => {
          const [won, drawn, lost] = m.record.value[i] ?? [];
          return html`
            <label class="rival"><input type="radio" name="level" class="visually-hidden" checked=${form.level === i} onChange=${() => set({ level: i })} />
              <${PieceIcon} role=${l.piece} color=${i === 0 ? "white" : "black"} />
              <span class="rival-text"><span class="rival-name">${l.name}</span><small class="rival-about">${l.about}</small>
                ${won !== undefined && html`<small class="rival-record">Won ${won}, lost ${lost}${drawn ? `, drew ${drawn}` : ""}</small>`}</span>
            </label>`;
        })}
      </fieldset>
      <p class="rival-chosen quiet">${m.LEVELS[form.level].about}.</p>
      <div class="setup-options">
        <fieldset><legend>Your pieces</legend>
          <${Segmented} label="Your pieces" value=${form.you} onChange=${(you) => set({ you })} options=${[["w", "White"], ["random", "Random"], ["b", "Black"]]} />
        </fieldset>
        <label class="field"><span>Clock</span>
          <select value=${form.time} onChange=${(e) => set({ time: e.target.value })}>${m.TIMES.map((t) => html`<option value=${t.id}>${t.name}</option>`)}</select>
        </label>
        <label class="field"><span>Start from</span>
          <select value=${form.start} onChange=${(e) => {
            const i = Number(e.target.value);
            set({ start: i, ...(m.STARTS[i]?.you ? { you: m.STARTS[i].you } : {}) });
            setError("");
          }}>
            ${Object.entries(groups).map(([name, list]) => html`<optgroup label=${name}>${list.map((x) => html`<option value=${m.STARTS.indexOf(x)}>${x.name}</option>`)}</optgroup>`)}
            <option value="-1">Your own position (FEN)</option>
          </select>
        </label>
        ${custom && html`<label class="field"><span>FEN</span><input value=${form.custom} onInput=${(e) => (set({ custom: e.target.value }), setError(""))} spellcheck=${false} /></label>`}
      </div>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <div class="setup-go"><button class="primary big">Play ${m.LEVELS[form.level].name.toLowerCase()}</button></div>
    </form>`;
}

const REASONS = { checkmate: "by checkmate", resignation: "by resignation", time: "on time", stalemate: "by stalemate" };

function Game() {
  const { you, level, root } = m.match.value;
  const [back, setBack] = useState(null); // looking at an earlier position
  const [sure, setSure] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const now = m.node.value;
  useEffect(() => (setBack(null), setSure(false)), [now]);
  const shown = back ?? now;
  const over = m.outcome.value;
  const turn = turnOf(now.fen);
  const { name, piece } = m.LEVELS[level];
  const bottom = flipped ? other(you) : you;

  const side = (color) => {
    const left = m.clocks.value?.[color];
    return html`<${PlayerBar} name=${color === you ? "You" : name} piece=${color === you ? null : piece} color=${color} fen=${shown.fen} showCaptured=${root.fen === START_FEN}
      clock=${left != null ? m.formatClock(left) : null} running=${!over && turn === color && now.ply >= 2} low=${left < 20} active=${!over && turn === color} />`;
  };

  let headline, detail;
  if (over) {
    headline = over.result === "1/2-1/2" ? "It's a draw" : (over.result === "1-0") === (you === "w") ? "You won!" : "You lost this one";
    detail = `The game ended ${REASONS[over.reason] ?? `by ${over.reason}`}.${headline.startsWith("You lost") ? " Review it to see where it turned." : ""}`;
  } else if (back) {
    headline = "Looking back";
    detail = "The game is waiting for you.";
  } else if (sure) {
    headline = "Resign this game?";
  } else if (m.thinking.value) {
    headline = "Stockfish is thinking";
    detail = "You can already drag your reply.";
  } else {
    headline = now.check ? "You're in check" : "Your move";
    detail = m.hint.value ? "The arrow shows the engine's choice." : "";
  }
  const line = mainLine(root);
  const select = (n) => setBack(!n || n === now ? null : n);
  const review = () => (location.hash = `#/review/${m.keep().id}`);

  const actions = over
    ? html`
      <${Action} icon="back" label="Back" onClick=${() => select(shown.parent)} disabled=${!shown.parent} />
      <${Action} icon="next" label="Forward" onClick=${() => select(shown.children[0])} disabled=${shown === now} />
      <${Action} icon="refresh" label="Rematch" onClick=${m.rematch} />
      <${Action} icon="play" label="New game" onClick=${m.quit} />`
    : html`
      <${Action} icon="undo" label="Take back" onClick=${m.takeBack} disabled=${!m.canTakeBack()} />
      <${Action} icon="hint" label="Hint" onClick=${m.askHint} disabled=${m.thinking.value || back} />
      <${Action} icon="back" label="Back" onClick=${() => select(shown.parent)} disabled=${!shown.parent} />
      <${Action} icon="next" label="Forward" onClick=${() => select(shown.children[0])} disabled=${shown === now} />
      <${Action} icon="flag" label="Resign" onClick=${() => (now.ply < 2 ? m.quit() : setSure(true))} />`;

  return html`
    <${Workspace} title=${`Game against ${name}`} back="#/home"
      menu=${[{ icon: "flip", label: "Flip the board", run: () => setFlipped(!flipped) }, { icon: "plus", label: "Start a different game", run: m.quit }]}
      top=${side(other(bottom))} under=${side(bottom)} actions=${actions}
      board=${html`<${Board} fen=${shown.fen} orientation=${bottom} lastMove=${shown.uci} movable=${over || back ? null : you} premove=${!over && !back}
        onMove=${m.playYours} arrows=${m.hint.value && !back ? [{ uci: m.hint.value, brush: "engine" }] : []} />`}>
      <section class="coach ${over ? "coach-over" : ""}" aria-live="polite"><h2>${headline}</h2>${detail && html`<p>${detail}</p>`}
        ${sure && !over && html`<div class="row"><button type="button" class="danger" onClick=${m.resign}>Yes, resign</button><button type="button" onClick=${() => setSure(false)}>Keep playing</button></div>`}
        ${back && !over && html`<button type="button" class="primary" onClick=${() => setBack(null)}>Return to the game</button>`}
        ${over && now.ply > 0 && html`<button type="button" class="primary" onClick=${review}>Review this game</button>`}
      </section>
      ${phone.value
        ? html`<${MoveStrip} nodes=${line} current=${shown} onSelect=${select} />`
        : html`<${MoveList} nodes=${line} current=${shown} gradeOf=${() => null} onSelect=${select} result=${over?.result} revision=${now.id} />`}
    <//>`;
}
