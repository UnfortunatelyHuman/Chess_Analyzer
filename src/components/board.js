import { html } from "htm/preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Chessground } from "@lichess-org/chessground";
import { Chess } from "chess.js";
import { legalDests, needsPromotion, turnOf } from "../lib/tree.js";
import { GRADES } from "../lib/score.js";
import { settings } from "../store.js";

const LONG = { w: "white", b: "black" };
const ROLES = { q: "queen", n: "knight", r: "rook", b: "bishop" };

const BRUSHES = {
  green: { key: "g", color: "#2f8f7d", opacity: 0.9, lineWidth: 10 },
  red: { key: "r", color: "#b3224f", opacity: 0.85, lineWidth: 10 },
  blue: { key: "b", color: "#2f6fa8", opacity: 0.85, lineWidth: 10 },
  yellow: { key: "y", color: "#c99a1c", opacity: 0.9, lineWidth: 10 },
  engine: { key: "e", color: "#0f5668", opacity: 1, lineWidth: 11 },
  engineAlt: { key: "a", color: "#17677a", opacity: 0.4, lineWidth: 7 },
};

/** Round grade marker pinned to the corner of the square a move landed on. */
const badge = (square, grade) => ({
  orig: square,
  customSvg: {
    center: "orig",
    html: `<g transform="translate(74 -4)"><circle cx="15" cy="15" r="17" class="badge-ring"/><circle cx="15" cy="15" r="15" class="badge-${grade}"/><text x="15" y="21" text-anchor="middle" class="badge-text">${GRADES[grade].symbol}</text></g>`,
  },
});

/**
 * The board. `movable` is "w", "b", "both" or null. `onMove(uci)` returns false
 * to refuse a move, which puts the piece back.
 */
export function Board({ fen, orientation = "w", lastMove = null, movable = null, onMove, arrows = [], grade = null, premove = false, label = "Chessboard" }) {
  const el = useRef(null);
  const ground = useRef(null);
  const [promoting, setPromoting] = useState(null);
  const latest = useRef({});
  latest.current = { fen, onMove };
  const { coordinates, blindfold } = settings.value;
  const turn = turnOf(fen);
  const canMove = movable === "both" || movable === turn;

  const config = () => ({
    fen,
    orientation: LONG[orientation],
    turnColor: LONG[turn],
    lastMove: lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : undefined,
    check: false,
    coordinates,
    movable: {
      free: false,
      color: movable === "both" ? LONG[turn] : movable ? LONG[movable] : undefined,
      dests: canMove ? legalDests(fen) : new Map(),
    },
    premovable: { enabled: premove },
    draggable: { enabled: Boolean(movable) },
    selectable: { enabled: Boolean(movable) },
  });

  const submit = (uci) => {
    if (latest.current.onMove?.(uci) === false) ground.current.set(latest.current.config());
  };
  latest.current.config = config;

  useLayoutEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ground.current = Chessground(el.current, {
      ...config(),
      animation: { enabled: !calm, duration: 180 },
      highlight: { lastMove: true, check: true },
      drawable: { enabled: true, brushes: BRUSHES },
      events: {},
    });
    ground.current.set({
      movable: {
        events: {
          after: (from, to, meta) => {
            if (needsPromotion(latest.current.fen, from, to)) {
              if (meta.premove) submit(`${from}${to}q`);
              else setPromoting({ from, to });
            } else submit(from + to);
          },
        },
      },
    });
    return () => ground.current.destroy();
  }, []);

  useLayoutEffect(() => {
    setPromoting(null);
    ground.current.set({ ...config(), drawable: { shapes: [] } });
    const inCheck = isCheck(fen);
    ground.current.set({ check: inCheck ? LONG[turn] : false });
    if (premove && canMove) ground.current.playPremove();
  }, [fen, orientation, movable, premove, coordinates]);

  useEffect(() => {
    const shapes = arrows.map(({ uci, brush }) => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush }));
    if (grade && lastMove) shapes.push(badge(lastMove.slice(2, 4), grade));
    ground.current.setAutoShapes(shapes);
  }, [JSON.stringify(arrows), grade, lastMove, fen]);

  const cancel = () => {
    setPromoting(null);
    ground.current.set(config());
  };

  return html`
    <div class="board ${blindfold ? "blindfold" : ""}">
      <div ref=${el} class="cg-wrap" role="img" aria-label=${label}></div>
      ${promoting && html`<${Promotion} ...${promoting} color=${turn} orientation=${orientation} onCancel=${cancel}
        onPick=${(p) => (setPromoting(null), submit(promoting.from + promoting.to + p))} />`}
    </div>`;
}

const isCheck = (fen) => new Chess(fen).inCheck();

function Promotion({ to, color, orientation, onPick, onCancel }) {
  const file = "abcdefgh".indexOf(to[0]);
  const column = orientation === "w" ? file : 7 - file;
  const atTop = (to[1] === "8") === (orientation === "w");
  const first = useRef(null);
  useEffect(() => first.current?.focus(), []);
  return html`
    <div class="promotion" onClick=${onCancel} onKeyDown=${(e) => e.key === "Escape" && onCancel()}>
      <div class="promotion-choices ${atTop ? "" : "from-bottom"}" style=${{ left: `${column * 12.5}%` }}>
        ${Object.entries(ROLES).map(([key, role], i) => html`
          <button type="button" ref=${i === 0 ? first : null} aria-label=${`Promote to ${role}`}
            onClick=${(e) => (e.stopPropagation(), onPick(key))}>
            <span class="cg-wrap piece-icon"><piece class="${role} ${LONG[color]}"></piece></span>
          </button>`)}
      </div>
    </div>`;
}
