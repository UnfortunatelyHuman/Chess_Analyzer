// A game against the engine. Lives outside the view so it survives navigation,
// and is saved after each move so it survives a reload.
import { batch, signal } from "@preact/signals";
import { Engine } from "./lib/engine.js";
import { addMove, createRoot, gameEnd, pathTo, START_FEN, turnOf, uciToMove } from "./lib/tree.js";
import { other, winPercentFor } from "./lib/score.js";
import { play, playMove } from "./lib/sound.js";
import { RIVALS } from "./lib/cast.js";
import { cleanRecord } from "./lib/validate.js";
import { addGame, markActive, notify } from "./store.js";

// The first three pick from several moves so that they err the way people do;
// the rest use Stockfish's own strength limit.
export const LEVELS = [
  { name: "Beginner", depth: 3, spread: 16 },
  { name: "Casual", depth: 5, spread: 8 },
  { name: "Improver", depth: 7, spread: 3.5 },
  { name: "Club player", elo: 1500, movetime: 250 },
  { name: "Strong club player", elo: 1900, movetime: 350 },
  { name: "Expert", elo: 2300, movetime: 500 },
  { name: "Full strength", movetime: 900 },
];

export const TIMES = [
  { id: "none", name: "No clock" },
  { id: "1+0", name: "1 min", base: 60, inc: 0 },
  { id: "3+2", name: "3 min + 2 s", base: 180, inc: 2 },
  { id: "5+5", name: "5 min + 5 s", base: 300, inc: 5 },
  { id: "10+0", name: "10 min", base: 600, inc: 0 },
  { id: "15+10", name: "15 min + 10 s", base: 900, inc: 10 },
];

