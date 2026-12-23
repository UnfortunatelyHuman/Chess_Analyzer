import { html } from "htm/preact";
import { useMemo } from "preact/hooks";
import { drawPiece } from "../lib/shapes.js";
import { COACH } from "../lib/cast.js";

/** One of the cast, drawn with a face. `look` is where the eyes point, from -1 to 1 each way. */
export function Character({ who = COACH, mood = "idle", look = [0, 0], tile = false }) {
  const svg = useMemo(
    () => drawPiece(who.role, { fill: who.fill, shade: who.shade, line: "#10352a", face: { mood, look, glasses: who.glasses } }),
    [who, mood, look.join()],
  );
  return html`<span class="character ${tile ? "on-tile" : ""}" data-mood=${mood} style=${tile ? { "--tile": who.fill } : null} aria-hidden="true">
    <svg key=${mood} viewBox="0 0 100 100" dangerouslySetInnerHTML=${{ __html: svg }}></svg></span>`;
}

/** A character with a speech bubble. Screen readers hear the bubble when it changes. */
export const Says = ({ who = COACH, mood, look, name = false, big = false, children }) => html`
  <div class="says ${big ? "says-big" : ""}">
    <${Character} who=${who} mood=${mood} look=${look} />
    <div class="bubble" aria-live="polite">${name && html`<strong class="bubble-name">${who.name}</strong>`}${children}</div>
  </div>`;
