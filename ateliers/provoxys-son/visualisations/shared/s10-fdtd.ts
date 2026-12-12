// S10 — Gradins d'Épidaure : simulation 2D de l'onde sur les rangées de sièges (différences finies, FDTD).
// Pression p et vitesses vx, vy sur grille décalée (schéma de Yee), ρ = c = 1, nombre de Courant 0,7.
// Géométrie : sol plat rigide devant, puis des marches rigides (largeur d, hauteur h) ; marches et grille
// sont alignées (d et h multiples de dx), la géométrie est donc exacte. Source : dérivée de gaussienne
// (sans composante continue), récepteur : une oreille à hauteur d'assise. Bords : éponges absorbantes.
// Trois calculs de même grille et de même durée : « steps » (vraies marches), « smooth » (pente lisse de même
// inclinaison et de même hauteur moyenne) et « free » (aucun obstacle, bords tous absorbants) : leur rapport donne la
// réponse en fréquence du chemin à travers les gradins, en dB par rapport au champ libre.
import { makeWorker } from "./worker";
import { fft } from "./fft";

export type SimMode = "steps" | "smooth" | "free";
export type SimParams = { dx: number; h: number; d: number; nrow: number; srcH: number; srcDist: number; earH: number; c0: number; nsteps: number; snapEvery: number };
export type SimResult = {
  mode: SimMode; pr: Float32Array; dt: number; nx: number; ny: number; X0: number; Y0: number; dec: number;
  frames: Float32Array[]; frameT: number[]; fw: number; fh: number; tDirect: number; dist: number;
  xs: number; ys: number; xr: number; yr: number;
};