export const STARTS = [
  { group: "Game", name: "Standard start", fen: START_FEN },
  { group: "Openings", name: "Ruy Lopez", fen: "r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3" },
  { group: "Openings", name: "Italian Game", fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3" },
  { group: "Openings", name: "Sicilian Defense", fen: "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2" },
  { group: "Openings", name: "French Defense", fen: "rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq - 0 3" },
  { group: "Openings", name: "Caro-Kann Defense", fen: "rnbqkbnr/pp2pppp/2p5/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq - 0 3" },
  { group: "Openings", name: "Queen's Gambit", fen: "rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 2" },
  { group: "Endgames", name: "Queen and king against king", fen: "8/8/8/4k3/8/8/8/3QK3 w - - 0 1", you: "w" },
  { group: "Endgames", name: "Rook and king against king", fen: "8/8/8/8/8/2k5/8/R2K4 w - - 0 1", you: "w" },
  { group: "Endgames", name: "Lucena: win with rook and pawn", fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", you: "w" },
];

export const match = signal(null); // { root, you, level, time, startedAt }
export const node = signal(null);
export const outcome = signal(null); // { result, reason }
export const clocks = signal(null); // seconds left, { w, b }
export const thinking = signal(false);
export const hint = signal(null);

/** Finished games against each level: { [level]: [won, drawn, lost] } */
const RECORD = "ca.record";
const readRecord = () => {
  try {
    return cleanRecord(JSON.parse(localStorage.getItem(RECORD)));
  } catch {
    return {};
  }
};
export const record = signal(readRecord());
function count({ result }) {
  const { level, you } = match.value;
  const i = result === "1/2-1/2" ? 1 : (result === "1-0") === (you === "w") ? 0 : 2;
  const now = [...(record.value[level] ?? [0, 0, 0])];
  now[i]++;
  record.value = { ...record.value, [level]: now };
  localStorage.setItem(RECORD, JSON.stringify(record.value));
}

let engine = null;
let search = null;
let ticker = null;
let lastTick = 0;
const KEY = "ca.match";

const run = (request) => {
  engine ??= new Engine();
  return (search = engine.search(request));
};
const halt = () => {
  search?.stop();
  search = null;
  thinking.value = false;
  hint.value = null;
};

export function begin({ you, level, time, fen = START_FEN }) {
  halt();
  const root = createRoot(fen);
  const t = TIMES.find((x) => x.id === time) ?? TIMES[0];
  batch(() => {
    match.value = { root, you, level, time: t };
    node.value = root;
    outcome.value = null;
    clocks.value = t.base ? { w: t.base, b: t.base } : null;
  });
  after();
}

/** The same opponent again, with the colours swapped. */
export function rematch() {
  const { root, you, level, time } = match.value;
  begin({ you: other(you), level, time: time.id, fen: root.fen });
}

export function quit() {
  halt();
  stopClock();
  localStorage.removeItem(KEY);
  match.value = null;
}

const line = () => pathTo(node.value);

function save() {
  const { root, you, level, time } = match.value;
  if (outcome.value) return localStorage.removeItem(KEY);
  const moves = line().slice(1).map((n) => [n.uci, n.clock ?? null]);
  localStorage.setItem(KEY, JSON.stringify({ fen: root.fen, you, level, time: time.id, moves, clocks: clocks.value }));
}

export function resume() {
  if (match.value) return;
  try {
    const old = JSON.parse(localStorage.getItem(KEY));
    if (!old || !LEVELS[old.level]) return;
    const root = createRoot(old.fen);
    let n = root;
    for (const [uci, clock] of old.moves) {
      n = addMove(n, uciToMove(uci));
      n.clock = typeof clock === "string" ? clock : null;
    }
    const time = TIMES.find((t) => t.id === old.time) ?? TIMES[0];
    const running = time.base && Number.isFinite(old.clocks?.w) && Number.isFinite(old.clocks?.b);
    batch(() => {
      match.value = { root, you: old.you === "b" ? "b" : "w", level: old.level, time };
      node.value = n;
      outcome.value = null;
      clocks.value = running ? { w: old.clocks.w, b: old.clocks.b } : null;
    });
    after();
  } catch {
    localStorage.removeItem(KEY);
  }
}

// Clock

export function formatClock(seconds) {
  const s = Math.max(0, seconds);
  if (s < 20) return `0:${s.toFixed(1).padStart(4, "0")}`;
  const whole = Math.ceil(s);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(whole % 60).padStart(2, "0")}`;
}

function tick() {
  const now = performance.now();
  const turn = turnOf(node.value.fen);
  const left = clocks.value[turn] - (now - lastTick) / 1000;
  lastTick = now;
  clocks.value = { ...clocks.value, [turn]: Math.max(0, left) };
  if (left <= 0) finish({ result: turn === "w" ? "0-1" : "1-0", reason: "time" });
}
function startClock() {
  // As in most online play, the clocks start once both sides have moved.
  if (!clocks.value || ticker || node.value.ply < 2 || outcome.value) return;
  lastTick = performance.now();
  ticker = setInterval(tick, 100);
}
function stopClock() {
  clearInterval(ticker);
  ticker = null;
}

// Moves

function make(uci) {
  if (ticker) tick();
  if (outcome.value) return false;
  const child = addMove(node.value, uciToMove(uci));
  if (!child) return false;
  if (clocks.value) {
    if (ticker) clocks.value = { ...clocks.value, [child.color]: clocks.value[child.color] + match.value.time.inc };
    child.clock = formatClock(clocks.value[child.color]).replace(/\.\d$/, "");
  }
  halt();
  node.value = child;
  playMove(child);
  after();
  return true;
}

function after() {
  const end = gameEnd(node.value.fen, line().map((n) => n.fen));
  if (end) return finish(end);
  save();
  startClock();
  if (turnOf(node.value.fen) !== match.value.you) reply();
}

export function playYours(uci) {
  if (outcome.value || turnOf(node.value.fen) !== match.value.you) return false;
  return make(uci);
}

/** Choose among good moves, more loosely at lower levels. */
export function pickHumanMove(lines, color, spread, random = Math.random()) {
  const best = winPercentFor(lines[0].score, color);
  const weights = lines.map((l) => Math.exp(-(best - winPercentFor(l.score, color)) / spread));
  let left = random * weights.reduce((a, b) => a + b, 0);
  const i = weights.findIndex((w) => (left -= w) <= 0);
  return lines[Math.max(0, i)].pv[0];
}

async function reply() {
  const at = node.value;
  const level = LEVELS[match.value.level];
  const color = other(match.value.you);
  thinking.value = true;
  const pause = new Promise((r) => setTimeout(r, 350));
  // Never think so long that the engine loses on time.
  const movetime = level.movetime && Math.min(level.movetime, clocks.value ? Math.max(30, clocks.value[color] * 30) : Infinity);
  const job = run(
    level.spread
      ? { fen: at.fen, depth: level.depth, multipv: 12 }
      : { fen: at.fen, movetime, options: level.elo ? { UCI_LimitStrength: true, UCI_Elo: level.elo } : {} },
  );
  try {
    const [found] = await Promise.all([job.result, pause]);
    if (!found || node.value !== at || outcome.value || search !== job) return;
    const uci = level.spread ? pickHumanMove(found.lines, color, level.spread) : found.best;
    make(uci);
  } catch (e) {
    engine?.terminate();
    engine = null;
    thinking.value = false;
    notify(`${e.message} Your game is paused.`, { label: "Try again", run: reply });
  }
}

export async function askHint() {
  const at = node.value;
  if (hint.value || thinking.value) return;
  const job = run({ fen: at.fen, depth: 14 });
  const found = await job.result.catch(() => null);
  if (found?.best && node.value === at && search === job) hint.value = found.best;
}

/** Go back to your previous turn. */
export function takeBack() {
  const { you } = match.value;
  let n = node.value;
  do n = n.parent;
  while (n && turnOf(n.fen) !== you);
  if (!n || outcome.value) return;
  halt();
  stopClock();
  n.children = [];
  node.value = n;
  after();
}
export const canTakeBack = () => !outcome.value && line().slice(0, -1).some((n) => turnOf(n.fen) === match.value.you);

export const resign = () => finish({ result: match.value.you === "w" ? "0-1" : "1-0", reason: "resignation" });

function finish(end) {
  halt();
  stopClock();
  outcome.value = end;
  count(end);
  if (end.reason !== "resignation" || node.value.ply >= 6) markActive("game");
  save();
  play(end.result === "1/2-1/2" ? "end" : (end.result === "1-0") === (match.value.you === "w") ? "win" : "lose");
}

/** Save the finished game to the library and return it. */
export function keep() {
  const { root, you, level } = match.value;
  const nodes = line().slice(1);
  const rival = `${RIVALS[level].name} (Stockfish)`;
  return addGame(
    {
      white: you === "w" ? "You" : rival,
      black: you === "b" ? "You" : rival,
      whiteElo: "",
      blackElo: "",
      result: outcome.value.result,
      termination: outcome.value.reason,
      date: new Date().toLocaleDateString("sv").replaceAll("-", "."),
      playedAt: Date.now(),
      event: "Game against the engine",
      site: "",
      startFen: root.fen,
      moves: nodes.map((n) => n.uci),
      clocks: nodes.map((n) => n.clock ?? null),
    },
    you,
  );
}
