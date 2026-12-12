import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const tmp = mkdtempSync(join(tmpdir(), "dfz-")); const out = join(tmp, "lot.mjs");
await build({ entryPoints: ["shared/fx/specs/b09.ts"], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error" });
const specs = (await import(pathToFileURL(out).href)).default; rmSync(tmp, { recursive: true, force: true });
let bad = 0;
const mk = (tag) => {
  const stub = new Proxy(function () {}, { get: (_, k) => (k === "width" ? 10 : stub), apply: () => stub });
  return new Proxy({}, {
    get: (_, k) => {
      if (k === "measureText") return (s) => ({ width: String(s).length * 6 });
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop() {} });
      return (...a) => { for (const x of a) if (typeof x === "number" && !Number.isFinite(x)) { bad++; console.log("NaN arg", tag, String(k), a); } };
    },
    set: (_, k, v) => true,
  });
};
for (const [id, s] of Object.entries(specs)) {
  const base = {}; for (const d of s.vars) base[d.k] = d.value;
  const cases = [["départ", base]];
  for (const d of s.vars) { if (d.options) { for (const o of d.options) cases.push([`${d.k}=${o.label}`, { ...base, [d.k]: o.value }]); continue; } cases.push([`${d.k}min`, { ...base, [d.k]: d.min }], [`${d.k}max`, { ...base, [d.k]: d.max }]); }
  for (const p of s.presets ?? []) cases.push([p.label, { ...base, ...p.set }]);
  for (const [n, v] of cases) for (const pl of [].concat(s.plots)) if (pl.kind === "draw") for (const w of [360, 1280]) for (const t of [0, 0.7, 1.9, 3.3, 5.1]) { try { pl.draw(mk(`${id} ${n} ${w}`), w, w / (pl.ar ?? 1.9), v, t); } catch (e) { bad++; console.log("EXC", id, n, w, e.message); } }
}
console.log(bad ? `${bad} problème(s)` : "draws : OK");
