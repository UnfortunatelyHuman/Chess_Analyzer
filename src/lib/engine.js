// One Stockfish worker. UCI is a single conversation, so searches run strictly
// one at a time: a new `go` is only sent once the previous `bestmove` is in.
// That is what keeps a result from ever being shown for the wrong position.
import { Chess } from "chess.js";

const WORKER_URL = new URL("../../vendor/stockfish.js", import.meta.url);

export class Engine {
  constructor({ createWorker = () => new Worker(WORKER_URL), hash = 32 } = {}) {
    this.queue = [];
    this.active = null;
    this.options = {};
    this.ready = false;
    this.failed = null;
    this.worker = createWorker();
    this.worker.onmessage = (e) => String(e.data).split("\n").forEach((line) => this.#read(line));
    this.worker.onerror = (e) => this.#fail(e);
    this.hash = hash;
    this.#send("uci");
  }

  /**
   * Search a position. Returns { result, stop }.
   * `result` resolves to { lines, depth, best } or null if stopped before it began.
   * Scores in `lines` are from White's point of view.
   */
  search({ fen, depth, movetime, multipv = 1, options = {}, onInfo }) {
    const job = { fen, depth, movetime, multipv, options, onInfo, lines: [], reached: 0, stopped: false };
    job.result = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }));
    job.result.catch(() => {});
    if (this.failed) job.reject(this.failed);
    else {
      const chess = new Chess(fen);
      if (chess.isGameOver() && !chess.moves().length) {
        const score = chess.isCheckmate()
          ? { mate: 0, winner: chess.turn() === "w" ? "b" : "w" }
          : { cp: 0 };
        job.lines = [{ score, pv: [], depth: 0 }];
        job.resolve({ lines: job.lines, depth: 0, best: null });
      } else {
        this.queue.push(job);
        this.#next();
      }
    }
    return { result: job.result, stop: () => this.#stop(job) };
  }

  terminate() {
    this.worker.terminate();
    for (const job of [this.active, ...this.queue]) job?.resolve(null);
    this.active = null;
    this.queue = [];
  }

  #send(line) {
    this.worker.postMessage(line);
  }

  #stop(job) {
    if (job.stopped) return;
    job.stopped = true;
    if (this.active === job) this.#send("stop");
    else {
      this.queue = this.queue.filter((j) => j !== job);
      job.resolve(null);
    }
  }

  #next() {
    if (!this.ready || this.active || !this.queue.length) return;
    const job = (this.active = this.queue.shift());
    const wanted = {
      MultiPV: job.multipv,
      UCI_LimitStrength: false,
      "Skill Level": 20,
      ...job.options,
    };
    for (const [name, value] of Object.entries(wanted)) {
      if (this.options[name] === value) continue;
      this.options[name] = value;
      this.#send(`setoption name ${name} value ${value}`);
    }
    this.#send(`position fen ${job.fen}`);
    const limits = [job.depth && `depth ${job.depth}`, job.movetime && `movetime ${job.movetime}`].filter(Boolean);
    this.#send(`go ${limits.join(" ") || "depth 14"}`);
  }

  #read(line) {
    if (line === "uciok") {
      this.#send(`setoption name Hash value ${this.hash}`);
      this.#send("isready");
    } else if (line === "readyok") {
      this.ready = true;
      this.#next();
    } else if (line.startsWith("info ")) {
      this.#info(line);
    } else if (line.startsWith("bestmove")) {
      const job = this.active;
      this.active = null;
      if (job) {
        const best = line.split(" ")[1];
        job.resolve({
          lines: job.lines.filter(Boolean),
          depth: job.reached,
          best: best && best !== "(none)" ? best : null,
          stopped: job.stopped,
        });
      }
      this.#next();
    }
  }

  #info(line) {
    const job = this.active;
    if (!job) return;
    const info = parseInfo(line, job.fen);
    if (!info || info.bound) return;
    job.lines[info.multipv - 1] = { score: info.score, pv: info.pv, depth: info.depth };
    if (info.multipv === 1) job.reached = info.depth;
    if (!job.stopped) job.onInfo?.({ lines: job.lines.filter(Boolean), depth: job.reached });
  }

  #fail(event) {
    event?.preventDefault?.();
    this.failed = new Error("The chess engine couldn't start.");
    for (const job of [this.active, ...this.queue]) job?.reject(this.failed);
    this.active = null;
    this.queue = [];
  }
}

/** Parse a UCI info line, converting the score to White's point of view. */
export function parseInfo(line, fen) {
  const score = line.match(/ score (cp|mate) (-?\d+)/);
  const pv = line.match(/ pv (.+)$/);
  if (!score || !pv) return null;
  const sign = fen.split(" ")[1] === "w" ? 1 : -1;
  const value = Number(score[2]) * sign || 0;
  return {
    depth: Number(line.match(/ depth (\d+)/)?.[1] ?? 0),
    multipv: Number(line.match(/ multipv (\d+)/)?.[1] ?? 1),
    bound: / (lower|upper)bound/.test(line),
    score: { [score[1]]: value },
    pv: pv[1].trim().split(/\s+/),
  };
}
