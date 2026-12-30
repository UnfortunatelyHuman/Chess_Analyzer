// Serves this folder for development, to this computer only: other devices on
// the network can't connect, and nothing outside the folder (or hidden, such
// as .git) can be read. Usage: node tools/serve.js [port]
import { createServer } from "node:http";
import { readFile, realpath } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
};

export async function serve(root, port = 8080) {
  const base = await realpath(root);
  const server = createServer(async (req, res) => {
    const send = (status, body = "", type = "text/plain") => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    // A web page can point its own domain name at this computer; only answer to ours.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? "")) return send(403);
    if (req.method !== "GET" && req.method !== "HEAD") return send(405);
    try {
      const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      if (/[\\\0]|\/\./.test(path)) return send(404);
      const file = await realpath(join(base, path.endsWith("/") ? `${path}index.html` : path));
      if (!file.startsWith(base + sep)) return send(404);
      send(200, await readFile(file), TYPES[extname(file)] ?? "application/octet-stream");
    } catch {
      send(404);
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(await realpath(process.argv[1])).href) {
  const port = Number(process.argv[2]) || 8080;
  await serve(fileURLToPath(new URL("..", import.meta.url)), port);
  console.log(`Open http://localhost:${port}`);
}
