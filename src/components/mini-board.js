import { html } from "htm/preact";
import { Chess } from "chess.js";

const ROLE = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

/** A picture of a position. `lastMove` is a UCI move to highlight. */
export function MiniBoard({ fen, orientation = "w", lastMove = null }) {
  const at = (square) => {
    const x = "abcdefgh".indexOf(square[0]);
    const y = 8 - square[1];
    return { transform: orientation === "w" ? `translate(${x * 100}%, ${y * 100}%)` : `translate(${(7 - x) * 100}%, ${(7 - y) * 100}%)` };
  };
  const pieces = new Chess(fen).board().flat().filter(Boolean);
  return html`<span class="mini cg-wrap" aria-hidden="true">
    ${lastMove && [lastMove.slice(0, 2), lastMove.slice(2, 4)].map((s) => html`<span class="mini-last" style=${at(s)}></span>`)}
    ${pieces.map((p) => html`<piece class="${ROLE[p.type]} ${p.color === "w" ? "white" : "black"}" style=${at(p.square)}></piece>`)}</span>`;
}
