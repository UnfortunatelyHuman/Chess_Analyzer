import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { request } from "node:http";
import { fileURLToPath } from "node:url";
import { cleanGame, cleanGames, cleanPractice, cleanPuzzles, cleanRecord, cleanSettings, isPlayable } from "../src/lib/validate.js";
import { parseInput, parsePgn } from "../src/lib/pgn.js";
import { recentGames } from "../src/lib/sources.js";
import { files, vendored } from "../tools/vendor.js";
import { serve } from "../tools/serve.js";

const root = new URL("../", import.meta.url);
const page = await readFile(new URL("index.html", root), "utf8");

test("the page's security policy allows exactly its own inline scripts", () => {
  const policy = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const inline = [...page.matchAll(/<script(?: type="importmap")?>([\s\S]*?)<\/script>/g)].map(
    ([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`,
  );
  assert.deepEqual(policy.match(/script-src [^;]+/)[0].match(/'sha256-[^']+'/g), inline);
  assert.doesNotMatch(policy, /unsafe-(inline|eval)|\*|http:/);
});

test("shipped libraries are byte for byte the published packages", async () => {
  for (const [from, to] of Object.entries(files)) {
    assert.ok((await vendored(from)).equals(await readFile(new URL(to, root))), `${to} differs from ${from}`);
  }
  const shipped = (await readdir(new URL("vendor/", root), { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
  assert.equal(shipped.length, Object.keys(files).length, "vendor/ holds a file that no package provides");
});

const GAME = { id: "a1", white: "A", black: "B", startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", moves: ["e2e4"], addedAt: 5, you: "w" };
const EVALS = [{ score: { cp: 20 }, best: "e2e4", pv: ["e2e4"] }, { score: { mate: -3 }, best: null, pv: [] }];

test("a good saved game survives cleaning unchanged", () => {
  const analysis = { depth: 16, evals: EVALS, accuracy: { w: 90, b: null }, digest: { v: 1, grades: "-x", kinds: { 1: "lost" }, opening: ["B00", "King's Pawn"], endgame: 2 } };
  const game = { ...GAME, whiteElo: "1500", blackElo: "", result: "1-0", date: "2026.12.01", event: "", site: "https://lichess.org/abcdefgh", termination: "", clocks: ["09:58"], speed: "blitz", playedAt: 9, analysis };
  assert.deepEqual(cleanGame(game), game);
});

test("damaged or hostile games are refused or repaired", () => {
  for (const bad of [null, 5, {}, { ...GAME, startFen: "x" }, { ...GAME, startFen: `${GAME.startFen}\nsetoption name Hash value 99999` },
    { ...GAME, moves: "e2e4" }, { ...GAME, moves: [5] }, { ...GAME, moves: ["e2e4\nquit"] }, { ...GAME, moves: Array(5000).fill("e2e4") }]) {
    assert.equal(cleanGame(bad), null);
  }
  assert.equal(cleanGame({ ...GAME, white: { type: "script" } }).white, "White");
  assert.equal(cleanGame({ ...GAME, white: "x".repeat(1e6) }).white.length, 200);
  assert.equal(cleanGame({ ...GAME, extra: 1 }).extra, undefined);
  assert.equal(cleanGame({ ...GAME, analysis: { evals: [1, 2] } }).analysis, null);
  assert.equal(cleanGame({ ...GAME, analysis: { evals: EVALS, digest: { v: 1, grades: "-x", kinds: { 1: "constructor" }, endgame: 2 } } }).analysis.digest, undefined);
  assert.equal(cleanGames([GAME, GAME, { ...GAME, id: "../x" }]).length, 1);
  assert.equal(isPlayable(GAME), true);
  assert.equal(isPlayable({ ...GAME, moves: ["e2e5"] }), false);
});

test("damaged progress and settings fall back to defaults", () => {
  const start = { rating: 1000, played: 0, solved: 0, seen: {}, history: [], rush: 0 };
  for (const bad of [null, 5, "x", [], { seen: null, history: 3, rating: "9" }]) assert.deepEqual(cleanPuzzles(bad, start), start);
  assert.deepEqual(cleanPractice({ a: { streak: 1, due: 2 }, b: null, c: { streak: "1" } }), { a: { streak: 1, due: 2 } });
  assert.deepEqual(cleanRecord({ 1: [1, 2, 3], 2: 5 }), { 1: [1, 2, 3] });
  const defaults = { theme: "system", depth: 16, sound: true, usernames: { lichess: "" } };
  assert.deepEqual(cleanSettings({ theme: "<b>", depth: 1e9, sound: "no", usernames: null, x: 1 }, defaults), defaults);
  assert.deepEqual(cleanSettings({ theme: "dark", depth: 20, sound: false, usernames: { lichess: "me" } }, defaults), { theme: "dark", depth: 20, sound: false, usernames: { lichess: "me" } });
});

test("a crafted header can't freeze the parser", () => {
  const began = performance.now();
  parsePgn(`[White "${"?".repeat(200_000)}x"]\n\n1. e4 e5 *`);
  assert.throws(() => parseInput(`[a ${" ".repeat(200_000)}\n1. e4 e5`));
  assert.ok(performance.now() - began < 1000);
});

test("only Chess.com's own addresses are followed from its replies", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.push(url);
    return Response.json(asked.length === 1 ? { archives: ["https://evil.example/x", "https://api.chess.com/pub/player/me/games/2026/12"] } : { games: [{ rules: "chess", pgn: "1. e4 e5 *" }] });
  });
  await recentGames("chess.com", "me");
  assert.deepEqual(asked.slice(1), ["https://api.chess.com/pub/player/me/games/2026/12"]);
});

test("the development server only shows this folder, and only to this computer", async (t) => {
  const server = await serve(fileURLToPath(root), 0);
  t.after(() => server.close());
  const { address, port } = server.address();
  assert.equal(address, "127.0.0.1");
  // Raw paths and hosts, which fetch would tidy up first.
  const status = (path, host = "localhost") =>
    new Promise((resolve, reject) => request({ host: "127.0.0.1", port, path, headers: { host } }, (res) => (res.resume(), resolve(res.statusCode))).on("error", reject).end());
  assert.equal(await status("/"), 200);
  assert.equal(await status("/vendor/stockfish.wasm"), 200);
  for (const path of ["/.git/config", "/%2egit/config", "/../../etc/passwd", "/..%2f..%2fetc/passwd", "/src/..%5c..%5cx", "/%00", "/%"]) assert.equal(await status(path), 404, path);
  assert.equal(await status("/", "evil.example"), 403);
});
