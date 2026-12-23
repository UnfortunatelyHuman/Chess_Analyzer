"""Picks the puzzles in data/puzzles.json from the Lichess puzzle database (CC0).

    pip install pyarrow fsspec aiohttp requests
    python tools/puzzles.py

Reads only part of one file: puzzle ids are random, so any part is a fair sample.
"""
import collections, json, pathlib, random

import fsspec
import pyarrow.parquet as pq

URL = "https://huggingface.co/datasets/Lichess/chess-puzzles/resolve/main/data/train-00000-of-00003.parquet"
ROW_GROUPS = 1
PER_BAND = 300
BANDS = [(low, low + 200) for low in range(400, 2800, 200)]
# Order matters: puzzles store themes as positions in this list. Only append to it.
THEMES = [
    "mateIn1", "mateIn2", "mateIn3", "fork", "pin", "skewer", "discoveredAttack", "hangingPiece",
    "deflection", "attraction", "sacrifice", "backRankMate", "trappedPiece", "defensiveMove",
    "quietMove", "promotion", "advancedPawn", "exposedKing", "opening", "middlegame", "endgame",
]
COLUMNS = ["PuzzleId", "FEN", "Moves", "Rating", "RatingDeviation", "Popularity", "NbPlays", "Themes"]

random.seed(1)
bands = collections.defaultdict(list)
with fsspec.open(URL, "rb", block_size=2**22) as f:
    parquet = pq.ParquetFile(f)
    print("row groups", parquet.num_row_groups, "rows in first", parquet.metadata.row_group(0).num_rows)
    for i in range(ROW_GROUPS):
        for row in parquet.read_row_group(i, columns=COLUMNS).to_pylist():
            if row["Popularity"] < 88 or row["NbPlays"] < 400 or row["RatingDeviation"] > 95:
                continue
            band = next((b for b in BANDS if b[0] <= row["Rating"] < b[1]), None)
            if band:
                bands[band].append(row)

chosen = []
for band in BANDS:
    pool = bands[band]
    random.shuffle(pool)
    # Prefer puzzles whose rarest theme is still short of examples, so every theme has choice.
    counts = collections.Counter()
    picked = []
    for row in pool:
        tactical = [t for t in row["Themes"] if t in THEMES[:18]]
        if len(picked) < PER_BAND and tactical and min(counts[t] for t in tactical) < PER_BAND // 9:
            picked.append(row)
            counts.update(tactical)
    print(band, len(pool), "->", len(picked))
    chosen += picked

chosen.sort(key=lambda r: r["Rating"])
data = {
    "source": "Lichess puzzle database, CC0",
    "themes": THEMES,
    "puzzles": [
        [r["PuzzleId"], r["FEN"], r["Moves"], r["Rating"], [THEMES.index(t) for t in r["Themes"] if t in THEMES]]
        for r in chosen
    ],
}
out = pathlib.Path(__file__).parent.parent / "data" / "puzzles.json"
out.write_text(json.dumps(data, separators=(",", ":")))
print(len(chosen), "puzzles,", out.stat().st_size, "bytes")
print(collections.Counter(t for r in chosen for t in r["Themes"] if t in THEMES))
