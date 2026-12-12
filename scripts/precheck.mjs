#!/usr/bin/env node
// Contrôle du site AVANT une Pull Request — exactement ce que la CI (verify.yml, job `site`)
// vérifiera. Windows, macOS, Linux ; ni Docker ni réseau nécessaires.
//
//   npm run precheck              tout : ~2 à 4 min (tests + build complet du site)
//   npm run precheck -- --rapide  sans les tests ni le build : ~10 s
//
// Chaque contrôle tourne même si le précédent échoue ; le bilan final dit lesquels corriger.
// Pour une PAGE de dossier (verbatim, formules, liens, index…), c'est `npm run verify -- <page> <transcripts>`.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findPython } from "./py.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const rapide = process.argv.includes("--rapide");
const win = process.platform === "win32";
const node = process.execPath;
const py = findPython();
const pyEnv = { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" };

const steps = [
  {
    nom: "Skill Codex à jour (.agents/skills)",
    remede: "npm run skills:sync, puis committer .agents/skills",
    cmd: [node, "scripts/sync-skills.mjs", "--check"],
  },
  {
    nom: "Empreintes de cache ?v= à jour",
    remede: "npm run stamp, puis committer les pages restampées",
    py: ["scripts/stamp-assets.py", "--check"],
  },
  {
    nom: "Aucune image provisoire",
    remede: "générer les images décrites dans images_a_generer.md (mêmes noms de fichiers)",
    cmd: [node, "scripts/check-placeholders.mjs"],
  },
  {
    nom: "Flux RSS bien formé",
    remede: "npm run rss (après avoir corrigé index.html)",
    py: ["-c", "import xml.dom.minidom; d = xml.dom.minidom.parse('rss.xml'); print(len(d.getElementsByTagName('item')), 'items')"],
  },
  {
    nom: "Tests (vitest)",
    remede: "lire l'échec ci-dessus : un test cassé vise un atelier ou un service précis",
    cmd: ["npx", "vitest", "run", "--testTimeout=60000"],
    lent: true,
  },
  {
    nom: "Build du site (manifeste public, pages, validation de dist/)",
    remede: "souvent un fichier absent de config/legacy-public-manifest.json (voir le message)",
    cmd: ["npm", "run", "build"],
    lent: true,
  },
];

const results = [];
for (const s of steps) {
  if (s.lent && rapide) { results.push({ ...s, etat: "sauté" }); continue; }
  console.log(`\n━━ ${s.nom}`);
  let r;
  if (s.py) {
    if (!py) { console.error("Python 3.10+ introuvable : npm run doctor"); results.push({ ...s, etat: "échec" }); continue; }
    r = spawnSync(py.cmd, [...py.pre, ...s.py], { cwd: root, stdio: "inherit", env: pyEnv });
  } else {
    // npm/npx sont des scripts .cmd sous Windows : il faut passer par le shell.
    r = spawnSync(s.cmd[0], s.cmd.slice(1), { cwd: root, stdio: "inherit", shell: win && s.cmd[0] !== node });
  }
  results.push({ ...s, etat: r.status === 0 ? "ok" : "échec" });
}

console.log("\n━━ Bilan");
for (const r of results) {
  const mark = r.etat === "ok" ? "✓" : r.etat === "sauté" ? "·" : "✗";
  console.log(`${mark} ${r.nom}${r.etat === "sauté" ? " (sauté : --rapide)" : ""}`);
  if (r.etat === "échec") console.log(`    → ${r.remede}`);
}
const failed = results.filter((r) => r.etat === "échec").length;
if (failed) {
  console.log(`\n${failed} contrôle(s) à corriger avant d'ouvrir la Pull Request.`);
  process.exit(1);
}
console.log(rapide
  ? "\nContrôles rapides OK. Avant la PR, lancer la version complète : npm run precheck"
  : "\nTout est vert : la CI du site passera. Aperçu du site construit : npm run preview");
