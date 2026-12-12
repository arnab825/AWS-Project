import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const FRONTEND_DIR = path.join(ROOT_DIR, "frontend");

const FRONTEND_HOST = process.env.FRONTEND_HOST || "127.0.0.1";
const FRONTEND_PORT = Number(process.env.PORT || process.env.FRONTEND_PORT || 8080);
const BACKEND_HOST = process.env.BACKEND_HOST || "127.0.0.1";
const BACKEND_PORT = Number(process.env.BACKEND_PORT || 5000);

const args = new Set(process.argv.slice(2));
const frontendOnly = args.has("--frontend-only");
const backendOnly = args.has("--backend-only");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function resolvePython() {
  const candidates = [
    path.join(ROOT_DIR, ".venv", "Scripts", "python.exe"),
    path.join(ROOT_DIR, ".venv", "bin", "python"),
    "python",
    "python3",
  ];
  for (const candidate of candidates) {
    if (!candidate.includes(path.sep) || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "python";
}

function prefixStream(stream, label, target) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.length > 0) {
        target.write(line.startsWith(`[${label}]`) ? `${line}\n` : `[${label}] ${line}\n`);
      }
    }
  });
  stream.on("end", () => {
    if (buffer.length > 0) {
      target.write(buffer.startsWith(`[${label}]`) ? `${buffer}\n` : `[${label}] ${buffer}\n`);
    }
  });
}

function proxyToBackend(req, res, targetPath) {
  const proxyReq = http.request(
    {
      hostname: BACKEND_HOST,
      port: BACKEND_PORT,
      path: targetPath,
      method: req.method,
      headers: {
        ...req.headers,
        host: `${BACKEND_HOST}:${BACKEND_PORT}`,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on("error", (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json" });
    }
    res.end(
      JSON.stringify({
        success: false,
        error: { code: "BACKEND_UNAVAILABLE", message: `Backend proxy error: ${err.message}` },
      })
    );
  });

  req.pipe(proxyReq, { end: true });
}

function startFrontendServer() {
  const liveClients = new Set();
  let reloadTimer = null;

  fs.watch(FRONTEND_DIR, { recursive: true }, () => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      for (const client of liveClients) {
        client.write("data: reload\n\n");
      }
    }, 100);
  });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", `http://${FRONTEND_HOST}:${FRONTEND_PORT}`);
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === "/__livereload") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write("\n");
      liveClients.add(res);
      req.on("close", () => liveClients.delete(res));
      return;
    }

    if (pathname === "/health") {
      proxyToBackend(req, res, "/health");
      return;
    }

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      const stripped = pathname.slice(4) || "/";
      proxyToBackend(req, res, `${stripped}${reqUrl.search}`);
      return;
    }

    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    let filePath = path.join(FRONTEND_DIR, safePath === path.sep ? "index.html" : safePath);

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }

    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      // SPA fallback for client-side routes
      filePath = path.join(FRONTEND_DIR, "index.html");
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";

    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Internal Server Error");
        return;
      }
      if (ext === ".html") {
        const html = content
          .toString("utf-8")
          .replace(
            "</body>",
            `<script>new EventSource("/__livereload").onmessage=()=>location.reload();</script></body>`
          );
        res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
        res.end(html);
        return;
      }
      res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
      res.end(content);
    });
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`[frontend] Port ${FRONTEND_PORT} is already in use. Stop the existing process or set PORT=<port>.`);
    } else {
      console.error(`[frontend] Server error: ${err.message}`);
    }
    shutdown(1);
  });

  server.listen(FRONTEND_PORT, FRONTEND_HOST, () => {
    const displayHost = FRONTEND_HOST === "127.0.0.1" ? "localhost" : FRONTEND_HOST;
    const displayBackendHost = BACKEND_HOST === "127.0.0.1" ? "localhost" : BACKEND_HOST;
    console.log("");
    console.log("  ExamPulse Local Dev Environment");
    console.log(`  ➜  Frontend (Node.js) : http://${displayHost}:${FRONTEND_PORT}`);
    console.log(`  ➜  Backend  (Python)  : http://${displayBackendHost}:${BACKEND_PORT}`);
    console.log(`  ➜  API Proxy          : http://${displayHost}:${FRONTEND_PORT}/api/* -> http://${displayBackendHost}:${BACKEND_PORT}`);
    console.log(`  ➜  Health Check       : http://${displayHost}:${FRONTEND_PORT}/health`);
    console.log("");
  });

  return server;
}

const children = [];
let frontendServer = null;
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  if (frontendServer) {
    frontendServer.close();
  }
  for (const child of children) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }
  setTimeout(() => process.exit(exitCode), 200);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

function spawnManaged(command, commandArgs, label, options = {}) {
  const child = spawn(command, commandArgs, {
    cwd: ROOT_DIR,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
  children.push(child);
  prefixStream(child.stdout, label, process.stdout);
  prefixStream(child.stderr, label, process.stderr);

  child.on("exit", (code) => {
    if (!shuttingDown && code !== 0 && code !== null) {
      console.error(`[${label}] exited unexpectedly with code ${code}`);
      shutdown(code);
    }
  });
  return child;
}

if (!frontendOnly) {
  const pythonBin = resolvePython();
  spawnManaged(
    pythonBin,
    [path.join(ROOT_DIR, "scripts", "local_backend.py")],
    "backend",
    {
      env: {
        ...process.env,
        PYTHONUNBUFFERED: "1",
        BACKEND_HOST,
        BACKEND_PORT: String(BACKEND_PORT),
      },
    }
  );
}

if (!backendOnly) {
  if (process.platform === "win32") {
    spawnManaged("cmd.exe", ["/c", "npm.cmd", "run", "css:watch"], "tailwind");
  } else {
    spawnManaged("npm", ["run", "css:watch"], "tailwind");
  }
  frontendServer = startFrontendServer();
}
