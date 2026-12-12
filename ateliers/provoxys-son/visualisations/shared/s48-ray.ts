// S48 — lancer de rayons dans un profil de célérité c(z) (milieu stratifié, rayons plans).
// Équations des rayons : dx/ds = cos θ, dz/ds = sin θ, dθ/ds = −(c′/c) cos θ (θ > 0 vers le bas), dt = ds/c.
// Intégration au point milieu, puis θ est recalé sur l'invariant de Snell cos θ / c = const (pas de dérive).
// Réflexion parfaite à la surface et au fond : les rayons réfléchis sont COMPTÉS, pas atténués.

/** Équation à neuf termes de Mackenzie (1981) : T en °C, S en ‰, D en m → c en m/s. */
export function mackenzie(T: number, S: number, D: number): number {
  return 1448.96 + 4.591 * T - 5.304e-2 * T * T + 2.374e-4 * T * T * T + 1.34 * (S - 35)
    + 1.63e-2 * D + 1.675e-7 * D * D - 1.025e-2 * T * (S - 35) - 7.139e-13 * T * D * D * D;
}

export type PresetId = "mid" | "tropic" | "polar" | "munk";
type Table = { name: string; z: number[]; T: number[]; S: number };
export const TABLES: Record<Exclude<PresetId, "munk">, Table> = {
  // profil schématique du dossier (latitude moyenne, S = 35 ‰)
  mid: { name: "Latitude moyenne", z: [0, 200, 500, 1000, 2000, 4000, 6000], T: [20, 15, 8, 4, 3, 2, 2], S: 35 },
  tropic: { name: "Tropiques", z: [0, 100, 200, 500, 1000, 2000, 4000, 6000], T: [28, 26, 18, 9, 4.5, 3, 2, 2], S: 35 },
  polar: { name: "Arctique", z: [0, 100, 200, 400, 800, 1500, 3000, 6000], T: [-1.5, -1.2, 0, 0.8, 0.6, 0, -0.4, -0.5], S: 34 },
};
export const DZ = 2;                 // m, pas de la grille de célérité

export type Profile = {
  H: number; n: number; c: Float32Array;
  zAxis: number; cAxis: number; cSurf: number; cBot: number; cMax: number; tMin: number;
  /** angle limite du guide depuis l'axe : arccos(c_axe / min(c_surface, c_fond)) */
  thLim: number;
};

/** Profil : températures de la table décalées en surface (Ts), S en ‰, fond à H m. Célérité linéaire entre nœuds. */
export function buildProfile(id: PresetId, Ts: number, S: number, H: number): Profile {
  const n = Math.floor(H / DZ) + 2;
  const c = new Float32Array(n);
  let tMin = 99;
  if (id === "munk") {
    for (let i = 0; i < n; i++) { const eta = (2 * (i * DZ - 1300)) / 1300; c[i] = 1492 * (1 + 0.00737 * (eta - 1 + Math.exp(-eta))); }
  } else {
    const tb = TABLES[id];
    const zs: number[] = [], cs: number[] = [];
    for (let k = 0; k < tb.z.length; k++) {
      const z = tb.z[k]!;
      const T = tb.T[k]! + (Ts - tb.T[0]!) * Math.exp(-z / 400);
      if (T < tMin) tMin = T;
      zs.push(z); cs.push(mackenzie(T, S, z));
    }
    let k = 0;
    for (let i = 0; i < n; i++) {
      const z = i * DZ;
      while (k < zs.length - 2 && z > zs[k + 1]!) k++;
      const u = (z - zs[k]!) / (zs[k + 1]! - zs[k]!);
      c[i] = cs[k]! + (cs[k + 1]! - cs[k]!) * u;
    }
  }
  let iMin = 0, cMax = 0;
  for (let i = 0; i < n; i++) { if (c[i]! < c[iMin]!) iMin = i; if (c[i]! > cMax) cMax = c[i]!; }
  const cSurf = c[0]!, cBot = c[Math.min(n - 1, Math.round(H / DZ))]!;
  const cAxis = c[iMin]!;
  const thLim = Math.acos(Math.min(1, cAxis / Math.min(cSurf, cBot)));
  return { H, n, c, zAxis: iMin * DZ, cAxis, cSurf, cBot, cMax, tMin, thLim };
}

