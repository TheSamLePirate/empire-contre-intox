#!/usr/bin/env node
// Diagnostic du poste d'un contributeur : `npm run doctor`.
// Vérifie les outils nécessaires pour créer un dossier, et donne la commande d'installation de
// ce qui manque (winget sous Windows, brew sous macOS, apt sous Linux). Ne modifie rien.
// Sort en 1 s'il manque un outil OBLIGATOIRE ; les outils recommandés ne sont que signalés.
// Docker n'est PAS nécessaire : les images de production sont construites par la CI.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findPython } from "./py.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const os = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "mac" : "linux";
const win = os === "windows";

const INSTALL = {
  git: { windows: "winget install --id Git.Git -e", mac: "xcode-select --install   (ou : brew install git)", linux: "sudo apt install git" },
  node: { windows: "winget install --id OpenJS.NodeJS.LTS -e", mac: "brew install node@24", linux: "voir https://nodejs.org (paquet Node 24 LTS)" },
  python: { windows: "winget install --id Python.Python.3.13 -e", mac: "brew install python@3.13", linux: "sudo apt install python3" },
  gh: { windows: "winget install --id GitHub.cli -e   puis : gh auth login", mac: "brew install gh   puis : gh auth login", linux: "sudo apt install gh   puis : gh auth login" },
  pngquant: { windows: "scoop install pngquant   (scoop : https://scoop.sh)", mac: "brew install pngquant", linux: "sudo apt install pngquant" },
  oxipng: { windows: "scoop install oxipng", mac: "brew install oxipng", linux: "cargo install oxipng   (ou le binaire de github.com/shssoichiro/oxipng)" },
  agent: { windows: "Claude Code : https://claude.com/claude-code · Codex : application du Microsoft Store", mac: "Claude Code : https://claude.com/claude-code · Codex : https://developers.openai.com/codex", linux: "Claude Code : https://claude.com/claude-code · Codex : npm install -g @openai/codex" },
};

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", shell: win });
  return r.status === 0 ? (r.stdout || r.stderr).trim().split("\n")[0] : null;
}

const rows = [];
let failed = false;
function report(level, name, detail, fix) {
  rows.push({ level, name, detail, fix });
  if (level === "MANQUE") failed = true;
}

// Obligatoires
const git = run("git", ["--version"]);
git ? report("OK", "Git", git) : report("MANQUE", "Git", "introuvable", INSTALL.git[os]);

if (win) {
  const bash = ["C:\\Program Files\\Git\\bin\\bash.exe", "C:\\Program Files (x86)\\Git\\bin\\bash.exe"].find(existsSync)
    ?? (run("where", ["bash"]) || null);
  bash ? report("OK", "Git Bash", bash) : report("MANQUE", "Git Bash", "introuvable (fourni par Git for Windows ; exigé par Claude Code et les scripts .sh)", INSTALL.git.windows);
}

const [maj, min] = process.versions.node.split(".").map(Number);
maj > 22 || (maj === 22 && min >= 12)
  ? report("OK", "Node.js", `v${process.versions.node}`)
  : report("MANQUE", "Node.js", `v${process.versions.node} (22.12 ou plus requis ; 24 recommandé)`, INSTALL.node[os]);

const py = findPython();
py ? report("OK", "Python", `${py.version} (${[py.cmd, ...py.pre].join(" ")})`) : report("MANQUE", "Python", "3.10 ou plus introuvable", INSTALL.python[os]);

existsSync(join(root, "node_modules"))
  ? report("OK", "Dépendances npm", "node_modules présent")
  : report("MANQUE", "Dépendances npm", "node_modules absent", "npm ci");

// Recommandés
const gh = run("gh", ["--version"]);
if (!gh) report("CONSEIL", "GitHub CLI", "introuvable (pour ouvrir les Pull Requests)", INSTALL.gh[os]);
else {
  // (`gh auth status` échoue dès qu'UN compte enregistré est invalide : on teste le compte actif)
  const auth = spawnSync("gh", ["auth", "token"], { encoding: "utf8", shell: win });
  auth.status === 0 && auth.stdout.trim() ? report("OK", "GitHub CLI", gh) : report("CONSEIL", "GitHub CLI", `${gh} — non connecté`, "gh auth login");
}

const agents = [["claude", "Claude Code"], ["codex", "Codex"]].map(([cmd, label]) => (run(cmd, ["--version"]) ? label : null)).filter(Boolean);
agents.length
  ? report("OK", "Agent", agents.join(" + "))
  : report("CONSEIL", "Agent", "ni `claude` ni `codex` dans le PATH (l'app Codex ou Claude Desktop › Code suffisent aussi)", INSTALL.agent[os]);

for (const tool of ["pngquant", "oxipng"]) {
  run(tool, ["--version"]) ? report("OK", tool, "présent") : report("CONSEIL", tool, "absent (optimisation des PNG du dossier)", INSTALL[tool][os]);
}

// Dépôts voisins
const sources = join(root, "a_traiter");
if (!existsSync(join(sources, ".git"))) {
  report("CONSEIL", "Sources privées", "a_traiter/ n'est pas un clone du dépôt privé (transcripts, journaux, générateurs)",
    "git clone https://github.com/TheSamLePirate/empire-contre-intox-sources.git a_traiter");
} else {
  const origin = spawnSync("git", ["-C", sources, "remote", "get-url", "origin"], { encoding: "utf8" }).stdout?.trim() ?? "";
  /empire-contre-intox-sources/.test(origin)
    ? report("OK", "Sources privées", "a_traiter/ → empire-contre-intox-sources")
    : report("CONSEIL", "Sources privées", `a_traiter/ pointe vers ${origin || "aucun dépôt"}`, "voir AGENTS.md (« a_traiter/ est un dépôt Git à part »)");
}

// Instructions des agents (le lien symbolique CLAUDE.md cassait sous Windows)
existsSync(join(root, "AGENTS.md")) && existsSync(join(root, ".agents", "skills", "nouveau-dossier", "SKILL.md"))
  ? report("OK", "Instructions agents", "AGENTS.md + skills Codex présents")
  : report("CONSEIL", "Instructions agents", "AGENTS.md ou .agents/skills manquant", "git pull ; npm run skills:sync");

// Rapport
const mark = { OK: "✓", CONSEIL: "!", MANQUE: "✗" };
console.log(`Diagnostic du poste (${os}, Node ${process.versions.node})\n`);
for (const r of rows) {
  console.log(`${mark[r.level]} ${r.name.padEnd(20)} ${r.detail}`);
  if (r.fix) console.log(`  ${" ".repeat(20)} → ${r.fix}`);
}
console.log(failed
  ? "\n✗ Il manque des outils obligatoires (ci-dessus). Guide : docs/INSTALL-WINDOWS.md ou docs/INSTALL-MAC-LINUX.md"
  : "\n✓ Poste prêt. Docker n'est pas nécessaire : la CI construit les images de production.");
process.exit(failed ? 1 : 0);
