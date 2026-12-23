import { html } from "htm/preact";
import { useEffect, useState } from "preact/hooks";
import * as m from "../match.js";
import { mainLine, pathTo, START_FEN, turnOf } from "../lib/tree.js";
import { other } from "../lib/score.js";
import { parseInput } from "../lib/pgn.js";
import { Board } from "../components/board.js";
import { PlayerBar, Segmented } from "../components/parts.js";
import { MoveList } from "../components/moves.js";
import { Icon } from "../components/icons.js";

export function Play() {
  useEffect(m.resume, []);
  return m.match.value ? html`<${Game} />` : html`<${Setup} />`;
}

// Remember the last choices for as long as the page is open.
const choices = { you: "w", level: 2, time: "none", start: 0, custom: "" };

function Setup() {
  const [form, setForm] = useState({ ...choices });
  const [error, setError] = useState("");
  const set = (changes) => setForm((f) => Object.assign(choices, { ...f, ...changes }) && { ...choices });
  const custom = form.start === -1;
  const start = m.STARTS[form.start];

  const submit = (e) => {
    e.preventDefault();
    let fen = start?.fen;
    if (custom) {
      try {
        fen = parseInput(form.custom).fen;
        if (!fen) throw new Error("Paste a FEN position here. To review a whole game, use Games.");
      } catch (err) {
        return setError(err.message);
      }
    }
    const you = form.you === "random" ? (Math.random() < 0.5 ? "w" : "b") : form.you;
    m.begin({ you, level: form.level, time: form.time, fen });
  };

  let preview = start?.fen ?? START_FEN;
  if (custom) {
    try {
      preview = parseInput(form.custom).fen ?? preview;
    } catch {}
  }
  const groups = Object.groupBy ? Object.groupBy(m.STARTS, (x) => x.group) : m.STARTS.reduce((g, x) => (((g[x.group] ??= []).push(x)), g), {});

  return html`
    <div class="workspace">
      <div class="stage"><div class="stage-inner"><${Board} fen=${preview} orientation=${form.you === "b" ? "b" : "w"} label="Starting position" /></div></div>
      <form class="panel setup" onSubmit=${submit}>
        <h1>Play the engine</h1>
        <fieldset><legend>You play</legend>
          <${Segmented} label="You play" value=${form.you} onChange=${(you) => set({ you })} options=${[["w", "White"], ["random", "Either"], ["b", "Black"]]} />
        </fieldset>
        <fieldset class="levels"><legend>Opponent</legend>
          <input type="range" min="0" max=${m.LEVELS.length - 1} value=${form.level} aria-label="Opponent strength" aria-valuetext=${m.LEVELS[form.level].name}
            onInput=${(e) => set({ level: Number(e.target.value) })} />
          <p><strong>${m.LEVELS[form.level].name}</strong><br />${m.LEVELS[form.level].about}</p>
        </fieldset>
        <label class="field"><span>Clock</span>
          <select value=${form.time} onChange=${(e) => set({ time: e.target.value })}>${m.TIMES.map((t) => html`<option value=${t.id}>${t.name}</option>`)}</select>
        </label>
        <label class="field"><span>Starting position</span>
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
        ${error && html`<p class="error" role="alert">${error}</p>`}
        <button class="primary">Start game</button>
      </form>
    </div>`;
}

const REASONS = { checkmate: "by checkmate", resignation: "by resignation", time: "on time", stalemate: "by stalemate" };

function Game() {
  const { you, level, root } = m.match.value;
  const [back, setBack] = useState(null); // looking at an earlier position
  const [sure, setSure] = useState(false);
  const now = m.node.value;
  useEffect(() => (setBack(null), setSure(false)), [now]);
  const shown = back ?? now;
  const over = m.outcome.value;
  const turn = turnOf(now.fen);
  const rival = m.LEVELS[level].name;

  const side = (color) => {
    const left = m.clocks.value?.[color];
    return html`<${PlayerBar} name=${color === you ? "You" : `Stockfish, ${rival.toLowerCase()}`} color=${color} fen=${shown.fen} showCaptured=${root.fen === START_FEN}
      clock=${left != null ? m.formatClock(left) : null} running=${!over && turn === color && now.ply >= 2} low=${left < 20} />`;
  };

  let headline, detail;
  if (over) {
    headline = over.result === "1/2-1/2" ? "Draw" : (over.result === "1-0") === (you === "w") ? "You won" : "You lost";
    detail = `${headline === "Draw" ? "The game was drawn" : headline} ${REASONS[over.reason] ?? `by ${over.reason}`}.`;
  } else if (m.thinking.value) {
    headline = "Stockfish is thinking";
    detail = "Drag a piece now to queue your reply.";
  } else {
    headline = "Your move";
    detail = m.hint.value ? "The arrow shows the engine's choice." : now.check ? "You're in check." : "";
  }
  const review = () => (location.hash = `#/review/${m.keep().id}`);

  return html`
    <div class="workspace">
      <h1 class="visually-hidden">Game against Stockfish</h1>
      <div class="stage"><div class="stage-inner">
        ${side(other(you))}
        <${Board} fen=${shown.fen} orientation=${you} lastMove=${shown.uci} movable=${over || back ? null : you} premove=${!over && !back}
          onMove=${m.playYours} arrows=${m.hint.value && !back ? [{ uci: m.hint.value, brush: "engine" }] : []} />
        ${side(you)}
      </div></div>
      <aside class="panel">
        <section class="coach" aria-live="polite"><h2>${headline}</h2><p>${detail}</p>
          ${back && html`<button type="button" onClick=${() => setBack(null)}>Back to the game</button>`}
          ${over && html`<div class="row">
            ${now.ply > 0 && html`<button type="button" class="primary" onClick=${review}>Review this game</button>`}
            <button type="button" onClick=${m.quit}>New game</button></div>`}
        </section>
        <${MoveList} nodes=${pathTo(now).length > 1 ? mainLine(root) : [root]} current=${shown} gradeOf=${() => null}
          onSelect=${(n) => setBack(n === now ? null : n)} result=${over?.result} revision=${now.id} />
        ${!over && html`<footer class="panel-footer">
          <button type="button" onClick=${m.askHint} disabled=${m.thinking.value}><${Icon} name="hint" size=${16} />Hint</button>
          <button type="button" onClick=${m.takeBack} disabled=${!m.canTakeBack()}><${Icon} name="undo" size=${16} />Take back</button>
          ${now.ply < 2 ? html`<button type="button" onClick=${m.quit}><${Icon} name="close" size=${16} />Leave</button>`
            : sure ? html`<button type="button" class="danger" onClick=${m.resign} onBlur=${() => setSure(false)}>Confirm resign</button>`
            : html`<button type="button" onClick=${() => setSure(true)}><${Icon} name="flag" size=${16} />Resign</button>`}
        </footer>`}
      </aside>
    </div>`;
}
