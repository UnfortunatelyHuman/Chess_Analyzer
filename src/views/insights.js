import { html } from "htm/preact";
import { computed } from "@preact/signals";
import { useState } from "preact/hooks";
import { games, openingsReady, puzzles } from "../store.js";
import { insights } from "../lib/insights.js";
import { Says } from "../components/character.js";
import { enqueue, needsReview, batch as reviewing } from "../queue.js";

const data = computed(() => (openingsReady.value, insights(games.value)));

const percent = (x) => (x === null ? "–" : `${Math.round(x)}%`);
const score = (x) => (x === null ? "–" : `${Math.round(x * 100)}%`);

/** The advice for each kind of mistake, and the puzzles that train it. */
const KINDS = {
  lost: ["Losing material", "You left something that could be taken.", "hangingPiece", "Hanging pieces"],
  missed: ["Missing a win of material", "There was something to take, or a tactic that won it.", "fork", "Forks"],
  allowedMate: ["Walking into mate", "Your move allowed a forced mate.", "backRankMate", "Back-rank mates"],
  missedMate: ["Missing a mate", "You had a forced mate and played something else.", "mateIn2", "Mates in two"],
  drift: ["Losing the thread", "Nothing was lost at once, but the position got clearly worse.", "quietMove", "Quiet moves"],
};
const PHASES = { opening: "Opening", middlegame: "Middlegame", endgame: "Endgame" };

