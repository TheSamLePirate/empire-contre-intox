#!/usr/bin/env node
// Lance un script Python du dépôt avec le bon interpréteur, sous Windows, macOS et Linux.
//
//   node scripts/py.mjs <script.py> [arguments…]      (ou : npm run py -- <script.py> …)
//
// Sous Windows, l'installeur officiel ne crée ni `python3` ni toujours `python` : on essaie
// `python3`, `python`, puis le lanceur `py -3`, et on garde le premier qui annonce Python ≥ 3.10.
// PYTHONUTF8=1 force l'UTF-8 pour les fichiers et la console (avant Python 3.15, Windows lit et
// écrit en cp1252 par défaut : accents cassés, emojis qui font planter les rapports).
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MIN = [3, 10];
const candidates = process.platform === "win32"
  ? [["py", ["-3"]], ["python", []], ["python3", []]]
  : [["python3", []], ["python", []]];

function version(cmd, pre) {
  const r = spawnSync(cmd, [...pre, "-c", "import sys; print('%d.%d' % sys.version_info[:2])"], {
    encoding: "utf8",
    shell: false,
  });
  if (r.status !== 0 || !r.stdout) return null;
  const [maj, min] = r.stdout.trim().split(".").map(Number);
  return Number.isFinite(maj) && Number.isFinite(min) ? [maj, min] : null;
}

export function findPython() {
  for (const [cmd, pre] of candidates) {
    const v = version(cmd, pre);
    if (v && (v[0] > MIN[0] || (v[0] === MIN[0] && v[1] >= MIN[1]))) return { cmd, pre, version: v.join(".") };
  }
  return null;
}

// Exécuté directement (pas importé par doctor.mjs)
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error("usage : node scripts/py.mjs <script.py> [arguments…]");
    process.exit(2);
  }
  const py = findPython();
  if (!py) {
    console.error(`Python ${MIN.join(".")} ou plus est introuvable (essayé : ${candidates.map(([c, p]) => [c, ...p].join(" ")).join(", ")}).`);
    console.error("Installer Python : voir docs/INSTALL-WINDOWS.md ou docs/INSTALL-MAC-LINUX.md, puis `npm run doctor`.");
    process.exit(127);
  }
  const r = spawnSync(py.cmd, [...py.pre, ...args], {
    stdio: "inherit",
    env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
  });
  process.exit(r.status ?? 1);
}
