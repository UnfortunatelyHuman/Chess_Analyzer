# Chess Analyzer

Review your chess games in the browser: see where a game turned, why, and what was better, then practice the moves you missed. Everything runs on your own device. There is no server and no account.

- **Games**: fetch recent games by Chess.com or Lichess username, paste a PGN or FEN, or open a `.pgn` file.
- **Review**: Stockfish scores every position, each move gets a grade and a plain-language note, and you can try your own lines on the board.
- **Play**: seven strengths, clocks, premoves, hints and take-backs, from the start or from set openings and endgames.
- **Train**: your own mistakes come back as spaced-repetition puzzles, alongside a set of basic patterns.

## Run it

```sh
npm start      # serves the folder at http://localhost:8080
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
| `src/store.js` | Settings, saved games and practice history (`localStorage`) |
| `src/views/`, `src/components/` | Screens and their parts (Preact, without JSX) |
| `vendor/`, `data/` | Generated copies of dependencies and opening names |

When you add a source file, list it in `service-worker.js` so it works offline.

## License

GPL-3.0. See [LICENSE](LICENSE).

## Credits

[Stockfish.js](https://github.com/nmrugg/stockfish.js) and [Chessground](https://github.com/lichess-org/chessground) are also licensed under the GPL-3.0. Also [chess.js](https://github.com/jhlywa/chess.js), [Preact](https://preactjs.com) and [htm](https://github.com/developit/htm). Opening names come from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings). Licenses are in `vendor/licenses/`.