const CAP = 160000;
const SX = new Float32Array(CAP), SZ = new Float32Array(CAP), ST = new Float32Array(CAP), SH = new Int16Array(CAP);

export type TraceInfo = { n: number; surf: number; bot: number; trapped: boolean; vUp: number[]; vDn: number[]; t: number };

/** Trace un rayon depuis la profondeur zs, avec l'angle th0 (rad, > 0 vers le bas), jusqu'à x = xmax (m). Résultat dans SX/SZ/ST. */
export function trace(P: Profile, zs: number, th0: number, xmax: number, ds: number): TraceInfo {
  const c = P.c, H = P.H, inv = 1 / DZ, nmax = P.n - 2;
  const cAt = (z: number) => { const q = Math.max(0, Math.min(H, z)) * inv; const i = Math.min(nmax, q | 0); return c[i]! + (c[i + 1]! - c[i]!) * (q - i); };
  const gAt = (z: number) => { const q = Math.max(0, Math.min(H, z)) * inv; const i = Math.min(nmax, q | 0); return (c[i + 1]! - c[i]!) * inv; };
  let x = 0, z = Math.max(0, Math.min(H, zs)), th = th0, t = 0, surf = 0, bot = 0, n = 0;
  const xi = Math.cos(th0) / cAt(z);
  const vUp: number[] = [], vDn: number[] = [];
  let prevS = Math.sin(th0) >= 0 ? 1 : -1;
  SX[0] = 0; SZ[0] = z; ST[0] = 0; SH[0] = 0; n = 1;
  while (x < xmax && n < CAP - 1) {
    const c0 = cAt(z), g0 = gAt(z);
    const zm = z + 0.5 * ds * Math.sin(th), thm = th - 0.5 * ds * (g0 / c0) * Math.cos(th);
    const cm = cAt(zm), gm = gAt(zm);
    z += ds * Math.sin(thm); x += ds * Math.cos(thm); t += ds / cm;
    let thN = th - ds * (gm / cm) * Math.cos(thm);
    let sg = Math.sin(thN) >= 0 ? 1 : -1;
    if (z < 0) { z = -z; thN = -thN; sg = -sg; surf++; }
    else if (z > H) { z = 2 * H - z; thN = -thN; sg = -sg; bot++; }
    const cs = xi * cAt(z);
    th = cs < 1 ? sg * Math.acos(cs) : sg * 1e-4;
    if (sg !== prevS) { (sg > 0 ? vUp : vDn).push(x); prevS = sg; }
    SX[n] = x; SZ[n] = z; ST[n] = t; SH[n] = surf + bot; n++;
  }
  return { n, surf, bot, trapped: surf + bot === 0, vUp, vDn, t };
}
export const scratch = { x: SX, z: SZ, t: ST, h: SH };

export const stepFor = (xmax: number) => Math.max(25, Math.min(300, xmax / 2000));

/** Carte de passage des rayons : nombre d'entrées de rayons dans chaque cellule (nx × nz). */
export function heatMap(P: Profile, zs: number, thMax: number, nRays: number, xmax: number, nx: number, nz: number): Uint16Array {
  const h = new Uint16Array(nx * nz), ds = stepFor(xmax);
  const cw = xmax / nx, ch = P.H / nz;
  for (let r = 0; r < nRays; r++) {
    const th0 = nRays === 1 ? 0 : -thMax + (2 * thMax * r) / (nRays - 1);
    const tr = trace(P, zs, th0, xmax, ds);
    let last = -1;
    for (let s = 1; s < tr.n; s++) {
      const x0 = SX[s - 1]!, z0 = SZ[s - 1]!, x1 = SX[s]!, z1 = SZ[s]!;
      const k = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0) / cw, Math.abs(z1 - z0) / ch)));
      for (let j = 1; j <= k; j++) {
        const u = j / k, cx = Math.min(nx - 1, ((x0 + (x1 - x0) * u) / cw) | 0), cz = Math.max(0, Math.min(nz - 1, ((z0 + (z1 - z0) * u) / ch) | 0));
        const id = cz * nx + cx;
        if (id !== last) { last = id; if (h[id]! < 65535) h[id]!++; }
      }
    }
  }
  return h;
}

