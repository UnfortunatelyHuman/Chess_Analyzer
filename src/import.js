// Every way a game gets in: a username, a link, pasted moves, a file, or
// something shared to the app from another one.
import { signal } from "@preact/signals";
import { parseInput } from "./lib/pgn.js";
import { gameFromLink, parseLink, recentGames, SITES } from "./lib/sources.js";
import { addGame, addGames, notify, settings, setSetting } from "./store.js";
import { openPosition } from "./session.js";

export const open = (game) => (location.hash = `#/review/${game.id}`);

/** Open whatever this text holds. Throws an Error worth showing if it holds nothing useful. */
export async function importText(text) {
  const link = parseLink(text);
  if (link && !/\[Event\s/.test(text)) return open(addGame(await gameFromLink(link, settings.value.usernames[link.site])));
  const parsed = parseInput(text);
  if (parsed.fen) {
    openPosition(parsed.fen);
    location.hash = "#/board";
    return;
  }
  if (parsed.games.length === 1) return open(addGame(parsed.games[0]));
  addGames([...parsed.games].reverse());
  const skipped = parsed.errors.length;
  notify(`${parsed.games.length} games added.${skipped ? ` ${skipped} couldn't be read.` : ""}`);
}

export const syncing = signal(false);
export const accounts = () => Object.entries(settings.value.usernames).filter(([, name]) => name);

export async function connect(site, name) {
  const list = await recentGames(site, name);
  setSetting("usernames", { ...settings.value.usernames, [site]: name.trim() });
  return addGames(list.reverse());
}

export const disconnect = (site) => setSetting("usernames", { ...settings.value.usernames, [site]: "" });

/** Fetch the latest games of every connected account. */
export async function sync() {
  if (syncing.value) return;
  syncing.value = true;
  let added = 0;
  const failed = [];
  await Promise.all(
    accounts().map(([site, name]) =>
      connect(site, name).then((n) => (added += n), (e) => failed.push(`${SITES[site]}: ${e.message}`)),
    ),
  );
  syncing.value = false;
  notify(failed.length ? failed.join(" ") : added ? `${added} new ${added === 1 ? "game" : "games"}.` : "No new games since last time.");
}
