import { html } from "htm/preact";
import { Chess } from "chess.js";

const ROLE = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

export function MiniBoard({ fen }) {
  const pieces = new Chess(fen).board().flat().filter(Boolean);
  return html`<span class="mini cg-wrap" aria-hidden="true">${pieces.map((p) => html`
    <piece class="${ROLE[p.type]} ${p.color === "w" ? "white" : "black"}" style=${{ transform: `translate(${"abcdefgh".indexOf(p.square[0]) * 100}%, ${(8 - p.square[1]) * 100}%)` }}></piece>`)}</span>`;
}