export type Arrival = { th: number; t: number; trapped: boolean; surf: number; bot: number };
type Cross = { x: number; t: number; hits: number };
function crossings(tr: TraceInfo, zr: number): Cross[] {
  const out: Cross[] = [];
  for (let s = 1; s < tr.n; s++) {
    const a = SZ[s - 1]! - zr, b = SZ[s]! - zr;
    if (a * b < 0 || (b === 0 && a !== 0)) {
      const u = a / (a - b);
      out.push({ x: SX[s - 1]! + (SX[s]! - SX[s - 1]!) * u, t: ST[s - 1]! + (ST[s]! - ST[s - 1]!) * u, hits: SH[s]! });
    }
  }
  return out;
}

/**
 * Rayons propres vers un hydrophone (xr, zr) : un balayage fin des angles, puis bissection entre deux angles
 * voisins qui encadrent xr pour le même passage à la profondeur zr. Triés par temps d'arrivée.
 */
export function eigenrays(P: Profile, zs: number, thMax: number, xr: number, zr: number, xmax: number): Arrival[] {
  const nA = 361, ds = stepFor(xmax);
  const xs: number[][] = [], ts: number[][] = [];
  const angs: number[] = [];
  for (let r = 0; r < nA; r++) {
    const th0 = -thMax + (2 * thMax * r) / (nA - 1);
    const tr = trace(P, zs, th0, xr * 1.02 + ds * 2, ds);
    const cr = crossings(tr, zr);
    angs.push(th0); xs.push(cr.map((q) => q.x)); ts.push(cr.map((q) => q.t));
  }
  const res: Arrival[] = [];
  const evalAt = (th0: number, k: number) => {
    const tr = trace(P, zs, th0, xr * 1.02 + ds * 2, ds);
    const cr = crossings(tr, zr);
    return cr[k] ? { x: cr[k]!.x, t: cr[k]!.t, hits: cr[k]!.hits, surf: tr.surf, bot: tr.bot } : null;
  };
  for (let r = 0; r < nA - 1; r++) {
    const a = xs[r]!, b = xs[r + 1]!, m = Math.min(a.length, b.length);
    for (let k = 0; k < m; k++) {
      const fa = a[k]! - xr, fb = b[k]! - xr;
      if (fa * fb >= 0 || Math.abs(fa) > 50000 || Math.abs(fb) > 50000) continue;
      let lo = angs[r]!, hi = angs[r + 1]!, flo = fa, out = null as ReturnType<typeof evalAt>;
      for (let it = 0; it < 14; it++) {
        const mid = 0.5 * (lo + hi), e = evalAt(mid, k);
        if (!e) break;
        out = e;
        const f = e.x - xr;
        if (f * flo > 0) { lo = mid; flo = f; } else hi = mid;
      }
      if (out) {
        const th = 0.5 * (lo + hi);
        const e = evalAt(th, k) ?? out;
        // hits au passage : rayon piégé s'il n'a encore touché ni la surface ni le fond
        res.push({ th, t: e.t, trapped: e.hits === 0, surf: e.surf, bot: e.bot });
      }
    }
  }
  res.sort((p, q) => p.t - q.t);
  return res;
}

/** Perte d'absorption de l'eau de mer (Thorp), dB/km, f en Hz. */
export function thorp(fHz: number): number {
  const f2 = (fHz / 1000) ** 2;
  return (0.11 * f2) / (1 + f2) + (44 * f2) / (4100 + f2) + 2.75e-4 * f2 + 0.003;
}
