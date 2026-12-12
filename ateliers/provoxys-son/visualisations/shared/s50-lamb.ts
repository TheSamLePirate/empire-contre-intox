// S50 — modèle de l'onde de Lamb d'une explosion (Hunga 2022, Krakatoa 1883).
// Géométrie exacte (grand cercle, célérité constante) ; amplitude et forme d'impulsion RECONSTRUITES :
// aucune mesure n'est affichée. Voir les « Limites » de l'atelier.
import { angDist, CIRC, R_EARTH } from "./s50-geo";
import { rng } from "./hooks";

export type Station = { id: string; name: string; short: string; lat: number; lon: number };
export const STATIONS: readonly Station[] = [
  { id: "noumea", name: "Nouméa", short: "Nouméa", lat: -22.27, lon: 166.45 },
  { id: "sydney", name: "Sydney", short: "Sydney", lat: -33.87, lon: 151.21 },
  { id: "tokyo", name: "Tokyo", short: "Tokyo", lat: 35.68, lon: 139.69 },
  { id: "honolulu", name: "Honolulu", short: "Honolulu", lat: 21.31, lon: -157.86 },
  { id: "lima", name: "Lima", short: "Lima", lat: -12.05, lon: -77.04 },
  { id: "capetown", name: "Le Cap", short: "Le Cap", lat: -33.92, lon: 18.42 },
  { id: "wageningen", name: "Wageningen (Pays-Bas)", short: "Wageningen", lat: 51.981, lon: 5.62 },
  { id: "reykjavik", name: "Reykjavik", short: "Reykjavik", lat: 64.13, lon: -21.9 },
  { id: "glasgow", name: "Glasgow", short: "Glasgow", lat: 55.86, lon: -4.25 },
];

export type EventId = "hunga" | "krakatoa";
export type EventDef = { id: EventId; name: string; lat: number; lon: number; label: string };
export const EVENTS: Record<EventId, EventDef> = {
  hunga: { id: "hunga", name: "Hunga (Tonga), 2022", lat: -20.536, lon: -175.382, label: "Hunga" },
  krakatoa: { id: "krakatoa", name: "Krakatoa, 1883", lat: -6.102, lon: 105.423, label: "Krakatoa" },
};
/** Heure de l'éruption du Hunga : 15 janvier 2022, vers 04 h 15 UTC (KNMI, Assink et al. 2022). */
export const HUNGA_T0_UTC_H = 4.25;
/** Passages observés du Krakatoa au barographe de Glasgow, en heures après l'explosion (Gabrielson 2010). */
export const GLASGOW_1883_H = [11, 25, 48, 59, 84, 94, 121] as const;

/** Passage k (1, 2, 3…) de l'onde en un point situé à l'angle `ang` (rad) de la source : parcours en km. */
export function passagePath(ang: number, k: number): number {
  const d = ang * R_EARTH;
  return k % 2 === 1 ? ((k - 1) / 2) * CIRC + d : (k / 2) * CIRC - d;
}
/** Heure (h après l'explosion) du passage k pour la célérité c (m/s). */
export const passageHours = (ang: number, k: number, c: number) => (passagePath(ang, k) * 1000) / c / 3600;

export const stationAngle = (ev: EventDef, st: Station) => angDist(ev.lat, ev.lon, st.lat, st.lon);

/** Position angulaire (rad, 0..π) du front à la phase u (rad) : il s'étend jusqu'à l'antipode, puis converge. */
export function frontAngle(u: number): number {
  const m = ((u % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return m <= Math.PI ? m : 2 * Math.PI - m;
}

// ---- amplitude et forme (reconstruction)
export const SIGMA_H = 0.5;              // h : crête à creux = 2σ = 1 h
export const K_HPA = 1.45;               // hPa : calé pour que le 1er passage atteigne ≈ 1,5 hPa à Wageningen (≈ 147° de la source)
export const L_ATT_KM = 60000;           // km : décroissance en exp(−trajet/L), ajustée pour que les passages 7 et 8 sortent du bruit
export const NOISE_HPA = 0.05;
export function amplitude(ang: number, k: number): number {
  const s = Math.max(0.25, Math.abs(Math.sin(ang)));     // divergence cylindrique 1/√(sin θ), bornée près de la source et de l'antipode
  return (K_HPA / Math.sqrt(s)) * Math.exp(-passagePath(ang, k) / L_ATT_KM);
}
/** Impulsion de Lamb schématique : surpression, puis dépression (dérivée de gaussienne), crête = 1. */
export function pulse(tauH: number): number {
  const x = tauH / SIGMA_H;
  return -x * Math.exp(0.5 - 0.5 * x * x);
}

export const SPAN_H = 144;               // 6 jours
export const DT_H = 1 / 60;              // pas : 1 minute
export const NS = Math.round(SPAN_H / DT_H) + 1;

export type Series = { raw: Float32Array; hp: Float32Array; lo: number; hi: number; hpMax: number };
/**
 * Barogramme synthétique d'une station : pression de base + marée semi-diurne + variation
 * météo + bruit + impulsions de Lamb. `hp` = signal moins sa moyenne glissante de 3 h.
 */
export function makeSeries(ev: EventDef, st: Station, c: number, seed: number, t0UtcH: number): Series {
  const ang = stationAngle(ev, st);
  const r = rng(seed * 131 + Math.round((st.lat + 90) * 7 + (st.lon + 180)));
  const lat = (st.lat * Math.PI) / 180;
  const raw = new Float32Array(NS);
  const w = [0, 1, 2].map(() => ({ per: 1.2 + 3.4 * r(), ph: 2 * Math.PI * r(), a: (0.4 + 3.6 * Math.abs(Math.sin(lat))) * (0.4 + 0.6 * r()) }));
  const ks = [1, 2, 3, 4, 5, 6, 7, 8];
  const tk = ks.map((k) => passageHours(ang, k, c));
  const ak = ks.map((k) => amplitude(ang, k));
  const noise = (i: number) => { // bruit déterministe indépendant du curseur
    let h = (i * 2654435761 + seed * 40503) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    return ((h >>> 0) / 4294967296 - 0.5) * 2;
  };
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i < NS; i++) {
    const t = i * DT_H;
    const local = (((t0UtcH + t + st.lon / 15) % 24) + 24) % 24;
    let p = 1013.25 + 0.9 * Math.pow(Math.cos(lat), 3) * Math.cos((2 * Math.PI * (local - 10)) / 12);
    for (const q of w) p += q.a * Math.sin((2 * Math.PI * t) / (24 * q.per) + q.ph);
    p += NOISE_HPA * noise(i);
    for (let j = 0; j < 8; j++) { const dt = t - tk[j]!; if (Math.abs(dt) < 4 * SIGMA_H) p += ak[j]! * pulse(dt); }
    raw[i] = p;
    if (p < lo) lo = p; if (p > hi) hi = p;
  }
  // moyenne glissante centrée de 3 h (somme préfixe)
  const pre = new Float64Array(NS + 1);
  for (let i = 0; i < NS; i++) pre[i + 1] = pre[i]! + raw[i]!;
  const half = 90, hp = new Float32Array(NS);
  let hpMax = 0.3;
  for (let i = 0; i < NS; i++) {
    const a = Math.max(0, i - half), b = Math.min(NS - 1, i + half);
    hp[i] = raw[i]! - (pre[b + 1]! - pre[a]!) / (b - a + 1);
    const v = Math.abs(hp[i]!); if (i > half && i < NS - half && v > hpMax) hpMax = v;
  }
  return { raw, hp, lo, hi, hpMax };
}
