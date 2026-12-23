import { html } from "htm/preact";
import { useEffect, useRef } from "preact/hooks";
import { Icon } from "./icons.js";

/** A dialog that slides up from the bottom on a phone and sits in the middle elsewhere. */
export function Sheet({ title, onClose, children }) {
  const el = useRef(null);
  useEffect(() => {
    const dialog = el.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return html`
    <dialog class="sheet" ref=${el} aria-label=${title} onCancel=${(e) => (e.preventDefault(), onClose())} onClick=${(e) => e.target === el.current && onClose()}>
      <div class="sheet-body">${children}</div>
    </dialog>`;
}

export const Menu = ({ title, items, onClose }) => html`
  <${Sheet} title=${title} onClose=${onClose}>
    <ul class="menu">
      ${items.filter(Boolean).map(({ icon, label, run, disabled, danger }) => html`
        <li><button type="button" class=${danger ? "menu-danger" : ""} disabled=${disabled} onClick=${() => (onClose(), run())}><${Icon} name=${icon} />${label}</button></li>`)}
    </ul>
  <//>`;
