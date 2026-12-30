// Recent games from public Chess.com and Lichess profiles.
import { parsePgn } from "./pgn.js";

export const SITES = { "chess.com": "Chess.com", lichess: "Lichess" };

async function get(url, options, site, username) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new Error(`Couldn't reach ${SITES[site]}. Check your connection and try again.`);
  }
  if (res.status === 404) throw new Error(`No ${SITES[site]} player is called “${username}”. Check the spelling.`);
  if (res.status === 429) throw new Error(`${SITES[site]} is limiting requests. Wait a minute, then try again.`);
  if (!res.ok) throw new Error(`${SITES[site]} returned an error (${res.status}). Try again shortly.`);
  return res;
}

const read = (pgn, extra) => {
  try {
    return [{ ...parsePgn(pgn), ...extra }];
  } catch {
    return []; // aborted games with no moves, and variants
  }
};

async function fromChessCom(username, max) {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games/archives`;
  const { archives = [] } = await (await get(base, {}, "chess.com", username)).json();
  const found = [];
  for (const url of archives.slice(-6).reverse()) {
    if (!String(url).startsWith("https://api.chess.com/pub/player/")) continue;
    const { games = [] } = await (await get(url, {}, "chess.com", username)).json();
    for (const g of games.reverse()) {
      if (g.rules !== "chess" || !g.pgn) continue;
      found.push(...read(g.pgn, { speed: g.time_class, playedAt: g.end_time * 1000 }));
      if (found.length >= max) return found;
    }
  }
  return found;
}

async function fromLichess(username, max) {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${max}&pgnInJson=true&clocks=true&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence`;
  const res = await get(url, { headers: { Accept: "application/x-ndjson" } }, "lichess", username);
  const lines = (await res.text()).split("\n").filter(Boolean);
  return lines.flatMap((line) => {
    const g = JSON.parse(line);
    return g.pgn ? read(g.pgn, { speed: g.speed, playedAt: g.createdAt }) : [];
  });
}

/** The game id and site behind a shared link, or null. */
export function parseLink(text) {
  const lichess = text.match(/lichess\.org\/(?:embed\/)?(?:game\/)?(?:export\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?=$|[\s/?#)])/);
  if (lichess && !/lichess\.org\/(training|analysis|practice|learn|account)/.test(text)) return { site: "lichess", id: lichess[1] };
  const chesscom = text.match(/chess\.com\/(?:\w{2}\/)?(?:analysis\/)?(?:game\/)?(live|daily)\/(?:game\/)?([\w-]+)/) ?? text.match(/chess\.com\/(live|daily)\/game\/([\w-]+)/);
  return chesscom ? { site: "chess.com", id: chesscom[2] } : null;
}

/** Fetch one game from a link. Chess.com has no lookup by link, so that needs the player's name. */
export async function gameFromLink({ site, id }, username) {
  if (site === "lichess") {
    const res = await get(`https://lichess.org/game/export/${id}?clocks=true&evals=false`, { headers: { Accept: "application/x-chess-pgn" } }, site, id).catch((e) => {
      throw /No Lichess player/.test(e.message) ? new Error("Lichess has no game at that link.") : e;
    });
    return parsePgn(await res.text());
  }
  if (!username) throw new Error("Chess.com games can't be opened from a link alone. Enter your username on the Chess.com tab, then share the link again.");
  const found = (await recentGames(site, username, 200)).find((g) => g.site.endsWith(`/${id}`));
  if (!found) throw new Error(`That game isn't among ${username}'s recent Chess.com games. Download its PGN on Chess.com and paste it here.`);
  return found;
}

export async function recentGames(site, username, max = 30) {
  const name = username.trim();
  if (!name) throw new Error("Enter a username first.");
  const list = await (site === "lichess" ? fromLichess : fromChessCom)(name, max);
  if (!list.length) throw new Error(`${name} has no recent standard games on ${SITES[site]}.`);
  return list.slice(0, max).map((g) => ({ ...g, you: g.white.toLowerCase() === name.toLowerCase() ? "w" : "b" }));
}
