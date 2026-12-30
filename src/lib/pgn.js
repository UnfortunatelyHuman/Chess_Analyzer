import { Chess, validateFen } from "chess.js";
import { START_FEN, addMove, createRoot, moveNumberOf } from "./tree.js";
import { GRADES } from "./score.js";
import { cleanFen, MAX_PLIES } from "./validate.js";

/** Split a file that may hold many games. */
export function splitPgn(text) {
  const clean = text.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "").trim();
  if (!clean) return [];
  const games = [];
  let current = [];
  let sawMoves = false;
  for (const line of clean.split("\n")) {
    const header = /^\s*\[\s*\w+\s+"/.test(line);
    if (header && sawMoves) {
      games.push(current.join("\n").trim());
      current = [];
      sawMoves = false;
    }
    if (!header && line.trim()) sawMoves = true;
    current.push(line);
  }
  if (current.join("").trim()) games.push(current.join("\n").trim());
  return games;
}

/** Put the blank line between headers and moves that strict parsers expect. */
function normalise(pgn) {
  const lines = pgn.replace(/\r\n?/g, "\n").trim();
  const headers = [];
  const rest = lines.replace(/^\s*(\[\s*\w+\s+"(?:[^"\\]|\\.)*"\s*\]\s*)+/, (block) => {
    headers.push(...block.match(/\[\s*\w+\s+"(?:[^"\\]|\\.)*"\s*\]/g));
    return "";
  });
  return headers.length ? `${headers.join("\n")}\n\n${rest.trim() || "*"}` : rest;
}

const known = (v) => {
  const short = (v ?? "").slice(0, 500);
  return /^\?[.?]*$/.test(short) ? "" : short;
};

