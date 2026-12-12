#!/usr/bin/env node
// Expose les skills du dépôt à Codex.
//
//   npm run skills:sync      # régénère .agents/skills/<nom>/SKILL.md
//   npm run skills:check     # sort en 1 si une copie est périmée (contrôle de la CI)
//
// Claude Code lit les skills dans .claude/skills/, Codex dans .agents/skills/
// (https://developers.openai.com/codex/skills). La skill complète (références, scripts,
// Grammalecte : plusieurs Mo) reste UNIQUE dans .claude/skills/ ; Codex reçoit seulement le
// SKILL.md, précédé d'une note qui le renvoie vers les fichiers de la skill. Les commandes de la
// skill partent de la racine du dépôt, elles marchent telles quelles pour les deux agents.
// Pas de lien symbolique : Git les récupère mal sous Windows.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const SKILLS = ["nouveau-dossier"]; // dossier-to-obsidian : outil personnel (coffre Obsidian local), non exposé
const check = process.argv.includes("--check");

function render(name) {
  const source = readFileSync(join(root, ".claude", "skills", name, "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
  const m = source.match(/^---\n[\s\S]*?\n---\n/);
  if (!m) throw new Error(`${name}/SKILL.md : en-tête YAML (name, description) introuvable`);
  const note = [
    "",
    `> **Copie générée pour Codex** par \`npm run skills:sync\` — ne pas éditer ici : la source est`,
    `> \`.claude/skills/${name}/SKILL.md\`. Les fichiers de la skill (\`reference/\`, \`scripts/\`, …)`,
    `> sont dans **\`.claude/skills/${name}/\`** : un chemin \`reference/x.md\` ou \`scripts/x.py\` cité`,
    `> ci-dessous se lit \`.claude/skills/${name}/reference/x.md\`. Les « agents » cités`,
    `> (\`verif-claims\`, \`tri-grammalecte\`) sont décrits dans \`.claude/agents/\` : sans sous-agent,`,
    "> appliquer leurs consignes soi-même.",
    "",
  ].join("\n");
  return m[0] + note + source.slice(m[0].length);
}

let stale = 0;
for (const name of SKILLS) {
  const target = join(root, ".agents", "skills", name, "SKILL.md");
  const want = render(name);
  const have = existsSync(target) ? readFileSync(target, "utf8").replace(/\r\n/g, "\n") : null;
  if (have === want) {
    console.log(`✓ .agents/skills/${name}/SKILL.md à jour`);
    continue;
  }
  if (check) {
    console.error(`✗ .agents/skills/${name}/SKILL.md ${have === null ? "absent" : "périmé"} → npm run skills:sync`);
    stale++;
    continue;
  }
  mkdirSync(join(root, ".agents", "skills", name), { recursive: true });
  writeFileSync(target, want);
  console.log(`↻ .agents/skills/${name}/SKILL.md régénéré`);
}
process.exit(stale ? 1 : 0);
