import { html } from "htm/preact";
import { useEffect, useRef } from "preact/hooks";
import { moveNumberOf } from "../lib/tree.js";
import { isError } from "../lib/score.js";
import { GradeMark } from "./parts.js";
import { IconButton } from "./icons.js";

function Move({ node, current, grade, onSelect }) {
  const active = node === current;
  return html`
    <button type="button" class="move ${active ? "active" : ""}" aria-current=${active ? "true" : null} onClick=${() => onSelect(node)}>
      ${node.san}${grade && (isError(grade) || grade === "best") && html`<${GradeMark} grade=${grade} />`}
    </button>`;
}

/** A side line written the way books print them: 12… Nf6 13. e5 (13. d4) Nd5 */
function Variation({ node, ...rest }) {
  const parts = [];
  let n = node;
  let force = true;
  while (n) {
    const number = moveNumberOf(n.parent.fen);
    if (n.color === "w") parts.push(html`<span class="num">${number}.</span>`);
    else if (force) parts.push(html`<span class="num">${number}…</span>`);
    parts.push(html`<${Move} node=${n} grade=${rest.gradeOf(n)} ...${rest} />`);
    force = false;
    if (n !== node) {
      for (const alt of n.parent.children.slice(1)) {
        parts.push(html`<span class="nested">(<${Variation} node=${alt} ...${rest} />)</span>`);
        force = true;
      }
    }
    n = n.children[0];
  }
  return parts;
}

export function MoveList({ nodes, current, onSelect, gradeOf, onDelete, result, revision }) {
  const box = useRef(null);
  useEffect(() => {
    const active = box.current?.querySelector(".active");
    if (!active) {
      if (box.current) box.current.scrollTop = 0;
      return;
    }
    const a = active.getBoundingClientRect();
    const b = box.current.getBoundingClientRect();
    if (a.top < b.top + 8 || a.bottom > b.bottom - 8) {
      box.current.scrollTop += a.top - b.top - box.current.clientHeight / 2 + a.height / 2;
    }
  }, [current, revision]);

  const share = { current, onSelect, gradeOf };
  const cells = [];
  let column = 0;
  for (const node of nodes.slice(1)) {
    const number = moveNumberOf(node.parent.fen);
    if (column === 0) {
      cells.push(html`<span class="num">${number}</span>`);
      if (node.color === "b") cells.push(html`<span class="gap">…</span>`);
    }
    cells.push(html`<${Move} key=${node.id} node=${node} grade=${gradeOf(node)} ...${share} />`);
    column = node.color === "w" ? 1 : 0;
    const variations = node.parent.children.slice(1);
    if (variations.length) {
      if (column === 1) cells.push(html`<span class="gap">…</span>`);
      column = 0;
      for (const v of variations) {
        cells.push(html`
          <div class="variation" key=${v.id}>
            <div><${Variation} node=${v} ...${share} /></div>
            <${IconButton} icon="close" label="Remove this line" onClick=${() => onDelete(v)} />
          </div>`);
      }
    }
  }
  return html`
    <div class="moves" ref=${box}>
      ${cells.length ? html`<div class="moves-grid">${cells}</div>` : html`<p class="empty">Move a piece to start a line.</p>`}
      ${result && result !== "*" && cells.length > 0 && html`<p class="moves-result">${result.replace("1/2-1/2", "½–½").replace("-", "–")}</p>`}
    </div>`;
}

/** The moves on one line that slides along with the game. */
export function MoveStrip({ nodes, current, onSelect }) {
  const box = useRef(null);
  useEffect(() => {
    const active = box.current.querySelector(".active");
    const left = active ? active.offsetLeft - box.current.clientWidth / 2 + active.offsetWidth / 2 : 0;
    box.current.scrollTo({ left, behavior: "smooth" });
  }, [current]);
  return html`
    <div class="move-strip" ref=${box} aria-label="Moves">
      ${nodes.length < 2 && html`<span class="quiet">The moves appear here.</span>`}
      ${nodes.slice(1).map((n, i) => html`
        ${(n.color === "w" || i === 0) && html`<span class="num">${moveNumberOf(n.parent.fen)}${n.color === "w" ? "." : "…"}</span>`}
        <${Move} key=${n.id} node=${n} current=${current} onSelect=${onSelect} />`)}
    </div>`;
}
