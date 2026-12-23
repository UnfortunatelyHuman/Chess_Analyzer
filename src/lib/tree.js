// A game is a tree of positions. The first child of each node is the main line;
// other children are variations. Nodes are plain objects and are never copied,
// so views can compare them by identity.
import { Chess } from "chess.js";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

let nextId = 1;

export const turnOf = (fen) => fen.split(" ")[1];
export const moveNumberOf = (fen) => Number(fen.split(" ")[5]) || 1;

export function createRoot(fen = START_FEN) {
  return { id: nextId++, fen, ply: 0, parent: null, children: [], san: null, uci: null, main: true };
}

/** Play a move from a node. Returns the existing child when the move is already there. */
export function addMove(node, move) {
  const chess = new Chess(node.fen);
  let played;
  try {
    played = chess.move(typeof move === "string" ? move : { promotion: "q", ...move });
  } catch {
    return null;
  }
  const uci = played.from + played.to + (played.promotion ?? "");
  const existing = node.children.find((c) => c.uci === uci);
  if (existing) return existing;
  const child = {
    id: nextId++,
    fen: chess.fen(),
    ply: node.ply + 1,
    parent: node,
    children: [],
    san: played.san,
    uci,
    color: played.color,
    captured: played.captured ?? null,
    check: chess.inCheck(),
    main: node.main && node.children.length === 0,
  };
  node.children.push(child);
  return child;
}

export const uciToMove = (uci) => ({
  from: uci.slice(0, 2),
  to: uci.slice(2, 4),
  ...(uci[4] ? { promotion: uci[4] } : {}),
});

export function mainLine(root) {
  const line = [root];
  while (line.at(-1).children[0]) line.push(line.at(-1).children[0]);
  return line;
}

export function lastOf(node) {
  while (node.children[0]) node = node.children[0];
  return node;
}

export function pathTo(node) {
  const path = [];
  for (let n = node; n; n = n.parent) path.unshift(n);
  return path;
}

/** The main-line node a variation started from (or the node itself). */
export function branchPoint(node) {
  while (!node.main) node = node.parent;
  return node;
}

export function removeBranch(node) {
  const siblings = node.parent.children;
  siblings.splice(siblings.indexOf(node), 1);
  return node.parent;
}

/** "12." or "12…" for the move that led to this node. */
export function moveLabel(node) {
  const n = moveNumberOf(node.parent.fen);
  return node.color === "w" ? `${n}.` : `${n}…`;
}

/** Legal moves for the board, as square -> destination squares. */
export function legalDests(fen) {
  const dests = new Map();
  for (const m of new Chess(fen).moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    dests.get(m.from).push(m.to);
  }
  return dests;
}

export function needsPromotion(fen, from, to) {
  return new Chess(fen).moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion);
}

/** Turn engine moves (UCI) into readable notation. */
export function lineToSan(fen, uciMoves, limit = Infinity) {
  const chess = new Chess(fen);
  const out = [];
  for (const uci of uciMoves.slice(0, limit)) {
    let m;
    const number = chess.moveNumber();
    try {
      m = chess.move(uciToMove(uci));
    } catch {
      break;
    }
    out.push({ san: m.san, uci, color: m.color, number, fen: chess.fen() });
  }
  return out;
}

export function lineText(fen, uciMoves, limit) {
  return lineToSan(fen, uciMoves, limit)
    .map((m, i) => (m.color === "w" ? `${m.number}. ${m.san}` : i === 0 ? `${m.number}… ${m.san}` : m.san))
    .join(" ");
}

/** How the game stands on the board, or null while it is still going. */
export function gameEnd(fen, history = []) {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { result: chess.turn() === "w" ? "0-1" : "1-0", reason: "checkmate" };
  if (chess.isStalemate()) return { result: "1/2-1/2", reason: "stalemate" };
  if (chess.isInsufficientMaterial()) return { result: "1/2-1/2", reason: "insufficient material" };
  if (Number(fen.split(" ")[4]) >= 100) return { result: "1/2-1/2", reason: "the 50-move rule" };
  const key = (f) => f.split(" ").slice(0, 4).join(" ");
  if (history.filter((f) => key(f) === key(fen)).length >= 3) return { result: "1/2-1/2", reason: "threefold repetition" };
  return null;
}

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FULL = { q: 1, r: 2, b: 2, n: 2, p: 8 };

/** Material balance (White minus Black) and what each side has captured. */
export function material(fen) {
  const count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 } };
  for (const ch of fen.split(" ")[0]) {
    if (/[a-z]/i.test(ch)) count[ch === ch.toUpperCase() ? "w" : "b"][ch.toLowerCase()]++;
  }
  const sum = (c) => Object.entries(count[c]).reduce((s, [p, n]) => s + VALUES[p] * n, 0);
  const missing = (c) => Object.entries(FULL).flatMap(([p, n]) => Array(Math.max(0, n - count[c][p])).fill(p));
  return { balance: sum("w") - sum("b"), capturedBy: { w: missing("b"), b: missing("w") } };
}
