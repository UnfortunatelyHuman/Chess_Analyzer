import { html } from "htm/preact";
import { useEffect, useState } from "preact/hooks";
import * as s from "../session.js";
import { addGame, notify, phone, settings } from "../store.js";
import { GRADES, formatScore } from "../lib/score.js";
import { explain } from "../lib/coach.js";
import { gameEnd, lineToSan, mainLine, moveLabel, pathTo, START_FEN } from "../lib/tree.js";
import { toPgn } from "../lib/pgn.js";
import { Board } from "../components/board.js";
import { EvalBar, GradeMark, PlayerBar, River, Segmented } from "../components/parts.js";
import { MoveList } from "../components/moves.js";
import { Ring } from "../components/celebrate.js";
import { Says } from "../components/character.js";
import { Action, Workspace } from "../components/workspace.js";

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
  const [tab, setTab] = useState("coach");
  useEffect(() => {
    if (id) setMissing(!s.openGame(id));
    else if (s.game.value) s.openPosition(START_FEN);
    setTab("coach");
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
  const narrow = phone.value;
  const wide = tab === "report" ? "report" : "moves"; // beside the board, the coach is always in view
  const shown = narrow ? tab : wide;
  const river = game && html`<${River} nodes=${nodes.slice(0, game.moves.length + 1)} evals=${s.partial.value} grades=${s.grades.value}
    current=${Math.min(at, game.moves.length)} onSelect=${(n) => s.goTo(n, { sound: false })} />`;
  const list = html`<${MoveList} nodes=${nodes} current=${node} onSelect=${s.goTo} gradeOf=${s.gradeOf} onDelete=${s.deleteVariation}
    result=${game?.result} revision=${s.revision.value} />`;
  const tabs = game ? [["moves", "Moves"], ["report", "Report"]] : null;
  // On a phone each view has a button; pressing it again returns to the coach.
  const view = (id, icon, label) => html`<${Action} icon=${icon} label=${label} aria-pressed=${tab === id} onClick=${() => setTab(tab === id ? "coach" : id)} />`;

  return html`
    <${Workspace} title=${game ? `${game.white} against ${game.black}` : "Analysis board"} back=${game ? "#/games" : "#/home"} menu=${menuFor(game, node)}
      top=${side(orientation === "w" ? "b" : "w")} tall=${Boolean(game)} scrollKey=${tab === "coach" ? node.id : tab}
      bar=${evalBar && html`<${EvalBar} score=${score} orientation=${orientation} />`}
      board=${html`<${Board} fen=${node.fen} orientation=${orientation} lastMove=${node.uci} movable="both" onMove=${s.playUci}
        arrows=${arrows} grade=${grade} label=${`Board after ${node.san ? `${moveLabel(node)} ${node.san}` : "the starting position"}`} />`}
      under=${html`${side(orientation)}${river}`}
      actions=${html`
        ${narrow
          ? html`${view("moves", "games", "Moves")}${view("engine", "engine", "Engine")}${game && view("report", "insights", "Report")}`
          : html`<${Action} icon="first" label="Start" onClick=${s.first} disabled=${!node.parent} /><${Action} icon="last" label="End" onClick=${s.last} disabled=${!node.children.length} />`}
        <${Action} icon="back" label="Back" onClick=${s.back} disabled=${!node.parent} />
        <${Action} main icon="next" label="Next" onClick=${s.next} disabled=${!node.children.length} />`}>
      ${(!narrow || tab === "coach") && html`<${Coach} node=${node} grade=${grade} />`}
      ${(narrow ? tab === "engine" : wide === "moves") && html`<${Lines} node=${node} live=${live} />`}
      ${!narrow && tabs && html`<${Segmented} label="Panel" value=${wide} onChange=${setTab} options=${tabs} />`}
      ${shown === "moves" && list}
      ${shown === "report" && html`<${Report} />`}
    <//>`;
}

function menuFor(game, node) {
  const root = s.getRoot();
  const moves = mainLine(root).slice(1);
  const loose = { white: "White", black: "Black", result: "*" };
  const notes = s.grades.value?.map((grade, i) => ({ grade, score: s.evals.value[i]?.score }));
  const save = () => {
    const end = gameEnd(moves.at(-1).fen);
    const saved = addGame({ ...loose, result: end?.result ?? "*", whiteElo: "", blackElo: "", date: new Date().toLocaleDateString("sv").replaceAll("-", "."),
      event: "Analysis board", site: "", startFen: root.fen, moves: moves.map((m) => m.uci), clocks: [] }, null);
    location.hash = `#/review/${saved.id}`;
  };
  const share = async () => {
    const text = toPgn(game ?? loose, root, notes);
    if (!navigator.share) return copy(text, "PGN copied.");
    await navigator.share({ title: game ? `${game.white} against ${game.black}` : "Chess position", text }).catch(() => {});
  };
  return [
    { icon: "flip", label: "Flip the board", run: s.flip },
    { icon: "play", label: "Play from here against the engine", run: () => (location.hash = `#/play/${encodeURIComponent(node.fen)}`), disabled: Boolean(gameEnd(node.fen)) },
    { icon: "edit", label: game ? "Edit this position" : "Set up a position", run: () => (location.hash = `#/editor/${encodeURIComponent(node.fen)}`) },
    !game && { icon: "save", label: "Save as a game", run: save, disabled: !moves.length },
    !game && { icon: "undo", label: "Start over", run: () => s.openPosition(START_FEN), disabled: !moves.length && root.fen === START_FEN },
    { icon: "share", label: "Share with notes (PGN)", run: share, disabled: !moves.length },
    { icon: "copy", label: "Copy moves (PGN)", run: () => copy(toPgn(game ?? loose, root, notes), "PGN copied."), disabled: !moves.length },
    { icon: "copy", label: "Copy position (FEN)", run: () => copy(node.fen, "Position copied as FEN.") },
  ];
}

function clocksAt(node) {
  const out = { w: null, b: null };
  for (let n = node; n?.parent && !(out.w && out.b); n = n.parent) out[n.color] ??= n.clock ?? null;
  if (out.w && out.b) return out;
  // Before both sides have moved, show the first reading we have.
  for (const n of s.line.value.slice(1, 3)) if (n.clock) out[n.color] ??= n.clock;
  return out;
}

const MOODS = { best: "happy", good: "happy", book: "idle", forced: "idle", inaccuracy: "thinking", mistake: "sad", blunder: "shocked" };

function Coach({ node, grade }) {
  if (s.engineError.value) {
    return html`<${Says} mood="sad"><strong>The engine stopped</strong><p>${s.engineError.value} Reload if trying again doesn't help.</p>
      <button type="button" onClick=${s.retryEngine}>Try again</button><//>`;
  }
  const busy = s.progress.value;
  const opening = s.opening.value;
  const named = opening && html`<p class="quiet">${opening.name} (${opening.eco})</p>`;
  const working = busy && html`
    <div class="progress"><span style=${{ transform: `scaleX(${busy.done / busy.total})` }}></span></div>
    <p class="quiet">Checked ${busy.done} of ${busy.total} positions. <button type="button" class="link" onClick=${s.stopReport}>Stop</button></p>`;

  if (!node.parent) {
    const game = s.game.value;
    const sum = s.summary.value;
    if (!game) return html`<${Says} mood="happy"><strong>What are we looking at?</strong><p>Move the pieces for both sides and I'll judge each move as you go.</p><//>`;
    if (busy) return html`<${Says} mood="thinking"><strong>Let me read through this one…</strong>${working}<//>`;
    if (!sum) return html`<${Says}><strong>I haven't gone through this game yet.</strong><button type="button" class="primary" onClick=${s.runReport}>Review it</button><//>`;
    return html`<${Says} mood="happy">
      <div class="scores">${["w", "b"].map((c) => html`<${Ring} value=${sum.accuracy[c]} label=${game.you === c ? "You" : c === "w" ? game.white : game.black} size=${64} />`)}</div>
      <p>${sum.moments.length ? `I found ${sum.moments.length === 1 ? "one moment" : `${sum.moments.length} moments`} worth a closer look.` : "Clean game. Neither side made a serious error."}</p>
      ${sum.moments.length > 0 && html`<button type="button" class="primary" onClick=${() => s.goTo(s.line.value[sum.moments[0]])}>Show me</button>`}<//>`;
  }

  const before = s.evalOf(node.parent);
  const after = s.evalOf(node);
  if (!grade || !before || !after) {
    const end = gameEnd(node.fen, pathTo(node).map((n) => n.fen));
    return html`<${Says} mood=${end ? "idle" : "thinking"}><strong>${moveLabel(node)} ${node.san}</strong>
      <p>${end ? `The game is over by ${end.reason}.` : s.engineOn.value ? "Let me think about this one…" : "Turn the engine on and I'll judge this move."}</p>${named}${working}<//>`;
  }
  const note = explain({ node, before, after, grade, you: s.game.value?.you ?? null, opening });
  const moments = s.summary.value?.moments ?? [];
  const nextMoment = node.main && moments.find((i) => i > node.ply);
  return html`
    <${Says} mood=${MOODS[grade]}>
      <strong class="tone-${grade}"><${GradeMark} grade=${grade} />${node.san}<span class="coach-verdict">${note.headline}</span></strong>
      <p>${note.detail}</p>
      ${grade !== "book" && named}
      ${note.bestLine && html`<button type="button" class="line-btn" onClick=${() => s.playLine(node.parent, before.pv.slice(0, 6))}>
        <span>Better was</span><span class="san">${note.bestLine}</span></button>`}
      ${note.reply && html`<button type="button" class="line-btn" onClick=${() => s.playLine(node, after.pv.slice(0, 6))}>
        <span>It runs into</span><span class="san">${note.reply}</span></button>`}
      ${working}
      ${nextMoment > 0 && html`<button type="button" class="next-moment" onClick=${() => s.goTo(s.line.value[nextMoment])}>Next key moment: ${label(s.line.value[nextMoment])}</button>`}
    <//>`;
}

const label = (n) => `${moveLabel(n)} ${n.san}`;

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
      <div class="report-rings">${["w", "b"].map((c) => html`<${Ring} value=${sum.accuracy[c]} label=${`${c === "w" ? game.white : game.black}`} />`)}<p class="quiet">Accuracy</p></div>
      <table>
        <caption class="visually-hidden">Move grades for each player</caption>
        <thead class="visually-hidden"><tr><th scope="col">${game.white}</th><th scope="col">Grade</th><th scope="col">${game.black}</th></tr></thead>
        <tbody>
          ${Object.entries(GRADES).filter(([g]) => g !== "forced" || sum.counts.w[g] || sum.counts.b[g]).map(([g, { plural }]) => html`
            <tr><td>${sum.counts.w[g] ?? 0}</td><th scope="row"><${GradeMark} grade=${g} />${plural}</th><td>${sum.counts.b[g] ?? 0}</td></tr>`)}
        </tbody>
      </table>
      ${mine.length > 0 && html`<a class="button primary" href=${`#/train/mistakes/${game.id}`}>Practice ${mine.length === 1 ? "this mistake" : `these ${mine.length} mistakes`}</a>`}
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
