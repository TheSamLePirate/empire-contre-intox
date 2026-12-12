// Exporte, pour chaque labo de formule, ce qu'il montre réellement (curseurs, situations, résultats chiffrés, phrases) :
// matière des scripts de présentation. Sortie : ../aide/specinfo.json
import { build } from "esbuild";
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const lots = readdirSync(join(here, "shared/fx/specs")).filter((f) => /^b\d+\.ts$/.test(f));
const tmp = mkdtempSync(join(tmpdir(), "fxdump-"));
const entry = join(tmp, "all.ts");
writeFileSync(entry, lots.map((f, i) => `import l${i} from ${JSON.stringify(join(here, "shared/fx/specs", f))};`).join("\n") + `\nexport default Object.assign({}, ${lots.map((_, i) => "l" + i).join(", ")});`);
const out = join(tmp, "all.mjs");
await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error", jsx: "automatic" });
const specs = (await import(pathToFileURL(out).href)).default; rmSync(tmp, { recursive: true, force: true });
const r3 = (x) => (typeof x === "number" ? +x.toPrecision(4) : x);
const info = {};
for (const [id, s] of Object.entries(specs)) {
  const base = Object.fromEntries(s.vars.map((d) => [d.k, d.value]));
  const snap = (v) => { let outs = [], ins = ""; try { outs = s.outs(v).map((o) => `${o.label} = ${typeof o.value === "number" ? r3(o.value) : o.value}${o.unit ? " " + o.unit : ""}`); } catch {} try { ins = s.insight ? s.insight(v) : ""; } catch {} return { resultats: outs, phrase: ins }; };
  info[id] = {
    curseurs: s.vars.map((d) => ({ nom: d.label, unite: d.unit || "", min: r3(d.min), max: r3(d.max), depart: r3(d.value), options: d.options ? d.options.map((o) => o.label) : undefined, echelle_log: !!d.log })),
    situations: (s.presets || []).map((p) => ({ nom: p.label, reglages: Object.fromEntries(Object.entries(p.set).map(([k, v]) => [s.vars.find((d) => d.k === k)?.label || k, r3(v)])), ...snap({ ...base, ...p.set }) })),
    au_depart: snap(base),
    graphiques: [].concat(s.plots).map((p) => p.kind + (p.title ? " : " + p.title : "") + (p.x ? ` (axe x : ${p.x.label}${p.x.unit ? " en " + p.x.unit : ""}${p.x.key ? ", point glissable" : ""})` : "")),
    consigne_du_labo: s.lecture || "", limites: s.limits || "", ecoute: s.listen ? (s.listen.label || "Écouter") + (s.listen.note ? " — " + s.listen.note : "") : "",
  };
}
writeFileSync(join(here, "../aide/specinfo.json"), JSON.stringify(info, null, 1));
console.log(Object.keys(info).length, "labos exportés");
