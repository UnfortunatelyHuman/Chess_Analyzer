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

export async function recentGames(site, username, max = 30) {
  const name = username.trim();
  if (!name) throw new Error("Enter a username first.");
  const list = await (site === "lichess" ? fromLichess : fromChessCom)(name, max);
  if (!list.length) throw new Error(`${name} has no recent standard games on ${SITES[site]}.`);
  return list.map((g) => ({ ...g, you: g.white.toLowerCase() === name.toLowerCase() ? "w" : "b" }));
}