/** Corps du worker : AUCUNE référence extérieure. Reçoit {mode, ...SimParams}, renvoie progress puis result. */
export function fdtdBody() {
  self.onmessage = (ev: MessageEvent) => {
    const m = ev.data as { mode: string; dx: number; h: number; d: number; nrow: number; srcH: number; srcDist: number; earH: number; c0: number; nsteps: number; snapEvery: number };
    const { mode, dx, h, d, nrow, srcH, srcDist, earH, c0, nsteps, snapEvery } = m;
    const S = 0.7, dt = (S * dx) / c0;
    const xr = (nrow + 0.5) * d, yr = (nrow + 1) * h + earH, xs = -srcDist, ys = srcH;
    const free = mode === "free";
    const sp = 0.6;                                     // épaisseur de l'éponge (m)
    const dist = Math.hypot(xr - xs, yr - ys), sx = xs, sy = ys, rx = xr, ry = yr;
    let X0 = xs - 0.4 - sp;
    const X1 = xr + 1.3 + sp, Y0 = 0, Y1 = yr + 0.8 + sp;
    // l'origine x = 0 (bord de la première marche) doit tomber sur une frontière de cellule
    X0 = -Math.ceil(-X0 / dx) * dx;
    const nx = Math.ceil((X1 - X0) / dx), ny = Math.ceil((Y1 - Y0) / dx);
    const N = nx * ny;
    const p = new Float32Array(N), vx = new Float32Array((nx + 1) * ny), vy = new Float32Array(nx * (ny + 1));
    const solid = new Uint8Array(N);
    if (!free) {
      for (let j = 0; j < ny; j++) {
        const y = Y0 + (j + 0.5) * dx;
        for (let i = 0; i < nx; i++) {
          const x = X0 + (i + 0.5) * dx;
          let ysurf = 0;
          if (mode === "steps") { if (x >= 0) ysurf = (Math.floor(x / d + 1e-9) + 1) * h; }
          else if (x > -d / 2) ysurf = h * (x / d + 0.5);
          if (y < ysurf) solid[j * nx + i] = 1;
        }
      }
    }
    // faces ouvertes (1) ou fermées (0) : bords extérieurs rigides, faces contre un solide fermées
    const mx = new Float32Array((nx + 1) * ny), my = new Float32Array(nx * (ny + 1));
    for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) mx[j * (nx + 1) + i] = solid[j * nx + i - 1] || solid[j * nx + i] ? 0 : 1;
    for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) my[j * nx + i] = solid[(j - 1) * nx + i] || solid[j * nx + i] ? 0 : 1;
    // largeur utile de chaque rangée : (dernière cellule d'air) + 1 ; le solide occupe la droite des rangées basses
    const iMax = new Int32Array(ny);
    for (let j = 0; j < ny; j++) { let k = nx - 1; while (k >= 0 && solid[j * nx + k]) k--; iMax[j] = k + 1; }
    // éponge : facteur par pas, rampe quadratique
    const ns = Math.ceil(sp / dx);
    const damp = new Float32Array(ns);
    for (let k = 0; k < ns; k++) { const u = (ns - k) / ns; damp[k] = 1 - 0.3 * u * u; }   // k = 0 : bord extérieur
    const sI = Math.round((sx - X0) / dx - 0.5), sJ = Math.round((sy - Y0) / dx - 0.5), rI = Math.round((rx - X0) / dx - 0.5), rJ = Math.round((ry - Y0) / dx - 0.5);
    const sIdx = sJ * nx + sI, rIdx = rJ * nx + rI;
    const pr = new Float32Array(nsteps);
    const sig = 0.00013, t0 = 5 * sig;
    const dec = 3, fw = Math.floor(nx / dec), fh = Math.floor(ny / dec);
    const frames: Float32Array[] = [], frameT: number[] = [];
    const nx1 = nx + 1;
    for (let n = 0; n < nsteps; n++) {
      // balayage fusionné par rangée : vx(j), vy(j+1) à partir de p ancien, puis p(j) ; seules les cellules d'air comptent
      for (let j = 0; j < ny; j++) {
        const o = j * nx1, po = j * nx, im = iMax[j]!, pn = (j + 1) * nx;
        for (let i = 1; i < im; i++) vx[o + i] = (vx[o + i]! - S * (p[po + i]! - p[po + i - 1]!)) * mx[o + i]!;
        if (j + 1 < ny) for (let i = 0; i < im; i++) vy[pn + i] = (vy[pn + i]! - S * (p[pn + i]! - p[po + i]!)) * my[pn + i]!;
        for (let i = 0; i < im; i++) p[po + i] = p[po + i]! - S * (vx[o + i + 1]! - vx[o + i]! + vy[pn + i]! - vy[po + i]!);
      }
      const t = n * dt - t0;
      p[sIdx] = p[sIdx]! + (-t / (sig * sig)) * Math.exp((-t * t) / (2 * sig * sig)) * sig * 40;
      // éponges : gauche, droite, haut (et bas en champ libre)
      for (let k = 0; k < ns; k++) {
        const f = damp[k]!;
        for (let j = 0; j < ny; j++) {
          const a = j * nx + k;
          p[a] = p[a]! * f; vx[j * nx1 + k] = vx[j * nx1 + k]! * f;
          if (iMax[j]! > nx - 1 - k) { const b = j * nx + (nx - 1 - k); p[b] = p[b]! * f; vx[j * nx1 + nx - k] = vx[j * nx1 + nx - k]! * f; }
        }
        const jt = ny - 1 - k;
        for (let i = 0; i < nx; i++) { const a = jt * nx + i; p[a] = p[a]! * f; vy[a] = vy[a]! * f; if (free) { const c2 = k * nx + i; p[c2] = p[c2]! * f; vy[c2] = vy[c2]! * f; } }
      }
      pr[n] = p[rIdx]!;
      if (snapEvery > 0 && n % snapEvery === 0) {
        const fr = new Float32Array(fw * fh);
        for (let J = 0; J < fh; J++) for (let I = 0; I < fw; I++) {
          let s = 0; for (let b = 0; b < dec; b++) for (let a = 0; a < dec; a++) s += p[(J * dec + b) * nx + I * dec + a]!;
          fr[J * fw + I] = s / (dec * dec);
        }
        frames.push(fr); frameT.push(n * dt);
      }
      if (n % 150 === 0) (self as unknown as Worker).postMessage({ type: "progress", frac: n / nsteps });
    }
    const transfer = [pr.buffer, ...frames.map((f) => f.buffer)] as ArrayBuffer[];
    (self as unknown as Worker).postMessage({ type: "result", mode, pr, dt, nx, ny, X0, Y0, dec, frames, frameT, fw, fh, tDirect: dist / c0 + t0, dist, xs: sx, ys: sy, xr: rx, yr: ry }, transfer);
  };
}

