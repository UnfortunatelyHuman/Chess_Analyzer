// One-move patterns. `answer` is the move; any checkmate is accepted as well.
export const LESSONS = [
  { id: "back-rank", title: "Back-rank mate", goal: "The king is boxed in by its own pawns. Finish it.", fen: "6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1", answer: "e1e8", why: "The pawns on f7, g7 and h7 take away every escape square, so a check along the back rank is mate." },
  { id: "knight-fork", title: "Knight fork", goal: "Attack the king and queen with one move.", fen: "4q1k1/8/8/8/4N3/8/5PPP/6K1 w - - 0 1", answer: "e4f6", why: "The knight checks the king and hits the queen. The king has to move, and the queen falls." },
  { id: "pin", title: "Pin", goal: "Stop the queen from moving off the file.", fen: "4k3/4q3/8/8/8/8/PP3K2/7R w - - 0 1", answer: "h1e1", why: "The queen can't leave the e-file without exposing her king. If she takes the rook, your king takes her." },
  { id: "skewer", title: "Skewer", goal: "Check the king to win what's behind it.", fen: "4q3/8/8/4k3/8/8/8/K6R w - - 0 1", answer: "h1e1", why: "The king must step off the file, and the queen behind it is lost." },
  { id: "smothered", title: "Smothered mate", goal: "The king has no free square. Which check can't be answered?", fen: "6rk/6pp/8/6N1/8/8/8/7K w - - 0 1", answer: "g5f7", why: "The king is buried by its own rook and pawns, and nothing can capture the knight." },
  { id: "discovered", title: "Discovered check", goal: "Move one piece to unleash another.", fen: "4k3/q7/8/4N3/8/8/6PP/4R2K w - - 0 1", answer: "e5c6", why: "The knight steps aside with a check from the rook, and attacks the queen as it goes." },
  { id: "double-attack", title: "Double attack", goal: "Check the king and win a loose piece.", fen: "r5k1/6pp/8/8/8/8/5PPP/3Q2K1 w - - 0 1", answer: "d1d5", why: "From d5 the queen checks along one diagonal and hits the undefended rook along the other." },
  { id: "underpromotion", title: "Underpromotion", goal: "A new queen isn't always best. What wins more?", fen: "8/1q1P1k2/8/8/8/8/6PP/6K1 w - - 0 1", answer: "d7d8n", why: "Promoting to a knight forks the king and queen, and leaves you a piece and two pawns up." },
];
