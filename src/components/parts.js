import { html } from "htm/preact";
import { useRef } from "preact/hooks";
import { GRADES, formatScore, isError, winPercent } from "../lib/score.js";
import { material, moveLabel } from "../lib/tree.js";

const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen" };

export const PieceIcon = ({ role, color = "white" }) => html`<span class="cg-wrap piece-icon" aria-hidden="true"><piece class="${role} ${color}"></piece></span>`;

/** The king of a side on a square, wherever we say whose move or whose pieces it is. */
export const SideMark = ({ color }) => html`
  <span class="player-avatar" role="img" aria-label=${color === "w" ? "White" : "Black"}><${PieceIcon} role="king" color=${color === "w" ? "white" : "black"} /></span>`;

export function PlayerBar({ name, rating, piece = null, color, fen, clock, active = false, running = false, low = false, result, showCaptured = true }) {
  const { balance, capturedBy } = material(fen);
  const lead = color === "w" ? balance : -balance;
  return html`
    <div class="player ${active ? "to-move" : ""}">
      ${piece
        ? html`<span class="player-avatar"><${PieceIcon} role=${piece} color=${color === "w" ? "white" : "black"} /></span>`
        : html`<${SideMark} color=${color} />`}
      <span class="player-name">${name}</span>
      ${rating && html`<span class="player-rating">${rating}</span>`}
      ${result && html`<span class="player-result">${result}</span>`}
      <span class="captured" aria-hidden="true">
        ${showCaptured && capturedBy[color].map((p) => html`<${PieceIcon} role=${NAMES[p]} color=${color === "w" ? "black" : "white"} />`)}
        ${lead > 0 && html`<span class="lead">+${lead}</span>`}
      </span>
      ${clock && html`<span class="clock ${running ? "running" : ""} ${low ? "low" : ""}">${clock}</span>`}
    </div>`;
}

export function EvalBar({ score, orientation }) {
  const white = winPercent(score);
  const ahead = score?.mate !== undefined ? white > 50 : (score?.cp ?? 0) >= 0;
  return html`
    <div class="eval-bar ${orientation === "b" ? "flipped" : ""}" role="img" aria-label=${`Evaluation ${formatScore(score)}`}>
      <div class="eval-white" style=${{ "--share": white / 100 }}></div>
      <span class="eval-text ${ahead ? "on-white" : "on-black"}">${score ? formatScore(score).replace(/^[+−]/, "") : ""}</span>
    </div>`;
}

export const GradeMark = ({ grade }) => html`<span class="mark mark-${grade}" title=${GRADES[grade].label}>${GRADES[grade].symbol}</span>`;

/**
 * The whole game as one band: White's territory against Black's, move by move.
 * Drag along it to move through the game.
 */
export function River({ nodes, evals, grades, current, onSelect }) {
  const el = useRef(null);
  const total = nodes.length - 1;
  const x = (i) => (total ? (i / total) * 100 : 0);
  const pick = (e) => {
    const box = el.current.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left) / box.width) * total);
    onSelect(nodes[Math.max(0, Math.min(total, i))]);
  };
  const key = (e) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect(nodes[Math.max(0, Math.min(total, current + step))]);
  };

  // Runs of scored positions; gaps stay empty while a report is filling in.
  const runs = [];
  evals.forEach((e, i) => {
    if (!e) return;
    if (evals[i - 1] && runs.length) runs.at(-1).push(i);
    else runs.push([i]);
  });
  const y = (i) => 100 - winPercent(evals[i].score);
  const area = (run) => `M${x(run[0])},100 ${run.map((i) => `L${x(i)},${y(i)}`).join(" ")} L${x(run.at(-1))},100Z`;
  const here = nodes[current];
  const label = here?.san ? `${moveLabel(here)} ${here.san}` : "Start";

  return html`
    <div class="river" ref=${el} role="slider" tabindex="0" aria-label="Position in the game" aria-valuemin="0" aria-valuemax=${total}
      aria-valuenow=${current} aria-valuetext=${`${label}, ${formatScore(evals[current]?.score)}`} onKeyDown=${key}
      onPointerDown=${(e) => (e.currentTarget.setPointerCapture(e.pointerId), pick(e))}
      onPointerMove=${(e) => e.buttons && pick(e)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${runs.map((run) => html`<rect class="river-black" x=${x(run[0])} width=${x(run.at(-1)) - x(run[0])} y="0" height="100" /><path class="river-white" d=${area(run)} />`)}
        <line class="river-mid" x1="0" x2="100" y1="50" y2="50" />
      </svg>
      ${grades?.map((g, i) => isError(g) && evals[i] && html`<span class="river-dot dot-${g}" style=${{ left: `${x(i)}%`, top: `${y(i)}%` }}></span>`)}
      <span class="river-now" style=${{ left: `${x(current)}%` }}></span>
    </div>`;
}

export function Segmented({ label, options, value, onChange }) {
  return html`
    <div class="segmented" role="group" aria-label=${label}>
      ${options.map(([v, text]) => html`<button type="button" aria-pressed=${v === value} onClick=${() => onChange(v)}>${text}</button>`)}
    </div>`;
}