export type SimHandle = { promise: Promise<SimResult>; cancel: () => void };
export function simulate(mode: SimMode, prm: SimParams, onProgress?: (f: number) => void): SimHandle {
  const w = makeWorker(fdtdBody);
  let done = false;
  const promise = new Promise<SimResult>((res, rej) => {
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === "progress") onProgress?.(m.frac);
      else if (m.type === "result") { done = true; w.terminate(); res(m as SimResult); }
    };
    w.onerror = (e) => { done = true; w.terminate(); rej(new Error(e.message)); };
    w.postMessage({ mode, ...prm });
  });
  return { promise, cancel: () => { if (!done) { done = true; w.terminate(); } } };
}

// ------------------------------------------------------------------ analyse spectrale

export const F_LO = 80, F_HI = 2200, NG = 96;
export const gridF = (i: number) => F_LO * Math.pow(F_HI / F_LO, i / (NG - 1));

/** Spectre de puissance d'un enregistrement du récepteur (taper sur les derniers 20 %), FFT zéro-complétée. */
function powerSpectrum(pr: Float32Array, nfft: number): Float64Array {
  const re = new Float64Array(nfft), im = new Float64Array(nfft), n = pr.length, k0 = Math.floor(n * 0.8);
  for (let i = 0; i < n; i++) re[i] = pr[i]! * (i < k0 ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (i - k0)) / (n - k0)));
  fft(re, im);
  const P = new Float64Array(nfft / 2);
  for (let k = 0; k < nfft / 2; k++) P[k] = re[k]! * re[k]! + im[k]! * im[k]!;
  return P;
}
/** Rapport en dB (puissance moyenne par bande de 1/6 d'octave) d'un enregistrement sur le champ libre. */
export function ratioDb(prA: Float32Array, prFree: Float32Array, dt: number): Float32Array {
  const nfft = 16384, PA = powerSpectrum(prA, nfft), PF = powerSpectrum(prFree, nfft), df = 1 / (dt * nfft);
  const out = new Float32Array(NG);
  for (let i = 0; i < NG; i++) {
    const f = gridF(i), lo = f / Math.pow(2, 1 / 12), hi = f * Math.pow(2, 1 / 12);
    const k0 = Math.max(1, Math.floor(lo / df)), k1 = Math.max(k0 + 1, Math.ceil(hi / df));
    let a = 0, b = 0; for (let k = k0; k <= k1; k++) { a += PA[k]!; b += PF[k]!; }
    out[i] = 10 * Math.log10((a + 1e-30) / (b + 1e-30));
  }
  return out;
}
/** Interpolation (dB) sur la grille, prolongée à plat en dehors. */
export function dbAt(curve: Float32Array, f: number): number {
  if (f <= F_LO) return curve[0]!;
  if (f >= F_HI) return curve[NG - 1]!;
  const x = (Math.log(f / F_LO) / Math.log(F_HI / F_LO)) * (NG - 1), i = Math.floor(x), t = x - i;
  return curve[i]! * (1 - t) + curve[i + 1]! * t;
}
/** Réponse impulsionnelle à phase nulle (symétrique) de N points pour une courbe en dB. */
export function firFromDb(curve: Float32Array, rate: number, N = 1024): Float32Array {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let k = 0; k <= N / 2; k++) {
    const f = (k * rate) / N, g = Math.pow(10, dbAt(curve, Math.max(f, F_LO)) / 20);
    re[k] = g; if (k > 0 && k < N / 2) re[N - k] = g;
  }
  fft(re, im);
  const out = new Float32Array(N);
  for (let n = 0; n < N; n++) { const m = (n + N / 2) % N, w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (n + 0.5)) / N); out[n] = (re[m]! / N) * w; }
  return out;
}
/** Moyenne (en dB, pondérée en puissance) de la courbe entre deux fréquences. */
export function bandMeanDb(curve: Float32Array, f0: number, f1: number): number {
  let s = 0, n = 0;
  for (let i = 0; i < NG; i++) { const f = gridF(i); if (f >= f0 && f <= f1) { s += Math.pow(10, curve[i]! / 10); n++; } }
  return n ? 10 * Math.log10(s / n) : 0;
}
