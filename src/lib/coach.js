// Turns engine output into a sentence or two a player can use. Everything said
// here is read off the engine's own lines; nothing is guessed.
import { formatScore, isError, matesFor, winPercentFor } from "./score.js";
import { lineText, lineToSan, material } from "./tree.js";

const signed = (fen, color) => material(fen).balance * (color === "w" ? 1 : -1);

/**
 * Material the given side ends up gaining (or losing) along a line. Only counts
 * once a run of captures has settled, and only if the line doesn't give it back.
 */
export function materialSwing(fen, uciLine, color) {
  const moves = lineToSan(fen, uciLine);
  const start = signed(fen, color);
  const noisy = (m) => /[x=]/.test(m.san);
  const settled = moves
    .filter((m, i) => (moves[i + 1] ? !noisy(moves[i + 1]) : !noisy(m)))
    .map((m) => signed(m.fen, color) - start);
  const first = settled.find((v) => v !== 0) ?? 0;
  const last = settled.at(-1) ?? 0;
  if (Math.sign(first) !== Math.sign(last)) return 0;
  return Math.sign(first) * Math.min(Math.abs(first), Math.abs(last));
}

/** A score in pawns for one side, with mates as a very large lead. */
const pawnsFor = (score, color) => {
  const white = score.mate !== undefined ? (matesFor(score, "w") ? 50 : -50) : score.cp / 100;
  return color === "w" ? white : -white;
};

export function amount(points) {
  const n = Math.abs(points);
  if (n === 1) return "a pawn";
  if (n === 2) return "two pawns' worth of material";
  if (n === 3) return "a piece";
  if (n === 5) return "a rook";
  if (n === 9) return "a queen";
  return `${n} points of material`;
}

const mateIn = (score) => (Math.abs(score.mate) === 1 ? "mate next move" : `mate in ${Math.abs(score.mate)}`);

function chances(before, after, color) {
  const a = Math.round(winPercentFor(before, color));
  const b = Math.round(winPercentFor(after, color));
  return `Winning chances went from ${a}% to ${b}%.`;
}

/** What went wrong, as one word: allowedMate, missedMate, lost, missed or drift. */
export function errorKind({ node, before, after }) {
  const color = node.color;
  const foe = color === "w" ? "b" : "w";
  if (matesFor(after.score, foe) && !matesFor(before.score, foe)) return "allowedMate";
  if (matesFor(before.score, color) && !matesFor(after.score, color)) return "missedMate";
  const { played, missed } = swings({ node, before, after });
  const cost = pawnsFor(before.score, color) - pawnsFor(after.score, color);
  const believable = (points) => cost >= points * 0.4;
  if (played < 0 && played < missed && believable(-played)) return "lost";
  if (missed > 0 && missed > played && believable(missed)) return "missed";
  return "drift";
}

const swings = ({ node, before, after }) => ({
  played: materialSwing(node.parent.fen, [node.uci, ...after.pv], node.color),
  missed: materialSwing(node.parent.fen, before.pv, node.color),
});

/**
 * Explain a graded move.
 * before/after: { score, best, pv } for the positions either side of the move.
 * Returns { headline, detail, best, bestLine, reply }.
 */
export function explain({ node, before, after, grade, you = null, opening = null }) {
  const color = node.color;
  const foe = color === "w" ? "b" : "w";
  const mine = you === color;
  const who = mine ? "you" : color === "w" ? "White" : "Black";
  const them = you && !mine ? "you" : color === "w" ? "Black" : "White";
  const verb = (word) => (who === "you" ? word : `${word}s`);
  const parent = node.parent.fen;
  const best = before.best ? lineToSan(parent, [before.best])[0]?.san : null;
  const out = {
    headline: "",
    detail: "",
    best: isError(grade) || (grade === "good" && before.best !== node.uci) ? best : null,
    bestLine: isError(grade) ? lineText(parent, before.pv, 6) : "",
    reply: isError(grade) && after.pv.length ? lineText(node.fen, after.pv, 6) : "",
  };

  if (after.score.mate === 0) {
    out.headline = "Checkmate";
    out.detail = `${node.san} ends the game.`;
    return out;
  }
  if (grade === "book") {
    out.headline = "Book move";
    out.detail = opening ? `Known theory: ${opening.name}.` : "Known opening theory.";
    return out;
  }
  if (grade === "forced") {
    out.headline = "Only legal move";
    out.detail = "There was no choice here.";
    return out;
  }

  if (!isError(grade)) {
    const gain = materialSwing(parent, [node.uci, ...after.pv], color);
    out.headline = grade === "best" ? "Best move" : "Good move";
    if (matesFor(after.score, color)) out.detail = `This forces ${mateIn(after.score)}.`;
    else if (matesFor(after.score, foe)) out.detail = `${cap(them)} still ${them === "you" ? "have" : "has"} a forced mate, but nothing here stops it.`;
    // An engine line can stop before material is won back, so only claim a gain the score agrees with.
    else if (grade === "best" && gain >= 1 && pawnsFor(after.score, color) >= gain * 0.6) out.detail = `It wins ${amount(gain)}.`;
    else if (grade === "best") out.detail = `The engine's first choice too. The evaluation is ${formatScore(after.score)}.`;
    else out.detail = `Close to the engine's choice${best ? `, ${best}` : ""}. The evaluation is ${formatScore(after.score)}.`;
    return out;
  }

  out.headline = { inaccuracy: "Inaccuracy", mistake: "Mistake", blunder: "Blunder" }[grade];
  const kind = errorKind({ node, before, after });
  const { played, missed } = swings({ node, before, after });
  const facts = [];
  if (kind === "allowedMate") facts.push(`${node.san} allows ${mateIn(after.score)}.`);
  if (matesFor(before.score, color) && !matesFor(after.score, color)) facts.push(`${cap(who)} had ${mateIn(before.score)} with ${best}.`);
  if (kind === "lost") facts.push(`After this, ${who} ${verb("lose")} ${amount(played)}.`);
  if (kind === "missed") facts.push(`${best} would have won ${amount(missed)}.`);
  facts.push(chances(before.score, after.score, color));
  out.detail = facts.join(" ");
  return out;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
