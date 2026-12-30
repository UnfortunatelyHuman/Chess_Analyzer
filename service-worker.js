// Keeps the app usable offline. The network wins whenever it is available, so a
// new release shows up on the next load; the cache is only a fallback. Large
// files under vendor/ and data/ are served from cache and refreshed behind it.
const CACHE = "chess-analyzer-5";

const FILES = `
./ favicon.svg manifest.json styles/app.css styles/pieces.css assets/logo.svg data/openings.json data/puzzles.json
src/app.js src/components/board.js src/components/celebrate.js src/components/character.js src/components/icons.js
src/components/mini-board.js src/components/moves.js src/components/parts.js src/components/sheet.js src/components/solver.js
src/components/workspace.js src/import.js src/lib/analysis.js src/lib/cast.js src/lib/coach.js
src/lib/engine.js src/lib/insights.js src/lib/lessons.js src/lib/openings.js src/lib/pgn.js
src/lib/puzzles.js src/lib/score.js src/lib/shapes.js src/lib/sound.js src/lib/sources.js
src/lib/tree.js src/main.js src/match.js src/queue.js src/session.js
src/lib/validate.js src/store.js src/views/editor.js src/views/games.js src/views/home.js src/views/insights.js
src/views/play.js src/views/review.js src/views/settings.js src/views/train.js
vendor/preact.js vendor/preact-hooks.js vendor/htm.js vendor/htm-preact.js vendor/signals.js vendor/signals-core.js
vendor/chess.js vendor/chessground.js vendor/chessground.base.css vendor/chessground.cburnett.css
vendor/stockfish.js vendor/stockfish.wasm
vendor/fonts/hanken-grotesk.woff2 vendor/fonts/hanken-grotesk-ext.woff2 vendor/fonts/gabarito.woff2
`.trim().split(/\s+/);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "no-cache" })))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((k) => k.startsWith("chess-analyzer-") && k !== CACHE);
      await Promise.all(old.map((k) => caches.delete(k)));
      await self.clients.claim();
      // The first version served itself from cache forever; reload pages still showing it.
      if (old.some((k) => k.startsWith("chess-analyzer-v"))) {
        for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url).catch(() => {});
      }
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;

  // Stored without the query, which can hold a game someone shared.
  const key = url.origin + url.pathname;
  const refresh = async () => {
    const res = await fetch(request);
    if (res.ok) (await caches.open(CACHE)).put(key, res.clone());
    return res;
  };
  const cached = () => caches.match(key);

  if (/\/(vendor|data)\//.test(url.pathname)) {
    const update = refresh();
    event.waitUntil(update.catch(() => {}));
    event.respondWith(cached().then((hit) => hit ?? update));
  } else {
    event.respondWith(refresh().catch(async () => (await cached()) ?? Response.error()));
  }
});
