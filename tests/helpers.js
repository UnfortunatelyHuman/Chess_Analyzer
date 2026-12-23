import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setOpenings } from "../src/lib/openings.js";

setOpenings(JSON.parse(readFileSync(new URL("../data/openings.json", import.meta.url))));

const ENGINE = fileURLToPath(new URL("../node_modules/stockfish/bin/stockfish-19-lite-single.js", import.meta.url));

/** The same Stockfish build the site ships, run as a process but shaped like a Web Worker. */
export function nodeWorker() {
  const child = spawn(process.execPath, [ENGINE], { stdio: ["pipe", "pipe", "ignore"] });
  const worker = {
    onmessage: null,
    postMessage: (line) => child.stdin.write(`${line}\n`),
    terminate: () => child.kill(),
  };
  createInterface({ input: child.stdout }).on("line", (data) => worker.onmessage?.({ data }));
  return worker;
}
