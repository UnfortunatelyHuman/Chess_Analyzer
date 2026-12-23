import { html } from "htm/preact";
import { useMemo } from "preact/hooks";

const COLORS = ["#ffd166", "#ff9b85", "#8fd0f5", "#c9b8f7", "#f9a8cb", "#fff3d6"];

/** A burst of board squares. Decoration only, so reduced motion hides it. */
export function Confetti({ count = 44 }) {
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        "--x": `${(Math.random() * 2 - 1) * 48}vw`,
        "--y": `${-20 - Math.random() * 45}vh`,
        "--turn": `${Math.random() * 900 - 450}deg`,
        "--size": `${8 + Math.random() * 9}px`,
        background: COLORS[i % COLORS.length],
        animationDelay: `${Math.random() * 0.12}s`,
      })),
    [],
  );
  return html`<div class="confetti" aria-hidden="true">${bits.map((style) => html`<i style=${style}></i>`)}</div>`;
}

/** A dial from 0 to 100. */
export const Ring = ({ value, label, size = 88, children }) => html`
  <div class="ring" style=${{ width: `${size}px` }}>
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ring-track" cx="50" cy="50" r="42" /><circle class="ring-fill" cx="50" cy="50" r="42" pathLength="100" style=${{ "--value": Math.max(0, Math.min(100, value ?? 0)) }} /></svg>
    <strong>${children ?? (value === null || value === undefined ? "–" : Math.round(value))}</strong>
    ${label && html`<span>${label}</span>`}
  </div>`;
