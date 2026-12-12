#!/usr/bin/env node
// Régénère l'image sociale de l'accueil (og:image) à partir du VRAI hero de `index.html`.
//
//   node scripts/generate-og-hero.mjs
//
// Le hero est une mosaïque de cinq panneaux diagonaux + le sceau : aucune image
// statique du dépôt ne le représente. On le rend donc dans Chrome headless, au
// ratio Open Graph 1,91:1, puis on réduit à 1200×630 (supersampling ×2).
//
// Dépendance : un navigateur Chromium (Chrome, Chromium ou Edge), sous Windows, macOS ou
// Linux ; `CHROME_PATH` force le chemin. La réduction et l'encodage JPEG se font dans le
// navigateur lui-même (canvas) : plus besoin de `sips`, propre à macOS. À relancer si le hero
// change. `--out <fichier>` écrit ailleurs qu'assets/og-index.jpg (pour essayer).

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outArg = process.argv.indexOf("--out");
const output = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.join(root, "assets/og-index.jpg");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const env = process.env;
  const candidates = {
    darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"],
    win32: [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean).flatMap((base) => [
      path.join(base, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")]),
  }[process.platform] ?? [];
  const found = candidates.find(existsSync);
  if (found) return found;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]) {
    try { return execFileSync("which", [name], { encoding: "utf8" }).trim(); } catch { /* suivant */ }
  }
  return null;
}
const chrome = findChrome();
const port = 8791;
const debugPort = 9421;

// Le hero mesure 987 px de haut (en-tête comprise) et ne dépend pas de la hauteur
// de fenêtre : on choisit la largeur qui donne exactement le format 1200×630.
const captureHeight = 987;
const captureWidth = 1880;               // 1880×987 = exactement 1200:630 (rapport 1,905)
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml", ".json": "application/json", ".mp4": "video/mp4" };

if (!chrome || !existsSync(chrome)) throw new Error("Chrome, Chromium ou Edge introuvable : installer Chrome, ou indiquer CHROME_PATH");

const server = createServer((req, res) => {
  const relative = decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/+/, "") || "index.html";
  const file = path.join(root, relative);
  if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": mime[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));

const profile = await mkdtemp(path.join(tmpdir(), "eci-og-"));
const browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
  `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`, "about:blank"], { stdio: "ignore" });

async function waitForBrowser() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try { return await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" })).json(); }
    catch { await new Promise((resolve) => setTimeout(resolve, 250)); }
  }
  throw new Error("Chrome n'a pas ouvert son port de débogage");
}

function rpc(socket, id, method, params = {}) {
  return new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      socket.removeEventListener("message", onMessage);
      message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result);
    };
    socket.addEventListener("message", onMessage);
    socket.send(JSON.stringify({ id, method, params }));
  });
}

try {
  const tab = await waitForBrowser();
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  let id = 0;
  await rpc(socket, ++id, "Page.enable");
  await rpc(socket, ++id, "Runtime.enable");
  await rpc(socket, ++id, "Emulation.setDeviceMetricsOverride",
    { width: captureWidth, height: captureHeight, deviceScaleFactor: 2, mobile: false });
  const loaded = new Promise((resolve) => {
    const onMessage = (event) => {
      if (JSON.parse(event.data).method !== "Page.loadEventFired") return;
      socket.removeEventListener("message", onMessage);
      resolve();
    };
    socket.addEventListener("message", onMessage);
  });
  await rpc(socket, ++id, "Page.navigate", { url: `http://127.0.0.1:${port}/index.html` });
  await loaded;
  // Laisser les polices, la mosaïque et l'animation d'entrée se poser.
  await new Promise((resolve) => setTimeout(resolve, 3000));
  await rpc(socket, ++id, "Runtime.evaluate", {
    // Le bandeau des lives dépend de l'API (absente en local, changeante en ligne) :
    // il n'a pas sa place dans un aperçu durable.
    expression: "document.querySelectorAll('[data-lives=home]').forEach((el) => { el.hidden = true; el.style.display = 'none'; });"
      + " document.querySelectorAll('.reveal').forEach((el) => el.classList.add('in')); window.scrollTo(0, 0);",
  });
  await new Promise((resolve) => setTimeout(resolve, 900));
  // Capture JPEG directe à 1200×630 : clip.scale réduit le rendu (DPR 2 compris).
  const shot = await rpc(socket, ++id, "Page.captureScreenshot", {
    format: "jpeg", quality: 82,
    clip: { x: 0, y: 0, width: captureWidth, height: captureHeight, scale: 1200 / (captureWidth * 2) },
  });
  socket.close();
  await writeFile(output, Buffer.from(shot.data, "base64"));
  const written = await readFile(output);
  console.log(`${path.relative(root, output)} — 1200×630, ${(written.length / 1024).toFixed(0)} ko`);
} finally {
  browser.kill();
  server.close();
  // Chrome vide encore son profil : on lui laisse le temps, et un reliquat dans
  // /tmp ne doit pas faire échouer la génération.
  await new Promise((resolve) => setTimeout(resolve, 600));
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
