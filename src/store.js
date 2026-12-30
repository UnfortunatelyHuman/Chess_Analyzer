// Everything that outlives a page view: settings, saved games, practice history.
import { batch, effect, signal } from "@preact/signals";
import { parsePgn } from "./lib/pgn.js";
import { nextRating } from "./lib/puzzles.js";
import {
  cleanDays, cleanGame, cleanGames, cleanLinks, cleanPractice, cleanPuzzles, cleanSettings, cleanToday, isObject, isPlayable,
} from "./lib/validate.js";

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

export const openingsReady = signal(false);

// Toasts
export const toast = signal(null);
let toastTimer;
export function notify(message, action = null) {
  clearTimeout(toastTimer);
  toast.value = { message, action };
  toastTimer = setTimeout(() => (toast.value = null), action ? 7000 : 3500);
}

/** A signal that follows a media query. */
function media(query) {
  const list = matchMedia(query);
  const matches = signal(list.matches);
  list.addEventListener("change", (e) => (matches.value = e.matches));
  return matches;
}
export const phone = media("(max-width: 860px)");
/** A phone on its side has no height to spare above the board. */
export const sideways = media("(max-height: 500px) and (orientation: landscape)");

/** Set when the browser offers to install the app. */
export const installPrompt = signal(null);
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt.value = e;
});
addEventListener("appinstalled", () => (installPrompt.value = null));
export async function install() {
  await installPrompt.value.prompt();
  installPrompt.value = null;
}

// Settings
const oldTheme = localStorage.getItem("chessAnalyzerTheme");
const oldSettings = Object(read("chessAnalyzerSettings", {}));
export const DEFAULTS = {
  theme: oldTheme === "ivory" ? "light" : oldTheme ? "dark" : "system",
  board: "wood",
  pieces: "club",
  depth: 16,
  lines: Math.min(5, Math.max(1, Math.round(oldSettings.engineLines) || 3)),
  evalBar: oldSettings.showEvalBar !== false,
  arrows: oldSettings.showArrows !== false,
  coordinates: true,
  sound: true,
  haptics: true,
  blindfold: false,
  usernames: { "chess.com": "", lichess: "" },
};
const savedSettings = Object(read("ca.settings", {}));
// The blue board was the default before the wooden one, so nobody chose it: move those over once.
if (!savedSettings.pieces && savedSettings.board === "slate") delete savedSettings.board;
export const settings = signal(cleanSettings(savedSettings, DEFAULTS));
export const setSetting = (key, value) => (settings.value = { ...settings.value, [key]: value });

