import { html } from "htm/preact";
import { useEffect, useState } from "preact/hooks";
import * as s from "../session.js";
import { addGame, notify, settings } from "../store.js";
import { GRADES, formatScore } from "../lib/score.js";
import { explain } from "../lib/coach.js";
import { gameEnd, lineToSan, mainLine, moveLabel, pathTo, START_FEN } from "../lib/tree.js";
import { toPgn } from "../lib/pgn.js";
import { Board } from "../components/board.js";
import { EvalBar, GradeMark, PlayerBar, River, Segmented } from "../components/parts.js";
import { MoveList } from "../components/moves.js";
import { Icon, IconButton } from "../components/icons.js";

const KEYS = { ArrowLeft: s.back, ArrowRight: s.next, ArrowUp: s.first, Home: s.first, ArrowDown: s.last, End: s.last, f: s.flip };

export const isTyping = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey;

export async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    notify(done);
  } catch {
    notify("The browser blocked copying. Allow clipboard access and try again.");
  }
}

export function Review({ id }) {
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState("moves");
  useEffect(() => {
    if (id) setMissing(!s.openGame(id));
    else if (s.game.value) s.openPosition(START_FEN);
    s.watch(true);
    const onKey = (e) => {
      if (isTyping(e) || !KEYS[e.key]) return;
      e.preventDefault();
      KEYS[e.key]();
    };
    addEventListener("keydown", onKey);
    return () => {
      s.watch(false);
      removeEventListener("keydown", onKey);
    };
  }, [id]);

  if (missing) {
    return html`<div class="blank wide"><h1>This game isn't saved here</h1>
      <p>It may have been deleted, or saved in another browser.</p><a class="button" href="#/games">Go to your games</a></div>`;
  }
  const game = s.game.value;
  if (Boolean(id) !== Boolean(game) || (id && game.id !== id)) return null;

  const node = s.node.value;
  const nodes = s.line.value;
  const orientation = s.orientation.value;
  const score = s.evalOf(node)?.score;
  const grade = s.gradeOf(node);
  const live = s.live.value?.node === node ? s.live.value : null;
  const { evalBar, arrows: showArrows } = settings.value;

  // Best reply from here, as an arrow. Straight after an error, show what was better instead.
  const arrows = [];
  if (showArrows && !gameEnd(node.fen)) {
    const best = live?.lines[0]?.pv[0] ?? s.evalOf(node)?.best;
    if (best && s.engineOn.value) arrows.push({ uci: best, brush: "engine" });
  }

  const clocks = clocksAt(node);
  const side = (color) => html`
    <${PlayerBar} name=${game ? (color === "w" ? game.white : game.black) : color === "w" ? "White" : "Black"}
      rating=${game && (color === "w" ? game.whiteElo : game.blackElo)} color=${color} fen=${node.fen} showCaptured=${s.getRoot().fen === START_FEN} clock=${clocks[color]?.replace(/^0(?=\d:)/, "")}
      result=${game && game.result !== "*" ? { "1-0": { w: "1", b: "0" }, "0-1": { w: "0", b: "1" }, "1/2-1/2": { w: "½", b: "½" } }[game.result][color] : ""} />`;
  const at = s.line.value.indexOf(pathTo(node).findLast((n) => n.main));

  return html`
    <div class="workspace">
      <h1 class="visually-hidden">${game ? `${game.white} against ${game.black}` : "Analysis board"}</h1>
      <div class="stage">
        <div class="stage-inner ${evalBar ? "with-bar" : ""}">
          ${side(orientation === "w" ? "b" : "w")}
          ${evalBar && html`<${EvalBar} score=${score} orientation=${orientation} />`}
          <${Board} fen=${node.fen} orientation=${orientation} lastMove=${node.uci} movable="both" onMove=${s.playUci}
            arrows=${arrows} grade=${grade} label=${`Board after ${node.san ? `${moveLabel(node)} ${node.san}` : "the starting position"}`} />
          ${side(orientation)}
          ${game && html`<${River} nodes=${nodes.slice(0, game.moves.length + 1)} evals=${s.partial.value} grades=${s.grades.value}
            current=${Math.min(at, game.moves.length)} onSelect=${(n) => s.goTo(n, { sound: false })} />`}
          <div class="controls">
            <${IconButton} icon="first" label="First move" onClick=${s.first} disabled=${!node.parent} />
            <${IconButton} icon="back" label="Previous move" onClick=${s.back} disabled=${!node.parent} />
            <${IconButton} icon="next" label="Next move" onClick=${s.next} disabled=${!node.children.length} />
            <${IconButton} icon="last" label="Last move" onClick=${s.last} disabled=${!node.children.length} />
            <${IconButton} icon="flip" label="Flip board" onClick=${s.flip} />
          </div>
        </div>
      </div>
      <aside class="panel">
        <${Coach} node=${node} grade=${grade} />
        ${tab === "moves" && html`<${Lines} node=${node} live=${live} />`}
        ${game && html`<${Segmented} label="Panel" value=${tab} onChange=${setTab} options=${[["moves", "Moves"], ["report", "Report"]]} />`}
        ${game && tab === "report"
          ? html`<${Report} />`
          : html`<${MoveList} nodes=${nodes} current=${node} onSelect=${s.goTo} gradeOf=${s.gradeOf} onDelete=${s.deleteVariation}
              result=${game?.result} revision=${s.revision.value} />`}
        <${Footer} />
      </aside>
    </div>`;
}

