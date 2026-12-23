// The drawing behind every piece: on the board, in lists, and as the characters
// you play against. Each is a few overlapping shapes on a 100 by 100 grid.

const BASE = '<rect x="21" y="77" width="58" height="14" rx="6"/>';
const foot = (top, w = 11) => `<path d="M${50 - w} ${top}H${50 + w}C${51 + w} 66 ${57 + w} 72 ${63 + w} 80H${37 - w}C${43 - w} 72 ${49 - w} 66 ${50 - w} ${top}Z"/>`;
const collar = (y, w) => `<rect x="${50 - w}" y="${y}" width="${w * 2}" height="8" rx="4"/>`;

export const SHAPES = {
  pawn: { body: `<circle cx="50" cy="33" r="17"/>${foot(52)}${collar(48, 18)}${BASE}`, detail: "", eyes: [42, 58, 30, 7], mouth: [50, 42] },
  rook: {
    body: `<path d="M25 16a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v6h5v-6a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v6h5v-6a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v19c0 7-4 11-9 12H34c-5-1-9-5-9-12Z"/><path d="M36 44H64L68 80H32Z"/>${BASE}`,
    detail: '<path d="M35 47H65"/>', eyes: [41, 59, 32, 7], mouth: [50, 43],
  },
  bishop: {
    body: `<circle cx="50" cy="12" r="5.5"/><path d="M50 14C63 24 71 36 68 46C66 54 59 56 50 56S34 54 32 46C29 36 37 24 50 14Z"/>${foot(56)}${collar(53, 19)}${BASE}`,
    detail: '<path d="M61 22L54 33"/>', eyes: [42, 58, 38, 6.8], mouth: [50, 49],
  },
  knight: {
    body: `<path d="M54 9C56 12 57 14 58 17C75 23 83 44 73 80H30C30 67 43 61 46 50C41 52 37 54 34 59C31 63 25 63 20 59C15 55 14 50 17 45C23 38 26 27 35 21C39 18 42 17 44 16C46 13 50 10 54 9Z"/>${BASE}`,
    detail: '<path d="M61 27C70 36 72 50 68 64"/>', eyes: [35, 50, 31, 6.8], mouth: [25, 52],
  },
  queen: {
    body: `<path d="M20 28L34 42L35 21L45 37L50 16L55 37L65 21L66 42L80 28L71 60H29Z"/><circle cx="20" cy="27" r="5"/><circle cx="35" cy="19" r="5"/><circle cx="50" cy="13" r="5.5"/><circle cx="65" cy="19" r="5"/><circle cx="80" cy="27" r="5"/><path d="M33 60H67L70 80H30Z"/>${collar(56, 22)}${BASE}`,
    detail: "", eyes: [41, 59, 45, 6.8], mouth: [50, 54],
  },
  king: {
    body: `<path d="M46 5h8a1 1 0 0 1 1 1v6h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6v9h-10v-9h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h6v-6a1 1 0 0 1 1-1Z"/><path d="M50 30C58 22 80 23 79 40C78 49 71 53 68 60H32C29 53 22 49 21 40C20 23 42 22 50 30Z"/><path d="M34 60H66L70 80H30Z"/>${collar(56, 20)}${BASE}`,
    detail: "", eyes: [40, 60, 40, 7], mouth: [50, 51],
  },
};

const LIT = "M0 0H60C52 30 52 60 61 100H0Z";
let serial = 0;

/** SVG markup for one piece. `face` adds eyes and a mouth. */
export function drawPiece(role, { fill, shade, line, detail: ink = line, face = null, shadow = false }) {
  const { body, detail, eyes, mouth } = SHAPES[role];
  const id = `lit${role}${serial++}`;
  return (
    `<clipPath id="${id}"><path d="${LIT}"/></clipPath>` +
    (shadow ? `<g transform="translate(2.500 3)" fill="#000" stroke="#000" stroke-width="8" stroke-linejoin="round" opacity="0.22">${body}</g>` : "") +
    `<g fill="${line}" stroke="${line}" stroke-width="8" stroke-linejoin="round">${body}</g><g fill="${shade}">${body}</g><g fill="${fill}" clip-path="url(#${id})">${body}</g>` +
    `<g fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round">${detail}<path d="M24 78.500H76" opacity="0.55"/></g>` +
    (face ? faceOf(eyes, mouth, face, line) : "")
  );
}

const MOUTHS = {
  idle: (x, y) => `<path d="M${x - 5} ${y}q5 4 10 0"/>`,
  happy: (x, y) => `<path d="M${x - 6} ${y - 1}q6 9 12 0Z" fill="#8c2f3c"/>`,
  sad: (x, y) => `<path d="M${x - 5} ${y + 3}q5 -5 10 0"/>`,
  shocked: (x, y) => `<ellipse cx="${x}" cy="${y + 1}" rx="3" ry="3.800" fill="#8c2f3c"/>`,
  thinking: (x, y) => `<path d="M${x - 4} ${y + 1}h8"/>`,
};

function faceOf([a, b, y, r], [mx, my], { mood = "idle", look = [0, 0], glasses = false }, line) {
  const wide = mood === "shocked" ? 1.2 : 1;
  const [dx, dy] = mood === "thinking" ? [1.6, -2.2] : look.map((v) => v * 2);
  const eye = (x) =>
    `<g class="eye"><circle cx="${x}" cy="${y}" r="${r * wide}" fill="#fff" stroke="${line}" stroke-width="1.6"/><circle class="pupil" cx="${x + dx}" cy="${y + dy}" r="${r * 0.52}" fill="${line}"/></g>`;
  const brow = { sad: [2, -2], thinking: [0, -3] }[mood];
  const brows = brow ? `<path d="M${a - 5} ${y - r - 2 + brow[0]}l9 ${brow[1]}M${b + 5} ${y - r - 2 + brow[0]}l-9 ${brow[1]}" stroke="${line}" stroke-width="2.4" stroke-linecap="round"/>` : "";
  const specs = glasses ? `<g fill="none" stroke="${line}" stroke-width="2.6"><circle cx="${a - 0.5}" cy="${y}" r="${r + 2.2}"/><circle cx="${b + 0.5}" cy="${y}" r="${r + 2.2}"/></g>` : "";
  return `${eye(a)}${eye(b)}${specs}${brows}<g class="mouth" fill="none" stroke="${line}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${MOUTHS[mood](mx, my)}</g>`;
}
