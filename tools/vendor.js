// Copies the browser builds of our dependencies into vendor/, so the site can be
// served as plain files with no build step. Run `npm install && npm run vendor`
// after changing a version in package.json, and commit the result.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const nm = (p) => new URL(`../node_modules/${p}`, import.meta.url);
const out = (p) => new URL(`../${p}`, import.meta.url);

export const files = {
  "preact/dist/preact.mjs": "vendor/preact.js",
  "preact/hooks/dist/hooks.mjs": "vendor/preact-hooks.js",
  "htm/dist/htm.module.js": "vendor/htm.js",
  "htm/preact/index.module.js": "vendor/htm-preact.js",
  "@preact/signals/dist/signals.module.js": "vendor/signals.js",
  "@preact/signals-core/dist/signals-core.module.js": "vendor/signals-core.js",
  "chess.js/dist/esm/chess.js": "vendor/chess.js",
  "@lichess-org/chessground/dist/chessground.min.js": "vendor/chessground.js",
  "@lichess-org/chessground/assets/chessground.base.css": "vendor/chessground.base.css",
  "@lichess-org/chessground/assets/chessground.cburnett.css": "vendor/chessground.cburnett.css",
  "stockfish/bin/stockfish-19-lite-single.js": "vendor/stockfish.js",
  "stockfish/bin/stockfish-19-lite-single.wasm": "vendor/stockfish.wasm",
  "@fontsource-variable/gabarito/files/gabarito-latin-wght-normal.woff2": "vendor/fonts/gabarito.woff2",
  "@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2": "vendor/fonts/hanken-grotesk.woff2",
  "@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-ext-wght-normal.woff2": "vendor/fonts/hanken-grotesk-ext.woff2",
  "@lichess-org/chessground/LICENSE": "vendor/licenses/chessground.txt",
  "stockfish/Copying.txt": "vendor/licenses/stockfish.txt",
  "chess.js/LICENSE": "vendor/licenses/chess.js.txt",
  "preact/LICENSE": "vendor/licenses/preact.txt",
  "htm/LICENSE": "vendor/licenses/htm.txt",
  "@fontsource-variable/gabarito/LICENSE": "vendor/licenses/gabarito.txt",
  "@fontsource-variable/hanken-grotesk/LICENSE": "vendor/licenses/hanken-grotesk.txt",
};

/** What a vendored file should hold. The tests compare this with what is committed. */
export async function vendored(from) {
  const data = await readFile(nm(from));
  if (!/\.m?js$/.test(from)) return data;
  return Buffer.from(data.toString("utf8").replace(/\n\/\/# sourceMappingURL=.*\s*$/, "\n"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(out("vendor/licenses"), { recursive: true });
  await mkdir(out("vendor/fonts"), { recursive: true });
  for (const [from, to] of Object.entries(files)) await writeFile(out(to), await vendored(from));

  // Opening names: "<pieces> <side to move>" -> [ECO code, name]
  const openings = JSON.parse(await readFile(nm("chess-opening-info/data/openings.json"), "utf8"));
  const book = {};
  for (const o of openings.sort((a, b) => a.moves.length - b.moves.length)) {
    const key = o.fen.split(" ").slice(0, 2).join(" ");
    book[key] ??= [o.eco, o.name];
  }
  await writeFile(out("data/openings.json"), JSON.stringify(book));
  console.log(`Vendored ${Object.keys(files).length} files and ${Object.keys(book).length} openings.`);
}
