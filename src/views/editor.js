// Setting up a position by hand.
import { html } from "htm/preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Chessground } from "@lichess-org/chessground";
import { Chess } from "chess.js";
import { START_FEN } from "../lib/tree.js";
import { openPosition } from "../session.js";
import { settings } from "../store.js";
import { copy } from "./review.js";
import { PieceIcon, Segmented } from "../components/parts.js";
import { Icon } from "../components/icons.js";
import { Action, Workspace } from "../components/workspace.js";

const ROLES = ["king", "queen", "rook", "bishop", "knight", "pawn"];

/** Castling is allowed wherever king and rook stand on their first squares. */
function castling(pieces) {
  const is = (square, role, color) => pieces.get(square)?.role === role && pieces.get(square)?.color === color;
  const rights = [["K", "e1", "h1", "white"], ["Q", "e1", "a1", "white"], ["k", "e8", "h8", "black"], ["q", "e8", "a8", "black"]]
    .filter(([, king, rook, color]) => is(king, "king", color) && is(rook, "rook", color)).map(([r]) => r).join("");
  return rights || "-";
}

function problem(fen) {
  try {
    const chess = new Chess(fen);
    const waiting = chess.turn() === "w" ? "b" : "w";
    const king = chess.board().flat().find((p) => p?.type === "k" && p.color === waiting);
    if (chess.isAttacked(king.square, chess.turn())) return `${waiting === "w" ? "White" : "Black"} is in check, so it has to be ${waiting === "w" ? "White" : "Black"}'s move.`;
    if (!chess.moves().length) return "There are no legal moves here.";
    return null;
  } catch (e) {
    return /king/i.test(e.message) ? "Each side needs exactly one king." : /pawn/i.test(e.message) ? "Pawns can't stand on the first or last rank." : "That position isn't possible.";
  }
}

export function Editor({ fen = START_FEN }) {
  const el = useRef(null);
  const ground = useRef(null);
  const [hand, setHand] = useState("move"); // "move", "erase" or "white pawn"
  const [turn, setTurn] = useState(fen.split(" ")[1] ?? "w");
  const [placed, setPlaced] = useState(fen.split(" ")[0]);
  const [flipped, setFlipped] = useState(false);
  const holding = useRef(hand);
  holding.current = hand;
  const read = () => setPlaced(ground.current.getFen());

  useLayoutEffect(() => {
    ground.current = Chessground(el.current, {
      fen: placed,
      coordinates: settings.value.coordinates,
      animation: { enabled: false },
      highlight: { lastMove: false, check: false },
      movable: { free: true, color: "both", showDests: false },
      premovable: { enabled: false },
      draggable: { deleteOnDropOff: true },
      drawable: { enabled: false },
      events: {
        change: read,
        select: (square) => {
          if (holding.current === "move") return;
          const [color, role] = holding.current.split(" ");
          const there = ground.current.state.pieces.get(square);
          const same = there?.role === role && there?.color === color;
          ground.current.setPieces(new Map([[square, role && !same ? { color, role } : undefined]]));
          ground.current.selectSquare(null);
          read();
        },
      },
    });
    return () => ground.current.destroy();
  }, []);
  useEffect(() => ground.current.set({ orientation: flipped ? "black" : "white" }), [flipped]);
  useEffect(() => ground.current.set({ draggable: { enabled: hand === "move" } }), [hand]);

  const load = (value) => {
    ground.current.set({ fen: value.split(" ")[0] });
    setTurn(value.split(" ")[1]);
    read();
  };
  const full = `${placed} ${turn} ${ground.current ? castling(ground.current.state.pieces) : "KQkq"} - 0 1`;
  const wrong = problem(full);
  const row = (color) => html`
    <div class="palette" role="group" aria-label=${`${color === "white" ? "White" : "Black"} pieces`}>
      ${ROLES.map((role) => html`<button type="button" aria-pressed=${hand === `${color} ${role}`} aria-label=${`Place a ${color} ${role}`} onClick=${() => setHand(hand === `${color} ${role}` ? "move" : `${color} ${role}`)}>
        <${PieceIcon} role=${role} color=${color} /></button>`)}
      ${color === "white"
        ? html`<button type="button" aria-pressed=${hand === "erase"} aria-label="Erase pieces" onClick=${() => setHand(hand === "erase" ? "move" : "erase")}><${Icon} name="trash" /></button>`
        : html`<button type="button" aria-pressed=${hand === "move"} aria-label="Move pieces" onClick=${() => setHand("move")}><${Icon} name="move" /></button>`}
    </div>`;

  return html`
    <${Workspace} title="Set up a position" back="#/board"
      menu=${[
        { icon: "flip", label: "Flip the board", run: () => setFlipped(!flipped) },
        { icon: "undo", label: "Starting position", run: () => load(START_FEN) },
        { icon: "trash", label: "Clear the board", run: () => load("4k3/8/8/8/8/8/8/4K3 w") },
        { icon: "copy", label: "Copy as FEN", run: () => copy(full, "Position copied as FEN.") },
      ]}
      top=${row("black")} under=${row("white")}
      board=${html`<div class="board"><div ref=${el} class="cg-wrap"></div></div>`}
      actions=${html`
        <${Action} icon="play" label="Play from here" disabled=${wrong} onClick=${() => (location.hash = `#/play/${encodeURIComponent(full)}`)} />
        <${Action} main icon="search" label="Analyze" disabled=${wrong} onClick=${() => (openPosition(full), (location.hash = "#/board"))} />`}>
      <section class="coach ${wrong ? "tone-mistake" : ""}" aria-live="polite">
        <h2>${hand === "move" ? "Drag pieces where you want them" : hand === "erase" ? "Tap a piece to remove it" : `Tap squares to place a ${hand}`}</h2>
        <p>${wrong ?? "Pick a piece from either row to add more. Drag one off the board to remove it."}</p>
      </section>
      <${Segmented} label="Whose move it is" value=${turn} onChange=${setTurn} options=${[["w", "White to move"], ["b", "Black to move"]]} />
    <//>`;
}
