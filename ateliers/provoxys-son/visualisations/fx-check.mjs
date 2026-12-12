// Contrôle hors navigateur d'un lot de labos de formule : évalue chaque spec aux valeurs de départ,
// aux bornes de chaque curseur, et dans chaque situation prédéfinie ; signale exceptions, NaN, textes vides,
// valeurs hors bornes, et imprime les résultats de départ pour que vous vérifiiez les ordres de grandeur.
//   node fx-check.mjs b05            (lot shared/fx/specs/b05.ts)      node fx-check.mjs b05 FX012   (une seule spec)
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const lot = process.argv[2], only = process.argv[3];
if (!lot) { console.error("usage : node fx-check.mjs <lot> [FXnnn]"); process.exit(2); }
const tmp = mkdtempSync(join(tmpdir(), "fxchk-"));
const out = join(tmp, "lot.mjs");
await build({ entryPoints: [join(here, "shared/fx/specs", lot + ".ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error", jsx: "automatic" });
const specs = (await import(pathToFileURL(out).href)).default;
rmSync(tmp, { recursive: true, force: true });

let bad = 0, warn = 0;
const P = (id, kind, msg) => { (kind === "ERR" ? bad++ : warn++); console.log(`  ${kind} ${id} ${msg}`); };
const num = (x) => typeof x === "number" && Number.isFinite(x);
const fmt = (x) => (typeof x === "number" ? (Math.abs(x) >= 1e5 || (Math.abs(x) < 1e-3 && x !== 0) ? x.toExponential(3) : String(+x.toPrecision(4))) : String(x));

for (const [id, s] of Object.entries(specs)) {
  if (only && id !== only) continue;
  console.log(`\n${id} — ${s.vars.length} grandeurs, ${[].concat(s.plots).map((p) => p.kind).join("+")}${s.listen ? " + écoute" : ""}${s.presets ? ` + ${s.presets.length} situations` : ""}`);
  const keys = new Set();
  const base = {};
  for (const d of s.vars) {
    if (keys.has(d.k)) P(id, "ERR", `clé « ${d.k} » en double`); keys.add(d.k);
    if (!(d.min < d.max)) P(id, "ERR", `${d.k} : min ≥ max`);
    if (!(d.value >= d.min && d.value <= d.max)) P(id, "ERR", `${d.k} : valeur de départ ${d.value} hors de [${d.min} ; ${d.max}]`);
    if (d.log && !(d.min > 0)) P(id, "ERR", `${d.k} : échelle log avec min ≤ 0`);
    if (d.options && !d.options.some((o) => o.value === d.value)) P(id, "ERR", `${d.k} : valeur de départ absente des options`);
    base[d.k] = d.value;
  }
  const cases = [["départ", { ...base }]];
  for (const d of s.vars) { if (d.options) { for (const o of d.options) cases.push([`${d.k}=${o.label}`, { ...base, [d.k]: o.value }]); continue; } cases.push([`${d.k}=min`, { ...base, [d.k]: d.min }], [`${d.k}=max`, { ...base, [d.k]: d.max }]); }
  for (const p of s.presets ?? []) { for (const k of Object.keys(p.set)) if (!keys.has(k)) P(id, "ERR", `situation « ${p.label} » : clé inconnue ${k}`); cases.push([`situation « ${p.label} »`, { ...base, ...p.set }]); }
  for (const [name, v] of cases) {
    const tag = `[${name}]`;
    let outs = [];
    try { outs = s.outs(v); } catch (e) { P(id, "ERR", `${tag} outs : ${e.message}`); continue; }
    for (const o of outs) if (typeof o.value === "number" && !num(o.value)) P(id, "ERR", `${tag} résultat « ${o.label} » non fini (${o.value})`);
    if (name === "départ") console.log("  résultats : " + outs.map((o) => `${o.label} = ${fmt(o.value)}${o.unit ? " " + o.unit : ""}`).join(" · "));
    if (s.insight) { try { const t = s.insight(v); if (!t || /NaN|undefined|Infinity/.test(t)) P(id, "ERR", `${tag} insight invalide : « ${t} »`); else if (name === "départ") console.log(`  insight : ${t}`); } catch (e) { P(id, "ERR", `${tag} insight : ${e.message}`); } } else if (name === "départ") P(id, "WARN", "pas d'insight");
    if (s.sub) { try { const t = s.sub(v); if (!t || /NaN|undefined|Infinity/.test(t)) P(id, "ERR", `${tag} sub invalide : « ${t} »`); else if (name === "départ") console.log(`  sub : ${t}`); } catch (e) { P(id, "ERR", `${tag} sub : ${e.message}`); } }
    if (s.listen) { try { const ps = s.listen.parts(v); if (!ps.length || ps.some((q) => !num(q.f) || !num(q.a))) P(id, "ERR", `${tag} écoute : partiels invalides`); } catch (e) { P(id, "ERR", `${tag} écoute : ${e.message}`); } }
    for (const [pi, p] of [].concat(s.plots).entries()) {
      try {
        if (p.kind === "curve") {
          const ss = p.series(v); const lo = typeof p.x.min === "function" ? p.x.min(v) : p.x.min ?? 0, hi = typeof p.x.max === "function" ? p.x.max(v) : p.x.max ?? 1;
          if (!(hi > lo)) P(id, "ERR", `${tag} courbe ${pi} : axe x vide [${lo} ; ${hi}]`);
          ss.forEach((q) => { if (q.f) { let n = 0, tot = 0; for (let i = 0; i <= 80; i++) { const x = p.x.log ? lo * Math.pow(hi / lo, i / 80) : lo + (hi - lo) * i / 80; const y = q.f(x); tot++; if (!num(y)) n++; } if (n === tot) P(id, "ERR", `${tag} série « ${q.name} » : aucune valeur finie`); else if (n > tot * 0.25 && name === "départ") P(id, "WARN", `${tag} série « ${q.name} » : ${n}/${tot} valeurs non finies`); } else if (!q.pts?.length) P(id, "ERR", `${tag} série « ${q.name} » sans f ni pts`); });
          if (p.x.key && !keys.has(p.x.key)) P(id, "ERR", `courbe ${pi} : x.key « ${p.x.key} » n'est pas une grandeur`);
        } else if (p.kind === "bars") {
          const l = p.labels(v), y = p.values(v); if (l.length !== y.length) P(id, "ERR", `${tag} barres : ${l.length} étiquettes pour ${y.length} valeurs`); if (y.some((q) => !num(q))) P(id, "ERR", `${tag} barres : valeur non finie`);
        } else if (p.kind === "heat") {
          const xl = typeof p.x.min === "function" ? p.x.min(v) : p.x.min ?? 0, xh = typeof p.x.max === "function" ? p.x.max(v) : p.x.max ?? 1, yl = typeof p.y.min === "function" ? p.y.min(v) : p.y.min ?? 0, yh = typeof p.y.max === "function" ? p.y.max(v) : p.y.max ?? 1;
          let n = 0, tot = 0; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { tot++; const z = p.z(xl + (xh - xl) * (i + .5) / 10, yl + (yh - yl) * (j + .5) / 10, v); if (!num(z)) n++; } if (n === tot) P(id, "ERR", `${tag} carte : aucune valeur finie`);
          if (p.x.key && !keys.has(p.x.key)) P(id, "ERR", `carte : x.key « ${p.x.key} » inconnue`); if (p.y.key && !keys.has(p.y.key)) P(id, "ERR", `carte : y.key « ${p.y.key} » inconnue`);
        }
      } catch (e) { P(id, "ERR", `${tag} tracé ${pi} : ${e.message}`); }
    }
  }
  if (!s.insight) P(id, "WARN", "insight manquant"); if (!s.lecture) P(id, "WARN", "lecture manquante"); if (!s.limits) P(id, "WARN", "limits manquant"); if (!s.presets?.length) P(id, "WARN", "aucune situation prédéfinie");
}
console.log(`\n${bad} erreur(s), ${warn} avertissement(s)`);
process.exit(bad ? 1 : 0);
