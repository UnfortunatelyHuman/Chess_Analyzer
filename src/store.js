// Everything that outlives a page view: settings, saved games, practice history.
import { effect, signal } from "@preact/signals";
import { parsePgn } from "./lib/pgn.js";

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

// Settings
const oldTheme = localStorage.getItem("chessAnalyzerTheme");
const oldSettings = read("chessAnalyzerSettings", {});
export const DEFAULTS = {
  theme: oldTheme === "ivory" ? "light" : oldTheme ? "dark" : "system",
  board: "slate",
  depth: 16,
  lines: Math.min(5, Math.max(1, oldSettings.engineLines ?? 3)),
  evalBar: oldSettings.showEvalBar ?? true,
  arrows: oldSettings.showArrows ?? true,
  coordinates: true,
  sound: true,
  blindfold: false,
  usernames: { "chess.com": "", lichess: "" },
};
export const settings = signal({ ...DEFAULTS, ...read("ca.settings", {}) });
export const setSetting = (key, value) => (settings.value = { ...settings.value, [key]: value });

const prefersDark = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => {
  const { theme, board } = settings.value;
  const dark = theme === "dark" || (theme === "system" && prefersDark.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.board = board;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#1c242b" : "#e8ecee");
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
  return read("chessAnalyzerLibrary", []).flatMap((old) => {
    try {
      return [{ ...parsePgn(old.pgn), id: newId(), addedAt: old.id || Date.now(), you: null, analysis: null }];
    } catch {
      return [];
    }
  });
}

export const games = signal(read("ca.games", null) ?? migrate());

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
  a.white === b.white && a.black === b.black && a.date === b.date && a.site === b.site &&
  a.startFen === b.startFen && a.moves.join() === b.moves.join();

const guessSide = (game) => {
  const mine = Object.values(settings.value.usernames).filter(Boolean).map((n) => n.toLowerCase());
  if (mine.includes(game.white.toLowerCase())) return "w";
  if (mine.includes(game.black.toLowerCase())) return "b";
  return null;
};

/** Save a parsed game, or return the copy already in the library. */
export function addGame(game, you = guessSide(game)) {
  const existing = games.value.find((g) => sameGame(g, game));
  if (existing) return existing;
  const saved = { ...game, id: newId(), addedAt: Date.now(), you, analysis: null };
  games.value = [saved, ...games.value];
  return saved;
}

export const getGame = (id) => games.value.find((g) => g.id === id);

export function updateGame(id, changes) {
  games.value = games.value.map((g) => (g.id === id ? { ...g, ...changes } : g));
}

export function deleteGame(id) {
  const index = games.value.findIndex((g) => g.id === id);
  const [game] = games.value.slice(index, index + 1);
  games.value = games.value.filter((g) => g.id !== id);
  notify("Game deleted.", {
    label: "Undo",
    run: () => (games.value = [...games.value.slice(0, index), game, ...games.value.slice(index)]),
  });
}

// Practice: puzzle key -> { streak, due }
const DAY = 86400000;
const GAPS = [1, 3, 7, 21, 60];
export const practice = signal(read("ca.practice", {}));
effect(() => {
  try {
    localStorage.setItem("ca.practice", JSON.stringify(practice.value));
  } catch {}
});
export function recordPractice(key, solved) {
  const streak = solved ? (practice.value[key]?.streak ?? 0) + 1 : 0;
  const due = solved ? Date.now() + GAPS[Math.min(streak, GAPS.length) - 1] * DAY : Date.now();
  practice.value = { ...practice.value, [key]: { streak, due } };
}

// Backup
export const exportBackup = () =>
  JSON.stringify({ app: "chess-analyzer", version: 1, games: games.value, practice: practice.value, settings: settings.value });

export function importBackup(text) {
  const data = JSON.parse(text);
  if (data.app !== "chess-analyzer" || !Array.isArray(data.games)) throw new Error("not a backup");
  const valid = data.games.filter((g) => g && typeof g.id === "string" && Array.isArray(g.moves) && typeof g.startFen === "string");
  const have = new Set(games.value.map((g) => g.id));
  const fresh = valid.filter((g) => !have.has(g.id));
  games.value = [...fresh, ...games.value].sort((a, b) => b.addedAt - a.addedAt);
  practice.value = { ...data.practice, ...practice.value };
  return fresh.length;
}
