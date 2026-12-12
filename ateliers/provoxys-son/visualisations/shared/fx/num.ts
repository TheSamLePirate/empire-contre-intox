import { fmt } from "../colors";

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export const sup = (n: number) => String(n).replace(/[-0-9]/g, (c) => SUP[c] ?? c);

/** Nombre à `sig` chiffres significatifs, virgule décimale, notation scientifique hors [10⁻³ ; 10⁶[. */
export function nsig(x: number, sig = 3): string {
  if (!Number.isFinite(x)) return x > 0 ? "∞" : x < 0 ? "−∞" : "—";
  if (x === 0) return "0";
  const a = Math.abs(x), neg = x < 0 ? "−" : "";
  if (a >= 1e6 || a < 1e-3) {
    const e = Math.floor(Math.log10(a));
    let m = a / Math.pow(10, e);
    if (+m.toPrecision(sig) >= 10) { m /= 10; return `${neg}${fmt(+m.toPrecision(sig), sig - 1)}×10${sup(e + 1)}`; }
    return `${neg}${fmt(+m.toPrecision(sig), sig - 1)}×10${sup(e)}`;
  }
  const d = Math.max(0, sig - 1 - Math.floor(Math.log10(a)));
  return neg + fmt(+a.toPrecision(sig), Math.min(d, 8));
}

/** Même nombre en TeX : virgule décimale « 1{,}5 », puissances « \times10^{3} ». À utiliser dans `sub`. */
export function tn(x: number, sig = 3): string {
  if (!Number.isFinite(x)) return x > 0 ? "\\infty" : x < 0 ? "-\\infty" : "\\text{—}";
  if (x === 0) return "0";
  const a = Math.abs(x), neg = x < 0 ? "-" : "";
  const dec = (s: string) => s.replace(".", "{,}");
  if (a >= 1e6 || a < 1e-3) {
    let e = Math.floor(Math.log10(a)), m = a / Math.pow(10, e);
    if (+m.toPrecision(sig) >= 10) { m /= 10; e += 1; }
    return `${neg}${dec(String(+m.toPrecision(sig)))}\\times10^{${e}}`;
  }
  const d = Math.max(0, sig - 1 - Math.floor(Math.log10(a)));
  return neg + dec((+a.toPrecision(sig)).toFixed(Math.min(d, 8)).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""));
}

/** Valeur d'un curseur, avec son unité si elle existe. */
export function fmtVar(x: number, digits = 3): string { return nsig(x, digits); }

/** Étiquette d'axe compacte : 10 k, 2,5, 10⁻³… */
export function tickLabel(x: number): string {
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a < 1e-3 || a >= 1e9) { const e = Math.round(Math.log10(a)); if (Math.abs(a / Math.pow(10, e) - 1) < 1e-9) return `${x < 0 ? "−" : ""}10${sup(e)}`; }
  if (a >= 1e4 && a < 1e6) return `${nsig(x / 1e3, 3)} k`;
  if (a >= 1e6 && a < 1e9) return `${nsig(x / 1e6, 3)} M`;
  return nsig(x, 3);
}
