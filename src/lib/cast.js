// The people in the app. Every opponent is a piece with a name and a voice, and
// the coach is a knight with glasses. Index in RIVALS = level in match.js.

export const COACH = { name: "Coach", role: "knight", fill: "#ffd166", shade: "#efb137", glasses: true };

export const RIVALS = [
  {
    name: "Pip", role: "pawn", fill: "#ffd166", shade: "#efb137", about: "Just learned how the horse moves",
    hello: ["Hi! I'm new. Go easy on me?", "I know all the pieces now! Mostly.", "Can we play the one with the castles?"],
    takes: ["I got one! I got one!", "Mine now! Is that allowed?", "Ooh, free piece!"],
    loses: ["Hey! I was using that.", "Oh no, not that one.", "Wait, where did it go?"],
    checks: ["Check! Did I say it right?", "Check! Best day ever."],
    checked: ["Eep! My king!", "Is that check? That's check."],
    castles: ["Look, the king and the tower danced!"],
    quiet: ["I have a plan. It's a secret.", "This one looks nice here.", "Your turn!", "Is it snack time yet?"],
    won: ["I won?! I have to tell everyone!"], lost: ["Good game! Teach me that?", "You're really good. Again?"], drew: ["Nobody lost! I like this one."],
  },
  {
    name: "Coral", role: "pawn", fill: "#ff9b85", shade: "#ec7a62", about: "Plays fast, talks faster",
    hello: ["Quick one before dinner?", "I've been practicing. A little.", "Ready when you are!"],
    takes: ["Yoink.", "You left that out, so I took it.", "Thanks for the gift."],
    loses: ["Okay, I saw that. Too late, but I saw it.", "Rude. Fair, but rude.", "I moved too fast again."],
    checks: ["Check! Run, run, run.", "Knock knock. Check."],
    checked: ["Yikes. Give me a second.", "Didn't see that coming at all."],
    castles: ["Tucked in, safe and sound."],
    quiet: ["Go go go.", "Your move!", "I like where this is going.", "Not my worst idea today."],
    won: ["Ha! Dinner tastes better now."], lost: ["Rematch. Right now. Come on."], drew: ["A draw? Let's settle this."],
  },
  {
    name: "Skip", role: "knight", fill: "#8fd0f5", shade: "#64b0dd", about: "Jumps on anything you leave loose",
    hello: ["Mind your corners. I jump.", "Saddle up.", "I never walk in a straight line."],
    takes: ["Hop, and it's mine.", "Loose pieces are my favorite.", "You looked away."],
    loses: ["Whoa there.", "I leapt before I looked.", "That stings."],
    checks: ["Check. Over the fence.", "Check! Where will you run?"],
    checked: ["Easy, easy.", "You've got me dancing."],
    castles: ["Into the stable."],
    quiet: ["Getting into position.", "Watch the forks.", "Your move, partner.", "Two up, one across."],
    won: ["And that's the finish line."], lost: ["Thrown clean off. Nicely done."], drew: ["We'll call it a tie at the post."],
  },
  {
    name: "Bea", role: "bishop", fill: "#c9b8f7", shade: "#a793e3", about: "Patient, and always thinking diagonally",
    hello: ["Lovely to see you. Shall we?", "Take your time. I always do.", "Every game is a small conversation."],
    takes: ["I've had my eye on that.", "From all the way across the board.", "Patience pays."],
    loses: ["Well spotted.", "I should have seen that line.", "A fair trade, perhaps."],
    checks: ["Check, dear.", "Check. Long diagonals are wonderful."],
    checked: ["Oh, that's rather good.", "Now you have my attention."],
    castles: ["Safety first."],
    quiet: ["Interesting.", "I wonder what you'll do about this.", "Your move.", "Slowly, slowly."],
    won: ["A pleasure. You made me work for it."], lost: ["Beautifully played."], drew: ["Balanced to the end."],
  },
  {
    name: "Rocco", role: "rook", fill: "#f8a951", shade: "#e08b2c", about: "Says little, and holds every open file",
    hello: ["Let's work.", "I build walls.", "Straight lines. No tricks."],
    takes: ["Removed.", "That was in my way.", "Next."],
    loses: ["Hm.", "A crack in the wall.", "Costly."],
    checks: ["Check.", "Check. Nowhere to stand."],
    checked: ["Holding.", "The wall holds."],
    castles: ["Gate closed."],
    quiet: ["Solid.", "Your move.", "I can wait.", "This file is mine."],
    won: ["The wall stands."], lost: ["You found the gap. Respect."], drew: ["Neither side gave way."],
  },
  {
    name: "Quinn", role: "queen", fill: "#f9a8cb", shade: "#e582ad", about: "Expects an audience",
    hello: ["You may begin.", "I do hope you've prepared.", "Everyone's watching. Try your best."],
    takes: ["Naturally.", "You weren't using it.", "One more for my collection."],
    loses: ["Excuse me?", "I'll allow it. Once.", "How dare you. Well played."],
    checks: ["Check, darling.", "Check. Do curtsy."],
    checked: ["Bold.", "You have some nerve."],
    castles: ["My king prefers the wings."],
    quiet: ["Do go on.", "I've seen this before.", "Your move.", "Charming."],
    won: ["As expected. You were good company."], lost: ["We shall never speak of this."], drew: ["I'll take half the applause."],
  },
  {
    name: "Rex", role: "king", fill: "#fff3d6", shade: "#e5d2a6", about: "Stockfish at full strength, and he knows it",
    hello: ["Many have sat where you sit.", "One square at a time.", "Let us see how long this lasts."],
    takes: ["It was always going to fall.", "Inevitable.", "Material is only the beginning."],
    loses: ["A sacrifice you'll understand later.", "Take it. See where it leads."],
    checks: ["Check.", "Your king should start walking."],
    checked: ["A brave gesture.", "Curious."],
    castles: ["The court is in session."],
    quiet: ["I have seen how this ends.", "Continue.", "Your move.", "Interesting choice."],
    won: ["You lasted longer than most."], lost: ["Impossible. The crown is yours."], drew: ["A draw, with me? Remember this day."],
  },
];

/** What an opponent says after a move, and how they feel about it. */
export function reaction(rival, { node, you, over, thinking }) {
  const pick = (list, seed = node.ply) => list[seed % list.length];
  if (over) {
    if (over.result === "1/2-1/2") return { mood: "idle", text: pick(rival.drew) };
    return (over.result === "1-0") === (you === "w") ? { mood: "sad", text: pick(rival.lost) } : { mood: "happy", text: pick(rival.won) };
  }
  if (!node.parent) return { mood: "happy", text: pick(rival.hello, Math.floor(Date.now() / 60000)) };
  const mine = node.color === you;
  if (node.check) return mine ? { mood: "shocked", text: pick(rival.checked) } : { mood: "happy", text: pick(rival.checks) };
  if (node.captured) {
    if (!mine) return { mood: "happy", text: pick(rival.takes, node.ply >> 1) };
    return { mood: node.captured === "p" ? "sad" : "shocked", text: pick(rival.loses, node.ply >> 1) };
  }
  if (thinking) return { mood: "thinking", text: "Hmm…" };
  if (!mine && node.san.startsWith("O-O")) return { mood: "happy", text: pick(rival.castles) };
  return { mood: "idle", text: pick(rival.quiet, node.ply >> 1) };
}