function clocksAt(node) {
  const out = { w: null, b: null };
  for (let n = node; n?.parent && !(out.w && out.b); n = n.parent) out[n.color] ??= n.clock ?? null;
  if (out.w && out.b) return out;
  // Before both sides have moved, show the first reading we have.
  for (const n of s.line.value.slice(1, 3)) if (n.clock) out[n.color] ??= n.clock;
  return out;
}

function Coach({ node, grade }) {
  if (s.engineError.value) {
    return html`<section class="coach tone-blunder" aria-live="polite"><h2>The engine stopped</h2>
      <p>${s.engineError.value} Reload if trying again doesn't help.</p>
      <button type="button" onClick=${s.retryEngine}>Try again</button></section>`;
  }
  const busy = s.progress.value;
  const opening = s.opening.value;
  const named = opening && html`<p class="opening"><span>${opening.eco}</span> ${opening.name}</p>`;
  const working = busy && html`
    <div class="progress"><span style=${{ transform: `scaleX(${busy.done / busy.total})` }}></span></div>
    <p class="quiet">Checked ${busy.done} of ${busy.total} positions <button type="button" class="link" onClick=${s.stopReport}>Stop</button></p>`;

  if (!node.parent) {
    const game = s.game.value;
    const sum = s.summary.value;
    return html`<section class="coach" aria-live="polite">
      <h2>${busy ? "Reading the game" : game ? "Ready to go through it" : "Analysis board"}</h2>
      ${working}
      ${game && !busy && html`<p>${sum ? intro(sum) : "The report hasn't been run yet."}</p>`}
      ${sum?.moments.length > 0 && html`<button type="button" class="primary" onClick=${() => s.goTo(s.line.value[sum.moments[0]])}>Go to the first one</button>`}
      ${game && !busy && !sum && html`<button type="button" class="primary" onClick=${s.runReport}>Run the report</button>`}
      ${!game && html`<p>Move the pieces for both sides, and the engine will judge each move as you go.</p>`}
    </section>`;
  }

  const before = s.evalOf(node.parent);
  const after = s.evalOf(node);
  if (!grade || !before || !after) {
    const end = gameEnd(node.fen, pathTo(node).map((n) => n.fen));
    return html`<section class="coach" aria-live="polite">
      <h2>${moveLabel(node)} ${node.san}</h2>${named}
      <p class="quiet">${end ? `The game is over by ${end.reason}.` : s.engineOn.value ? "Looking at this move…" : "Turn the engine on to have this move judged."}</p>${working}
    </section>`;
  }
  const note = explain({ node, before, after, grade, you: s.game.value?.you ?? null, opening });
  const moments = s.summary.value?.moments ?? [];
  const nextMoment = node.main && moments.find((i) => i > node.ply);
  return html`
    <section class="coach tone-${grade}" aria-live="polite">
      <h2><${GradeMark} grade=${grade} />${moveLabel(node)} ${node.san}<span class="coach-verdict">${note.headline}</span></h2>
      <p>${note.detail}</p>
      ${grade !== "book" && named}
      ${note.bestLine && html`<button type="button" class="line-btn" onClick=${() => s.playLine(node.parent, before.pv.slice(0, 6))}>
        <span>Better was</span><span class="san">${note.bestLine}</span></button>`}
      ${note.reply && html`<button type="button" class="line-btn" onClick=${() => s.playLine(node, after.pv.slice(0, 6))}>
        <span>It runs into</span><span class="san">${note.reply}</span></button>`}
      ${working}
      ${nextMoment > 0 && html`<button type="button" class="link" onClick=${() => s.goTo(s.line.value[nextMoment])}>Next key moment: ${label(s.line.value[nextMoment])}</button>`}
    </section>`;
}

const label = (n) => `${moveLabel(n)} ${n.san}`;

function intro({ moments, accuracy }) {
  const scores = `White played at ${accuracy.w ?? "–"}% accuracy and Black at ${accuracy.b ?? "–"}%.`;
  if (!moments.length) return `${scores} Neither side made a serious error.`;
  return `${scores} There ${moments.length === 1 ? "is one moment" : `are ${moments.length} moments`} worth a closer look.`;
}