/** Parse one game. Throws an Error whose message can be shown to the user. */
export function parsePgn(pgn) {
  const chess = new Chess();
  const text = normalise(pgn.replace(/\\"/g, "'"));
  const variant = text.match(/\[Variant\s+"([^"]+)"/i)?.[1];
  if (variant && !/^(standard|from position|chess)$/i.test(variant)) {
    throw new Error(`This is a ${variant} game. Only standard chess can be analyzed.`);
  }
  try {
    chess.loadPgn(text);
  } catch (e) {
    const detail = String(e.message ?? "");
    const bad = detail.match(/Invalid move in PGN: (\S+)/)?.[1];
    throw new Error(
      bad && /^([KQRBN]?[a-h1-8]?[a-h1-8]?x?[a-h][1-8]|O-O|[a-h]x)/.test(bad)
        ? `“${bad}” isn't a legal move at that point in the game. Check that the moves were copied in full.`
        : "That doesn't read as a chess game. Paste the PGN moves, such as 1. e4 e5 2. Nf3.",
    );
  }
  const history = chess.history({ verbose: true });
  const h = chess.getHeaders();
  const startFen = cleanFen(h.FEN) ?? START_FEN;
  if (!history.length) throw new Error("There are no moves in this game yet.");
  if (history.length > MAX_PLIES) throw new Error("That game is too long to analyze.");

  const clocks = new Map();
  for (const { fen, comment } of chess.getComments()) {
    const clk = comment?.match(/\[%clk\s+([\d:.]+)\]/)?.[1];
    if (clk) clocks.set(fen, clk.replace(/^0:(?=\d\d:)/, "").replace(/\.\d+$/, ""));
  }
  return {
    white: known(h.White) || "White",
    black: known(h.Black) || "Black",
    whiteElo: known(h.WhiteElo),
    blackElo: known(h.BlackElo),
    result: /^(1-0|0-1|1\/2-1\/2)$/.test(h.Result ?? "") ? h.Result : "*",
    date: known(h.UTCDate || h.Date).replace(/\.\?\?/g, ""),
    event: known(h.Event),
    site: known(h.Link || h.Site),
    termination: known(h.Termination),
    startFen,
    moves: history.map((m) => m.from + m.to + (m.promotion ?? "")),
    clocks: history.map((m) => clocks.get(m.after) ?? null),
  };
}

/** Accept a FEN or PGN. Returns { fen } or { games, errors }. */
export function parseInput(text) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Paste a game or position first.");
  if (/^([pnbrqk1-8]+\/){7}[pnbrqk1-8]+(\s|$)/i.test(trimmed)) {
    const parts = trimmed.split(/\s+/);
    const fen = [parts[0], parts[1] ?? "w", parts[2] ?? "-", parts[3] ?? "-", parts[4] ?? "0", parts[5] ?? "1"].join(" ");
    const check = validateFen(fen);
    if (!check.ok) throw new Error(`That position isn't valid: ${check.error.replace(/^Invalid FEN: /, "")}.`);
    return { fen };
  }
  const games = [];
  const errors = [];
  for (const pgn of splitPgn(trimmed)) {
    try {
      games.push(parsePgn(pgn));
    } catch (e) {
      errors.push(e.message);
    }
  }
  if (!games.length) throw new Error(errors[0] ?? "No game found in that text.");
  return { games, errors };
}

export function buildTree(game) {
  const root = createRoot(game.startFen);
  let node = root;
  game.moves.forEach((uci, i) => {
    node = addMove(node, { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    node.clock = game.clocks?.[i] ?? null;
  });
  return root;
}

// Many PGN readers choke on escaped quotes, so don't write any.
const escapeHeader = (s) => String(s).replace(/"/g, "'").replace(/\\/g, "/");

/** Write PGN, including variations, clocks, and (optionally) move grades. */
export function toPgn(game, root, notes = null) {
  const tags = [
    ["Event", game.event || "Chess Analyzer game"],
    ["Site", game.site || "?"],
    ["Date", game.date || "????.??.??"],
    ["Round", "?"],
    ["White", game.white],
    ["Black", game.black],
    ["Result", game.result || "*"],
  ];
  if (game.whiteElo) tags.push(["WhiteElo", game.whiteElo]);
  if (game.blackElo) tags.push(["BlackElo", game.blackElo]);
  if (root.fen !== START_FEN) tags.push(["SetUp", "1"], ["FEN", root.fen]);

  const words = [];
  const write = (node, forceNumber) => {
    const [first, ...rest] = node.children;
    if (!first) return;
    const n = moveNumberOf(node.fen);
    const emit = (child, force) => {
      if (child.color === "w") words.push(`${n}.`);
      else if (force) words.push(`${n}...`);
      words.push(child.san);
      const note = notes?.[child.ply];
      const bits = [];
      if (child.main && note) {
        if (GRADES[note.grade]?.nag) words.push(GRADES[note.grade].nag);
        if (note.score?.cp !== undefined) bits.push(`[%eval ${(note.score.cp / 100).toFixed(2)}]`);
        else if (note.score?.mate) bits.push(`[%eval #${note.score.mate}]`);
      }
      if (child.clock) bits.push(`[%clk ${child.clock.split(":").length < 3 ? "0:" : ""}${child.clock}]`);
      if (bits.length) words.push(`{ ${bits.join(" ")} }`);
      return bits.length > 0;
    };
    const commented = emit(first, forceNumber);
    for (const alt of rest) {
      words.push("(");
      const c = emit(alt, true);
      write(alt, c);
      words.push(")");
    }
    write(first, commented || rest.length > 0);
  };
  write(root, true);
  words.push(game.result || "*");

  const lines = [""];
  for (const w of words.join(" ").replace(/\( /g, "(").replace(/ \)/g, ")").split(" ")) {
    if (lines.at(-1).length + w.length > 79) lines.push("");
    lines[lines.length - 1] += (lines.at(-1) ? " " : "") + w;
  }
  return `${tags.map(([k, v]) => `[${k} "${escapeHeader(v)}"]`).join("\n")}\n\n${lines.join("\n")}\n`;
}