const prefersDark = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => {
  const { theme, board, pieces } = settings.value;
  const dark = theme === "dark" || (theme === "system" && prefersDark.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.board = board;
  document.documentElement.dataset.pieces = pieces;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e382c" : "#dfecdf");
};
prefersDark.addEventListener("change", applyTheme);
effect(() => {
  localStorage.setItem("ca.settings", JSON.stringify(settings.value));
  applyTheme();
});

// Games
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Bring over games saved by the previous version. Its own copy is left alone. */
function migrate() {
  const old = read("chessAnalyzerLibrary", []);
  return (Array.isArray(old) ? old : []).flatMap((old) => {
    try {
      return [cleanGame({ ...parsePgn(old.pgn), id: newId(), addedAt: Number(old.id) || Date.now() })].filter(Boolean);
    } catch {
      return [];
    }
  });
}

export const games = signal(localStorage.getItem("ca.games") ? cleanGames(read("ca.games", [])) : migrate());

function saveGames() {
  try {
    localStorage.setItem("ca.games", JSON.stringify(games.value));
    return true;
  } catch {
    return false;
  }
}
effect(() => {
  games.value;
  if (saveGames()) return;
  // Out of room: analysis can be recomputed, so drop the oldest reports first.
  const slim = games.value.map((g) => ({ ...g }));
  for (const g of [...slim].sort((a, b) => a.addedAt - b.addedAt)) {
    if (!g.analysis) continue;
    g.analysis = null;
    try {
      localStorage.setItem("ca.games", JSON.stringify(slim));
      notify("Browser storage is full, so older reports were cleared. They'll be redone when you open those games.");
      return;
    } catch {}
  }
  notify("Browser storage is full. Delete some games to save new ones.");
});

const sameGame = (a, b) =>
  a.white === b.white && a.black === b.black && a.date === b.date &&
  a.startFen === b.startFen && a.moves.join() === b.moves.join();

const guessSide = (game) => {
  const mine = Object.values(settings.value.usernames).filter(Boolean).map((n) => n.toLowerCase());
  if (mine.includes(game.white.toLowerCase())) return "w";
  if (mine.includes(game.black.toLowerCase())) return "b";
  return null;
};

/** Save a parsed game, or return the copy already in the library. */
export function addGame(raw, you = guessSide(raw)) {
  const game = cleanGame(raw);
  if (!game) throw new Error("That game can't be opened.");
  const existing = games.value.find((g) => sameGame(g, game));
  if (existing) return existing;
  const saved = { ...game, id: newId(), addedAt: Date.now(), you, analysis: null };
  games.value = [saved, ...games.value];
  return saved;
}

/** Save several games at once, oldest first, and return how many were new. */
export function addGames(list) {
  const before = games.value.length;
  batch(() => list.filter((g) => !removed.has(g.site)).forEach((g) => addGame(g, g.you ?? guessSide(g))));
  return games.value.length - before;
}

/** Newest first, by when a game was played if we know, else when it was added. */
export const byNewest = (list) => [...list].sort((a, b) => (b.playedAt ?? b.addedAt) - (a.playedAt ?? a.addedAt));

export const getGame = (id) => games.value.find((g) => g.id === id);

export function updateGame(id, changes) {
  games.value = games.value.map((g) => (g.id === id ? { ...g, ...changes } : g));
}

// Links of deleted games, so that fetching new games doesn't bring them back.
const removed = new Set(cleanLinks(read("ca.removed", [])));
function setRemoved(site, gone) {
  if (!/^https?:/.test(site ?? "")) return;
  removed[gone ? "add" : "delete"](site);
  try {
    localStorage.setItem("ca.removed", JSON.stringify([...removed].slice(-500)));
  } catch {}
}

export function deleteGame(id) {
  const index = games.value.findIndex((g) => g.id === id);
  const [game] = games.value.slice(index, index + 1);
  games.value = games.value.filter((g) => g.id !== id);
  setRemoved(game.site, true);
  notify("Game deleted.", {
    label: "Undo",
    run: () => {
      setRemoved(game.site, false);
      games.value = [...games.value.slice(0, index), game, ...games.value.slice(index)];
    },
  });
}

// Practice: puzzle key -> { streak, due }
const DAY = 86400000;
const GAPS = [1, 3, 7, 21, 60];
export const practice = signal(cleanPractice(read("ca.practice", {})));
effect(() => {
  try {
    localStorage.setItem("ca.practice", JSON.stringify(practice.value));
  } catch {}
});
export function recordPractice(key, solved) {
  const streak = solved ? (practice.value[key]?.streak ?? 0) + 1 : 0;
  const due = solved ? Date.now() + GAPS[Math.min(streak, GAPS.length) - 1] * DAY : Date.now();
  practice.value = { ...practice.value, [key]: { streak, due } };
  markActive("puzzle");
}

// Puzzles: rating, what has been seen, best rush scores
const NEW_PLAYER = { rating: 1000, played: 0, solved: 0, seen: {}, history: [], rush: 0 };
export const puzzles = signal(cleanPuzzles(read("ca.puzzles", {}), NEW_PLAYER));
effect(() => {
  try {
    localStorage.setItem("ca.puzzles", JSON.stringify(puzzles.value));
  } catch {}
});
/** Outcome is "solved", "failed" or "helped". Hints and repeats leave the rating alone. */
export function recordPuzzle(puzzle, outcome) {
  const p = puzzles.value;
  const solved = outcome === "solved";
  const rating = outcome === "helped" || puzzle.id in p.seen ? p.rating : nextRating(p.rating, puzzle.rating, solved, p.played);
  puzzles.value = {
    ...p,
    rating,
    played: p.played + 1,
    solved: p.solved + (solved ? 1 : 0),
    seen: { ...p.seen, [puzzle.id]: solved ? 1 : 0 },
    history: [...p.history, { at: Date.now(), value: rating }].slice(-200),
  };
  if (outcome !== "failed") markActive("puzzle");
  return rating - p.rating;
}

/** Returns true when it beats the old best. */
export function recordRush(score) {
  if (score) markActive("puzzle");
  if (score <= puzzles.value.rush) return false;
  puzzles.value = { ...puzzles.value, rush: score };
  return true;
}

// Days on which something was reviewed, solved or played
const dayKey = (t = Date.now()) => new Date(t).toLocaleDateString("sv");
export const activity = signal(cleanDays(read("ca.activity", [])));

/** The three things to do each day, and how many of each. */
export const GOALS = { puzzle: 5, game: 1, review: 1 };
const done = signal(cleanToday(read("ca.today", {})));
export const today = () => (done.value.day === dayKey() ? done.value : { day: dayKey(), puzzle: 0, game: 0, review: 0 });
export const goalsMet = () => Object.entries(GOALS).every(([k, n]) => today()[k] >= n);
/** Set when the last of the day's goals has just been reached. */
export const celebrate = signal(false);

/** Note that something was done today: a "puzzle", "game" or "review". */
export function markActive(kind) {
  const before = goalsMet();
  done.value = { ...today(), [kind]: today()[kind] + 1 };
  try {
    localStorage.setItem("ca.today", JSON.stringify(done.value));
  } catch {}
  if (!before && goalsMet()) celebrate.value = true;
  if (activity.value.at(-1) === dayKey()) return;
  activity.value = [...activity.value, dayKey()].slice(-400);
  try {
    localStorage.setItem("ca.activity", JSON.stringify(activity.value));
  } catch {}
}
/** The last seven days, oldest first: { name, active, now } */
export function week() {
  const days = new Set(activity.value);
  return Array.from({ length: 7 }, (_, i) => {
    const at = new Date();
    at.setHours(12);
    at.setDate(at.getDate() - 6 + i);
    return { name: at.toLocaleDateString(undefined, { weekday: "narrow" }), active: days.has(dayKey(at)), now: i === 6 };
  });
}

/** Days in a row, counting today or, if nothing has happened yet today, up to yesterday. */
export function streak() {
  const days = new Set(activity.value);
  const at = new Date();
  at.setHours(12);
  if (!days.has(dayKey(at))) at.setDate(at.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(at))) {
    n++;
    at.setDate(at.getDate() - 1);
  }
  return n;
}

// Backup
export const exportBackup = () =>
  JSON.stringify({ app: "chess-analyzer", version: 1, games: games.value, practice: practice.value, puzzles: puzzles.value, settings: settings.value });

export function importBackup(text) {
  const data = JSON.parse(text);
  if (!isObject(data) || data.app !== "chess-analyzer" || !Array.isArray(data.games)) throw new Error("not a backup");
  const have = new Set(games.value.map((g) => g.id));
  const valid = cleanGames(data.games).filter(isPlayable);
  if (data.games.length && !valid.length) throw new Error("no readable games");
  const fresh = valid.filter((g) => !have.has(g.id));
  games.value = [...fresh, ...games.value].sort((a, b) => b.addedAt - a.addedAt);
  practice.value = { ...cleanPractice(data.practice), ...practice.value };
  const progress = cleanPuzzles(data.puzzles, NEW_PLAYER);
  if (progress.played > puzzles.value.played) puzzles.value = progress;
  return fresh.length;
}
