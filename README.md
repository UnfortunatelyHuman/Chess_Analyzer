# Chess Analyzer

Review your chess games in the browser: see where a game turned, why, and what was better, then practice the moves you missed. Everything runs on your own device. There is no server and no account.

- **Games**: link a Chess.com or Lichess username and fetch new games with one tap, open a Lichess link, or paste a PGN or FEN. Reviews run in the background.
- **Review**: Stockfish scores every position, each move gets a grade and a plain-language note, and you can try your own lines or play on against the engine from any point.
- **Train**: 3,487 rated puzzles by theme with your own puzzle rating, a three-minute rush, and your own mistakes brought back on a schedule.
- **Play**: seven opponents with their own characters, clocks, premoves, hints and take-backs, from the start, a set opening or endgame, or a position you set up.
- **Insights**: where you lose points across all your games, by phase, cause, color, opening and clock.

It installs to a phone's home screen, works offline, and accepts games shared from other apps.

## Run it

```sh
npm start      # serves the folder at http://localhost:8080, to this computer only
```

It is plain HTML, CSS and JavaScript modules with no build step, so GitHub Pages can serve the repository as it is.

## Work on it

```sh
npm install    # test and vendoring dependencies
npm test       # includes tests against the real engine
npm run vendor # refresh vendor/ and data/ after changing a dependency version
```

| Path | What's there |
| --- | --- |
| `src/lib/` | Logic with no UI: game tree, PGN, engine protocol, grading, coach |
| `src/session.js` | The game open on the analysis board |
| `src/match.js` | A game against the engine |
| `src/lib/shapes.js`, `src/lib/cast.js` | The drawn pieces, and the characters made from them. Run `node tools/pieces.js` after changing a shape |
| `src/queue.js` | Reviews games one after another in the background |
| `src/lib/validate.js` | Checks on everything that comes from outside |
| `src/import.js` | Every way a game gets in |
| `src/store.js` | Settings, saved games and practice history (`localStorage`) |
| `src/views/`, `src/components/` | Screens and their parts (Preact, without JSX) |
| `vendor/`, `data/` | Generated copies of dependencies and opening names, and the puzzle set (`tools/puzzles.py`) |

When you add a source file, list it in `service-worker.js` so it works offline.

## Security

- `index.html` carries a Content Security Policy: only this site's own scripts run, and the page can only contact Chess.com and Lichess. The tests fail if an inline script changes without its hash.
- Everything from a file, a link, another site or browser storage goes through `src/lib/validate.js` before the app uses it.
- The tests compare every file in `vendor/` with the published package it came from, and packages can't run scripts when they install (`.npmrc`).

## License

GPL-3.0. See [LICENSE](LICENSE).

## Credits

[Stockfish.js](https://github.com/nmrugg/stockfish.js) and [Chessground](https://github.com/lichess-org/chessground) are also licensed under the GPL-3.0. Also [chess.js](https://github.com/jhlywa/chess.js), [Preact](https://preactjs.com) and [htm](https://github.com/developit/htm). Opening names come from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings). Puzzles are a sample of the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0). Licenses are in `vendor/licenses/`.
