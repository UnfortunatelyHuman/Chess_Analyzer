// The frame every board screen shares. Nothing here scrolls except the panel:
// on a phone the board stays pinned above it and the buttons stay below it.
import { html } from "htm/preact";
import { signal } from "@preact/signals";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { phone, sideways } from "../store.js";
import { Icon, IconButton } from "./icons.js";
import { Menu } from "./sheet.js";

/** True while a board screen is open, so the phone can hide its tab bar. */
export const focused = signal(false);

/**
 * `top` sits in the first row, next to the back button and menu; `under` below
 * the board. `scene` is whoever is talking: they stand on the board on a phone,
 * and head the panel on a wide screen. The panel goes back to its top whenever
 * `scrollKey` changes. `actions` is the row of buttons that is always in reach.
 */
export function Workspace({ title, back, menu, top, scene, bar, board, under, actions, tall = false, scrollKey, children }) {
  const panel = useRef(null);
  useLayoutEffect(() => void (panel.current.scrollTop = 0), [scrollKey]);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    focused.value = true;
    return () => (focused.value = false);
  }, []);
  const above = scene && phone.value && !sideways.value;
  return html`
    <div class="workspace ${above ? "has-scene" : ""}">
      <h1 class="visually-hidden">${title}</h1>
      <div class="stage"><div class="stage-inner ${bar ? "with-bar" : ""} ${tall ? "tall-under" : ""}">
        <div class="stage-top">
          <a class="icon-btn back" href=${back} aria-label="Back" title="Back"><${Icon} name="chevron" /></a>
          ${top}
          ${menu && html`<${IconButton} icon="more" label="More options" onClick=${() => setOpen(true)} />`}
        </div>
        ${above && html`<div class="scene">${scene}</div>`}
        ${bar}
        ${board}
        ${under && html`<div class="stage-under">${under}</div>`}
      </div></div>
      <aside class="panel" ref=${panel}>${!above && scene}${children}</aside>
      ${actions && html`<div class="actions" role="toolbar" aria-label="Actions">${actions}</div>`}
      ${open && html`<${Menu} title="More options" items=${menu} onClose=${() => setOpen(false)} />`}
    </div>`;
}

/** A labelled button for the action row. */
export const Action = ({ icon, label, main = false, ...props }) => html`
  <button type="button" class="action ${main ? "action-main" : ""}" ...${props}><${Icon} name=${icon} size=${22} /><span>${label}</span></button>`;

/** Where a character should look to follow a move: down at the board, or across to it. */
export function lookAt(uci, orientation) {
  if (!phone.value || sideways.value) return [-1, 0.3];
  if (!uci) return [0, 0.6];
  const file = "abcdefgh".indexOf(uci[2]);
  return [((orientation === "w" ? file : 7 - file) - 2) / 4, 0.9].map((v) => Math.max(-1, Math.min(1, v)));
}
