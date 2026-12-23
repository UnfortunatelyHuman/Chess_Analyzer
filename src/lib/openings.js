let book = null;

export async function loadOpenings() {
  if (book) return book;
  const res = await fetch(new URL("../../data/openings.json", import.meta.url));
  if (!res.ok) throw new Error("Opening names are unavailable.");
  book = await res.json();
  return book;
}

export const openingsLoaded = () => book !== null;
export const setOpenings = (data) => (book = data);

/** { eco, name } for a known opening position. */
export function openingAt(fen) {
  const hit = book?.[fen.split(" ").slice(0, 2).join(" ")];
  return hit ? { eco: hit[0], name: hit[1] } : null;
}

/** The most specific opening reached along a line of positions. */
export function openingOf(fens) {
  for (let i = fens.length - 1; i >= 0; i--) {
    const o = openingAt(fens[i]);
    if (o) return { ...o, ply: i };
  }
  return null;
}
