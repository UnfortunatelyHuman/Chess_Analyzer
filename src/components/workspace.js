// The frame every board screen shares. Nothing here scrolls except the panel:
// on a phone the board stays pinned above it and the buttons stay below it.
import { html } from "htm/preact";
import { signal } from "@preact/signals";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon, IconButton } from "./icons.js";
import { Menu } from "./sheet.js";

/** True while a board screen is open, so the phone can hide its tab bar. */
export const focused = signal(false);

/**
 * `top` sits above the board, next to the back button and menu; `under` below it.
 * The panel goes back to its top whenever `scrollKey` changes. `actions` is the row of buttons that is always in reach.
 */
export function Workspace({ title, back, menu, top, bar, board, under, actions, wide = false, scrollKey, children }) {
  const panel = useRef(null);
  useLayoutEffect(() => void (panel.current.scrollTop = 0), [scrollKey]);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    focused.value = true;
    return () => (focused.value = false);
  }, []);
  return html`
    <div class="workspace">
      <h1 class="visually-hidden">${title}</h1>
      <div class="stage"><div class="stage-inner ${bar ? "with-bar" : ""} ${wide ? "tall-under" : ""}">
        <div class="stage-top">
          <a class="icon-btn back" href=${back} aria-label="Back" title="Back"><${Icon} name="chevron" /></a>
          ${top}
          ${menu && html`<${IconButton} icon="more" label="More options" onClick=${() => setOpen(true)} />`}
        </div>
        ${bar}
        ${board}
        ${under && html`<div class="stage-under">${under}</div>`}
      </div></div>
      <aside class="panel" ref=${panel}>${children}</aside>
      ${actions && html`<div class="actions" role="toolbar" aria-label="Actions">${actions}</div>`}
      ${open && html`<${Menu} title="More options" items=${menu} onClose=${() => setOpen(false)} />`}
    </div>`;
}

/** A labelled button for the action row. */
export const Action = ({ icon, label, main = false, ...props }) => html`
  <button type="button" class="action ${main ? "action-main" : ""}" ...${props}><${Icon} name=${icon} size=${22} /><span>${label}</span></button>`;