function Lines({ node, live }) {
  const on = s.engineOn.value;
  return html`
    <section class="lines" aria-label="Engine lines">
      <header>
        <label class="switch"><input type="checkbox" role="switch" checked=${on} onChange=${(e) => (s.engineOn.value = e.target.checked)} /><span>Engine</span></label>
        <span class="quiet">${on && live ? `Depth ${live.depth}` : ""}</span>
      </header>
      ${on && html`<ol style=${{ "--lines": settings.value.lines }}>
        ${(live?.lines ?? []).map((l) => html`
          <li><span class="score ${favours(l.score)}">${formatScore(l.score)}</span>
            <span class="line-moves">${lineToSan(node.fen, l.pv, 10).map((m, i) => html`
              <button type="button" onClick=${() => s.playLine(node, l.pv.slice(0, i + 1), i)}>${m.color === "w" || i === 0 ? `${m.number}${m.color === "w" ? "." : "…"} ` : ""}${m.san}</button>`)}
            </span></li>`)}
      </ol>`}
    </section>`;
}

const favours = (score) => (score.mate !== undefined ? (score.mate > 0 || score.winner === "w" ? "w" : "b") : score.cp >= 0 ? "w" : "b");

function Report() {
  const sum = s.summary.value;
  const game = s.game.value;
  if (!sum) {
    return html`<div class="report"><p class="empty">${s.progress.value ? "The report appears here when every position has been checked." : "No report yet."}</p>
      ${!s.progress.value && html`<button type="button" class="primary" onClick=${s.runReport}>Run the report</button>`}</div>`;
  }
  const mine = sum.moments.filter((i) => s.grades.value[i] !== "inaccuracy" && (!game.you || s.line.value[i].color === game.you));
  return html`
    <div class="report">
      <table>
        <caption class="visually-hidden">Accuracy and move grades for each player</caption>
        <thead><tr><th scope="col"><span class="player-side w"></span>${game.white}</th><td></td><th scope="col"><span class="player-side b"></span>${game.black}</th></tr></thead>
        <tbody>
          <tr class="accuracy"><td>${sum.accuracy.w ?? "–"}<small>%</small></td><th scope="row">Accuracy</th><td>${sum.accuracy.b ?? "–"}<small>%</small></td></tr>
          ${Object.entries(GRADES).filter(([g]) => g !== "forced" || sum.counts.w[g] || sum.counts.b[g]).map(([g, { plural }]) => html`
            <tr><td>${sum.counts.w[g] ?? 0}</td><th scope="row"><${GradeMark} grade=${g} />${plural}</th><td>${sum.counts.b[g] ?? 0}</td></tr>`)}
        </tbody>
      </table>
      ${mine.length > 0 && html`<a class="button primary" href=${`#/train/${game.id}`}>Practice ${mine.length === 1 ? "this mistake" : `these ${mine.length} mistakes`}</a>`}
      ${sum.moments.length > 0 && html`
        <h3>Key moments</h3>
        <ul class="moments">${sum.moments.map((i) => {
          const n = s.line.value[i];
          return html`<li><button type="button" aria-current=${n === s.node.value ? "true" : null} onClick=${() => s.goTo(n)}>
            <${GradeMark} grade=${s.grades.value[i]} /><span>${label(n)}</span>
            <span class="quiet">${formatScore(s.evals.value[i - 1].score)} to ${formatScore(s.evals.value[i].score)}</span></button></li>`;
        })}</ul>`}
      <fieldset class="you"><legend>You played</legend>
        <${Segmented} label="You played" value=${game.you} onChange=${s.setYou} options=${[["w", "White"], ["b", "Black"], [null, "Neither"]]} />
      </fieldset>
    </div>`;
}

function Footer() {
  const game = s.game.value;
  const root = s.getRoot();
  const notes = s.grades.value?.map((grade, i) => ({ grade, score: s.evals.value[i]?.score }));
  const loose = { white: "White", black: "Black", result: "*" };
  const moves = mainLine(root).slice(1);
  const save = () => {
    const end = gameEnd(moves.at(-1).fen);
    const saved = addGame({ ...loose, result: end?.result ?? "*", whiteElo: "", blackElo: "", date: new Date().toISOString().slice(0, 10).replaceAll("-", "."),
      event: "Analysis board", site: "", startFen: root.fen, moves: moves.map((m) => m.uci), clocks: [] }, null);
    location.hash = `#/review/${saved.id}`;
  };
  return html`
    <footer class="panel-footer">
      <button type="button" onClick=${() => copy(toPgn(game ?? loose, root, notes), "PGN copied.")} disabled=${!moves.length}><${Icon} name="copy" size=${16} />Copy PGN</button>
      <button type="button" onClick=${() => copy(s.node.value.fen, "Position copied as FEN.")}><${Icon} name="copy" size=${16} />Copy FEN</button>
      ${!game && html`<button type="button" onClick=${save} disabled=${!moves.length}><${Icon} name="save" size=${16} />Save</button>
        <button type="button" onClick=${() => s.openPosition(START_FEN)} disabled=${!moves.length && root.fen === START_FEN}><${Icon} name="undo" size=${16} />Reset</button>`}
    </footer>`;
}
