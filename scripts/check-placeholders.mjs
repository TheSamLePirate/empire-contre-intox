#!/usr/bin/env node
// Refuse une image provisoire restée dans le site : `npm run placeholders:check` (et la CI).
//
// Sans générateur d'images, un contributeur livre `images_a_generer.md` et copie l'image
// provisoire commune (.claude/skills/nouveau-dossier/assets/image-a-venir.png) sous le nom
// DÉFINITIF de chaque image : le build, qui exige l'image de la carte d'index, passe, et la
// Pull Request peut être relue. Quelqu'un d'autre génère ensuite les vraies images sur la même
// branche. Ce contrôle empêche la fusion tant qu'une copie de l'image provisoire est versionnée.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const PLACEHOLDER = ".claude/skills/nouveau-dossier/assets/image-a-venir.png";
const sha = (path) => createHash("sha256").update(readFileSync(join(root, path))).digest("hex");
const want = sha(PLACEHOLDER);

// Fichiers suivis + nouveaux non ignorés (comme une PR les verra)
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: root })
  .toString()
  .split("\0")
  .filter((f) => /\.(png|jpe?g|webp|avif)$/i.test(f) && f !== PLACEHOLDER);

const hits = [];
for (const f of files) {
  try {
    if (sha(f) === want) hits.push(f);
  } catch {
    // fichier supprimé dans l'arbre de travail : ignoré
  }
}
if (hits.length) {
  console.error(`✗ ${hits.length} image(s) provisoire(s) à remplacer avant la fusion :`);
  for (const h of hits) console.error(`  - ${h}`);
  console.error("  Générer les images décrites dans images_a_generer.md (même nom de fichier), puis pousser sur la branche.");
  process.exit(1);
}
console.log(`✓ aucune image provisoire dans le site (${files.length} images contrôlées)`);
