// Capture headless d'un atelier du harnais, en CDP brut (Chrome, WebSocket de Node ≥ 22).
// Usage : node dev/shot.mjs S04 [largeur=1280] [sortie=dev/shots/S04-1280.png] [--click "texte du bouton"]... [--wait ms] [--eval "expr JS"]...
// SV_HARNESS=mine.html : autre page de harnais dans dev/. SV_BUNDLE=son-viz-M1 : bundle construit avec SV_OUT.
// Prérequis : serveur statique sur http://localhost:8765 depuis la racine du dépôt
//   (s'il ne répond pas : (cd ../../.. && python3 -m http.server 8765 >/dev/null 2>&1 &) ).
// Affiche : erreurs console/exception, débordement horizontal, puis écrit le PNG.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const id = args[0] ?? "S01";
const width = Number(args[1] && !args[1].startsWith("--") ? args[1] : 1280);
const outArg = args[2] && !args[2].startsWith("--") ? args[2] : `dev/shots/${id}-${width}.png`;
const clicks = []; let wait = 1500; let full = false; const evals = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--click") clicks.push(args[++i]);
  if (args[i] === "--wait") wait = Number(args[++i]);
  if (args[i] === "--full") full = true;
  if (args[i] === "--eval") evals.push(args[++i]);
}
const port = 9400 + Math.floor(Math.random() * 500);
const PROFILE = mkdtempSync(join(tmpdir(), "svshot-"));
// profil Chrome jetable : supprimé à la sortie (sinon des centaines de Mo s'accumulent dans $TMPDIR)
process.on("exit", () => { try { rmSync(PROFILE, { recursive: true, force: true }); } catch {} });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--mute-audio",
  "--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
  `--user-data-dir=${PROFILE}`, `--window-size=${width},1000`,
  `--remote-debugging-port=${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50; i++) { try { target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json(); break; } catch { await sleep(150); } }
if (!target) { console.error("Chrome ne répond pas"); chrome.kill(); process.exit(2); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0; const pending = new Map(); const logs = [];
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") logs.push("EXCEPTION " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
  if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "warning")) logs.push(m.params.type.toUpperCase() + " " + m.params.args.map((a) => a.value ?? a.description).join(" "));
  if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !/visit|favicon|POST/.test(m.params.entry.text + m.params.entry.url)) logs.push("LOG " + m.params.entry.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++seq; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Page.enable"); await send("Runtime.enable"); await send("Log.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height: 1000, deviceScaleFactor: 1, mobile: width < 768 });
await send("Page.navigate", { url: `http://localhost:8765/ateliers/provoxys-son/visualisations/dev/${process.env.SV_HARNESS ?? "index.html"}?id=${id}&force=1${process.env.SV_BUNDLE ? "&bundle=" + process.env.SV_BUNDLE : ""}` });
await sleep(wait);
for (const label of clicks) {
  const r = await send("Runtime.evaluate", { expression: `(() => { const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().toLowerCase().includes(${JSON.stringify(label.toLowerCase())})); if(!b) return 'introuvable'; b.click(); return 'ok'; })()`, returnByValue: true });
  console.log(`clic « ${label} » : ${r.result.result.value}`);
  await sleep(700);
}
for (const ex of evals) { const r = await send("Runtime.evaluate", { expression: ex, returnByValue: true, awaitPromise: true }); console.log("eval :", JSON.stringify(r.result.result.value ?? r.result.exceptionDetails?.text)); }
if (full) { await send("Runtime.evaluate", { expression: "document.getElementById('host').classList.add('is-full')" }); await sleep(600); }
const ov = await send("Runtime.evaluate", { returnByValue: true, expression: `(() => { window.scrollTo(9999,0); const cw=document.documentElement.clientWidth; const over=[...document.querySelectorAll('#root *')].filter(e=>{ if(e.closest('svg')&&e.tagName!=='svg') return false; const r=e.getBoundingClientRect(); return r.width>0 && r.right>cw+1; }).slice(0,6).map(e=>e.tagName+'.'+(e.className?.baseVal ?? e.className)); return {cw, scrollX, sw: document.documentElement.scrollWidth, over}; })()` });
const m = await send("Page.getLayoutMetrics");
const h = Math.ceil(m.result.cssContentSize?.height ?? 1000);
const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(h, 4000), scale: 1 } });
mkdirSync(dirname(outArg), { recursive: true });
writeFileSync(outArg, Buffer.from(shot.result.data, "base64"));
console.log(JSON.stringify({ id, width, overflow: ov.result.result.value, errors: logs }, null, 0));
console.log(`capture : ${outArg}`);
ws.close(); chrome.kill();