export function Insights() {
  const d = data.value;
  const todo = games.value.filter((g) => g.you && needsReview(g));
  if (d.games < 3) {
    return html`
      <div class="page-body blank"><h1>Insights</h1>
        <${Says} big mood="thinking"><strong>I need three of your games first.</strong><p>Then I can tell you where you lose points, which openings suit you, and what to practice.${d.games ? ` You have ${d.games} so far.` : ""}</p><//>
        ${reviewing.value ? html`<p><strong>Reviewing game ${reviewing.value.done + 1} of ${reviewing.value.total}.</strong> This fills in by itself.</p>`
          : todo.length ? html`<button type="button" class="primary big" onClick=${() => enqueue(todo.map((g) => g.id))}>Review ${todo.length} ${todo.length === 1 ? "game" : "games"}</button>`
          : html`<a class="button primary big" href="#/games">Add your games</a>`}
      </div>`;
  }
  const [top] = d.kinds;
  const serious = d.kinds.reduce((n, [, c]) => n + c, 0);
  const phases = Object.entries(d.phases).filter(([, p]) => p.moves >= 10);
  const worst = Math.max(...phases.map(([, p]) => p.loss), 0.01);
  const weakest = phases.length > 1 && phases.reduce((a, b) => (b[1].loss > a[1].loss ? b : a))[0];
  const { low, calm } = d.clock;
  const rate = (c) => (c.errors / c.moves) * 100;
  return html`
    <div class="page-body insights">
      <h1>Insights</h1>
      <p class="quiet">From ${d.games} reviewed games.${todo.length && !reviewing.value ? html` <button type="button" class="link" onClick=${() => enqueue(todo.map((g) => g.id))}>Review ${todo.length} more</button>` : ""}</p>

      ${top && html`
        <${Says} big mood="thinking">
          <strong class="bubble-title">${KINDS[top[0]][0]} costs you the most</strong>
          <p>It's behind ${top[1]} of your ${serious} mistakes and blunders. ${KINDS[top[0]][1]}</p>
          <div class="row"><a class="button primary" href=${`#/train/puzzles/${KINDS[top[0]][2]}`}>Practice ${KINDS[top[0]][3].toLowerCase()}</a><a class="link" href="#/train/mistakes">Replay your mistakes</a></div>
        <//>`}

      <section><h2>Accuracy, game by game</h2><${Trend} points=${d.trend} /></section>

      <div class="insight-pair">
        <section><h2>Where you lose ground</h2>
          <p class="quiet">Winning chances given away on an average move.${weakest ? ` The ${weakest} is your weakest part.` : ""}</p>
          <${Bars} rows=${phases.map(([id, p]) => ({ name: PHASES[id], share: p.loss / worst, value: `${p.loss.toFixed(1)}%` }))} />
        </section>
        <section><h2>What goes wrong</h2>
          <p class="quiet">Mistakes and blunders, by cause.</p>
          ${serious ? html`<${Bars} rows=${d.kinds.map(([k, n]) => ({ name: KINDS[k][0], share: n / d.kinds[0][1], value: n }))} />` : html`<p>None yet. Good going.</p>`}
        </section>
      </div>

      <section><h2>By color</h2>
        <table class="figures"><thead><tr><th scope="col">Side</th><th scope="col">Games</th><th scope="col">Score</th><th scope="col">Accuracy</th></tr></thead>
          <tbody>${[["w", "White", d.white], ["b", "Black", d.black]].map(([c, name, s]) => html`
            <tr><th scope="row"><span class="player-side ${c}"></span>${name}</th><td>${s.games}</td><td>${score(s.score)}</td><td>${percent(s.accuracy)}</td></tr>`)}</tbody></table>
      </section>

      ${d.openings.length > 0 && html`<section><h2>Your openings</h2><${Openings} list=${d.openings} /></section>`}

      ${low.moves >= 10 && calm.moves >= 10 && html`
        <section><h2>Under time pressure</h2>
          <p>With less than 30 seconds left, ${rate(low).toFixed(0)}% of your moves are mistakes or blunders. With more time it's ${rate(calm).toFixed(0)}%.
            ${rate(low) > rate(calm) * 1.5 ? " Playing the opening faster, or a longer time control, would help." : " The clock isn't your problem."}</p></section>`}

      ${puzzles.value.history.length > 4 && html`<section><h2>Puzzle rating</h2><${Trend} unit="" points=${puzzles.value.history.map((h) => ({ value: h.value, label: "" , at: h.at }))} /></section>`}
    </div>`;
}

function Openings({ list }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 6);
  return html`
    <table class="figures openings"><thead><tr><th scope="col">Opening</th><th scope="col">Games</th><th scope="col">Score</th><th scope="col">Accuracy</th></tr></thead>
      <tbody>${shown.map((o) => html`
        <tr><th scope="row"><span class="player-side ${o.color}" title=${o.color === "w" ? "As White" : "As Black"}></span>${o.name}</th><td>${o.games}</td><td>${score(o.points)}</td><td>${percent(o.accuracy)}</td></tr>`)}</tbody></table>
    ${list.length > 6 && html`<button type="button" class="link" onClick=${() => setAll(!all)}>${all ? "Show fewer" : `Show all ${list.length}`}</button>`}`;
}

const Bars = ({ rows }) => html`
  <dl class="bars">${rows.map((r) => html`
    <div><dt>${r.name}</dt><dd><span class="bar" style=${{ width: `${Math.max(2, r.share * 100)}%` }}></span><span>${r.value}</span></dd></div>`)}</dl>`;

/** A line over time. Point at it, or drag a finger along it, to read a value. */
function Trend({ points, unit = "%" }) {
  const [at, setAt] = useState(null);
  const last = points.length - 1;
  if (last < 1) return html`<p class="quiet">Two points are needed to draw a line.</p>`;
  const values = points.map((p) => p.value);
  const step = unit ? 10 : 100;
  const low = Math.floor((Math.min(...values) - step / 4) / step) * step;
  const high = Math.min(unit ? 100 : Infinity, Math.ceil((Math.max(...values) + step / 4) / step) * step);
  const x = (i) => (i / last) * 100;
  const y = (v) => 100 - ((v - low) / (high - low)) * 100;
  // A running average shows the direction better than single games do.
  const smooth = values.map((_, i) => {
    const near = values.slice(Math.max(0, i - 4), i + 1);
    return near.reduce((a, b) => a + b, 0) / near.length;
  });
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last))));
  };
  const key = (e) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (move) setAt(Math.max(0, Math.min(last, (at ?? last) + move)));
  };
  const shown = at === null ? null : points[at];
  const ticks = [low, (low + high) / 2, high];
  return html`
    <figure class="trend">
      <p class="trend-read" aria-live="polite">${shown
        ? html`<strong>${Math.round(shown.value)}${unit}</strong> ${shown.id ? html`<a href=${`#/review/${shown.id}`}>against ${shown.label}</a>, ` : ""}${new Date(shown.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
        : html`<strong>${Math.round(smooth.at(-1))}${unit}</strong> ${unit ? "average of your last five" : "now"}`}</p>
      <div class="trend-plot">
        ${ticks.map((t) => html`<span class="trend-tick" style=${{ top: `${y(t)}%` }}>${Math.round(t)}${unit}</span>`)}
        <div class="trend-area" tabindex="0" role="img" aria-label=${`Line chart from ${Math.round(values[0])} to ${Math.round(values[last])} over ${points.length} points. Use the arrow keys to read each one.`}
          onPointerMove=${pick} onPointerDown=${pick} onPointerLeave=${(e) => e.pointerType === "mouse" && setAt(null)} onKeyDown=${key}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            ${ticks.map((t) => html`<line class="trend-grid" x1="0" x2="100" y1=${y(t)} y2=${y(t)} />`)}
            <polyline class="trend-line" points=${(unit ? smooth : values).map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
          </svg>
          ${unit && points.length <= 60 && points.map((p, i) => html`<span class="trend-dot" style=${{ left: `${x(i)}%`, top: `${y(p.value)}%` }}></span>`)}
          ${shown && html`<span class="trend-dot on" style=${{ left: `${x(at)}%`, top: `${y(shown.value)}%` }}></span>`}
        </div>
      </div>
    </figure>`;
}
