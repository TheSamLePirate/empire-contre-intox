// S56 — La règle des fréquences (remplace le schéma V02).
// Un seul axe logarithmique de 0,01 Hz à 1 GHz ; bandes infra / audible / ultra aux frontières
// FLOUES (repères statistiques) ; calques de repères tirés du texte du dossier ; un curseur qui lit
// la période et la longueur d'onde λ = c / f dans l'air (343 m/s) et dans l'eau (1 500 m/s).
// Écoute : seulement dans l'audible (le bouton se grise ailleurs).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Toggle, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { tone, type Tone } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { useMidi, midiToHz } from "../shared/midi";
import type { VizProps } from "../shared/types";

const C_AIR = 343, C_EAU = 1500;
const F_MIN = 0.01, F_MAX = 1e9;
const DEC = Math.log10(F_MAX / F_MIN); // 11 décades

type LayerId = "vivant" | "musique" | "machines" | "espace";
type Item = { layer: LayerId; label: string; lo: number; hi?: number; note: string; notSound?: boolean };

const LAYERS: { id: LayerId; label: string; color: string }[] = [
  { id: "vivant", label: "Vivant", color: C.phos },
  { id: "musique", label: "Musique et voix", color: C.goldB },
  { id: "machines", label: "Machines et médecine", color: C.parch },
  { id: "espace", label: "Terre et espace", color: C.muted },
];

// Repères : valeurs du texte du dossier (script-live-son.md) et de sa vérification.
const ITEMS: Item[] = [
  { layer: "vivant", label: "Baleine bleue, rorqual commun", lo: 10, hi: 40, note: "appels de 10 à 40 Hz, sous l'eau ; portée de centaines à milliers de kilomètres par le canal SOFAR." },
  { layer: "vivant", label: "Éléphant : appel lointain", lo: 14, hi: 35, note: "appel longue distance vers 14–35 Hz, porté par l'air et par le sol." },
  { layer: "vivant", label: "Éléphant : audition", lo: 16, hi: 12000, note: "bande de sensibilité indicative ~16 Hz – 12 kHz (Heffner & Heffner)." },
  { layer: "vivant", label: "Pigeon : audition", lo: 0.05, hi: 6000, note: "~0,05 Hz – 6 kHz : infrason détecté en laboratoire (Kreithen & Quine 1979) ; usage en navigation débattu." },
  { layer: "vivant", label: "Humain jeune : audition", lo: 20, hi: 20000, note: "~20 Hz – 20 kHz, maximum de sensibilité vers 2–5 kHz ; la borne haute baisse avec l'âge." },
  { layer: "vivant", label: "Oiseaux chanteurs", lo: 1000, hi: 8000, note: "registre typique 1–8 kHz, la bande où la forêt transmet le mieux." },
  { layer: "vivant", label: "Chien : audition", lo: 65, hi: 45000, note: "~65 Hz – 45 kHz : d'où le sifflet de Galton (1876)." },
  { layer: "vivant", label: "Souris : audition", lo: 2000, hi: 85000, note: "~2 – 85 kHz : quasi sourde aux graves humains." },
  { layer: "vivant", label: "Mites : oreilles", lo: 20000, hi: 50000, note: "oreilles souvent accordées sur 20–50 kHz, la bande des chauves-souris insectivores." },
  { layer: "vivant", label: "Murin (Myotis) : cri FM", lo: 40000, hi: 100000, note: "balayage descendant d'environ une octave, ~80 → 40 kHz (100 → 50 kHz chez Griffin 1960)." },
  { layer: "vivant", label: "Grand rhinolophe : porteuse", lo: 83000, note: "porteuse quasi constante ~83 kHz, fovéa acoustique et compensation Doppler." },
  { layer: "vivant", label: "Grand dauphin : audition", lo: 75, hi: 150000, note: "~75–150 Hz jusqu'à ~150 kHz, sous l'eau (hors série Heffner)." },
  { layer: "musique", label: "Orgue, jeu de 32 pieds", lo: 16, note: "le tuyau le plus grave d'un jeu de 32 pieds descend vers 16 Hz ; de rares jeux de 64 pieds vers 8 Hz." },
  { layer: "musique", label: "Sub-bass de concert", lo: 20, hi: 70, note: "le « drop » tient typiquement dans 20–70 Hz : du grave audible, rarement de l'infrason vrai." },
  { layer: "musique", label: "Piano (88 touches)", lo: 27.5, hi: 4186, note: "fondamentales de 27,5 Hz à 4,19 kHz ; les partiels montent bien au-delà." },
  { layer: "musique", label: "Voix : f₀ homme", lo: 90, hi: 155, note: "fréquence fondamentale typique d'un homme adulte ~90–155 Hz (distribution, pas un mur)." },
  { layer: "musique", label: "Voix : f₀ femme", lo: 165, hi: 255, note: "fréquence fondamentale typique d'une femme adulte ~165–255 Hz." },
  { layer: "musique", label: "Téléphone historique", lo: 300, hi: 3400, note: "bande ~300–3 400 Hz ; la parole réelle déborde cette bande." },
  { layer: "musique", label: "la3 du diapason", lo: 440, note: "la3 = 440 Hz (A4 en notation internationale)." },
  { layer: "musique", label: "Formant du chanteur", lo: 2500, hi: 3000, note: "bosse vers 2,5–3 kHz qui passe au-dessus de l'orchestre, là où l'oreille est la plus sensible." },
  { layer: "machines", label: "Nettoyage, soudure, télémétrie", lo: 20000, hi: 100000, note: "20–100 kHz : bacs de nettoyage, soudure des plastiques, télémétrie courte dans l'air." },
  { layer: "machines", label: "Échographie : abdomen, cœur", lo: 1e6, hi: 5e6, note: "~1–5 MHz : obstétrique, abdomen, cœur — compromis portée / résolution (3 MHz pour le fœtus)." },
  { layer: "machines", label: "Échographie superficielle", lo: 7e6, hi: 18e6, note: "~7–18 MHz : thyroïde, sein, tendons, pédiatrie (12 MHz pour un tendon)." },
  { layer: "machines", label: "Œil, peau, microscopie acoustique", lo: 20e6, hi: 100e6, note: "dizaines de MHz : l'image s'affine, la portée tombe à quelques millimètres." },
  { layer: "espace", label: "Hunga Tonga 2022 : infrasons", lo: 0.01, hi: 2, note: "infrasons enregistrés par le réseau IMS au-dessus de 0,01 Hz ; l'onde de Lamb principale (période ~20–30 min) est à gauche de l'axe." },
  { layer: "espace", label: "Microbaroms (houle)", lo: 0.2, note: "~0,2 Hz : l'agitation permanente des océans, fond infrasonore de la planète." },
  { layer: "espace", label: "Résonances de Schumann", lo: 7.8, notSound: true, note: "~7,8 Hz, mais c'est un champ électromagnétique dans la cavité Terre–ionosphère : pas une onde de pression." },
  { layer: "espace", label: "Voyager : plasma, héliosphère", lo: 300, hi: 400, notSound: true, note: "oscillations d'électrons mesurées par antenne, ~300–400 Hz : déjà dans la bande audio, mais ce n'est pas du son d'air." },
  { layer: "espace", label: "Voyager : plasma interstellaire", lo: 2000, hi: 3000, notSound: true, note: "2–3 kHz après l'héliopause (2012) : plasma plus dense ; une antenne, pas un micro." },
  { layer: "espace", label: "Plasma solaire à 1 UA", lo: 20000, notSound: true, note: "fréquence plasma électronique ~20 kHz près de la Terre : une oscillation de plasma, pas un ultrason." },
];

/** Longueur lisible, jusqu'au nanomètre. */
function fmtL(m: number): string {
  const a = Math.abs(m);
  if (a >= 1000) return `${fmt(m / 1000, a >= 1e4 ? 0 : 1)} km`;
  if (a >= 1) return `${fmt(m, a >= 10 ? 0 : 1)} m`;
  if (a >= 0.01) return `${fmt(m * 100, a >= 0.1 ? 0 : 1)} cm`;
  if (a >= 1e-3) return `${fmt(m * 1000, 1)} mm`;
  if (a >= 1e-6) return `${fmt(m * 1e6, a >= 1e-5 ? 0 : 1)} µm`;
  return `${fmt(m * 1e9, 0)} nm`;
}
const fmtT = (s: number) => s >= 60 ? `${fmt(s / 60, 1)} min` : s >= 1 ? `${fmt(s, 1)} s` : s >= 1e-3 ? `${fmt(s * 1e3, s >= 0.01 ? 0 : 1)} ms` : s >= 1e-6 ? `${fmt(s * 1e6, s >= 1e-5 ? 0 : 1)} µs` : `${fmt(s * 1e9, 0)} ns`;
const bandOf = (f: number) => (f < 20 ? "infrason" : f <= 20000 ? "audible" : "ultrason");

const PAD = 14;
const TOP_BAND = 30;   // hauteur de la bande infra / audible / ultra
type Row = { item: Item; x0: number; x1: number; lx: number; lw: number; align: "left" | "right" };
type LayerLayout = { layer: (typeof LAYERS)[number]; rows: Row[][] };

let measureCtx: CanvasRenderingContext2D | null = null;
function measure(text: string, font: string): number {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 6;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

const LABEL_FONT = `12px ${FONT.serif}`;
const X = (f: number, w: number) => PAD + (Math.log10(f / F_MIN) / DEC) * (w - 2 * PAD);
const Finv = (x: number, w: number) => F_MIN * Math.pow(10, ((x - PAD) / (w - 2 * PAD)) * DEC);

/** Range les repères d'un calque en lignes sans chevauchement (étiquettes mesurées). */
function layoutLayers(w: number, on: Record<LayerId, boolean>, fontKey: number): LayerLayout[] {
  void fontKey;
  const out: LayerLayout[] = [];
  for (const layer of LAYERS) {
    if (!on[layer.id]) continue;
    const items = ITEMS.filter((it) => it.layer === layer.id).sort((a, b) => a.lo - b.lo);
    const rows: Row[][] = [];
    const ends: number[] = [];
    for (const item of items) {
      const x0 = X(item.lo, w), x1 = item.hi ? X(item.hi, w) : x0;
      const text = item.notSound ? `${item.label} ≠ son` : item.label;
      const lw = measure(text, LABEL_FONT);
      // étiquette DANS la plage si elle y tient, sinon juste après (ou juste avant, au bord droit)
      let lx: number, align: "left" | "right" = "left";
      if (item.hi && x1 - x0 >= lw + 10) lx = x0 + 5;
      else { lx = x1 + 8; if (lx + lw > w - PAD) { lx = x0 - 8 - lw; align = "right"; } }
      lx = Math.max(PAD, lx);
      const a = Math.min(x0 - 5, lx), b = Math.max(x1 + 5, lx + lw);
      let r = ends.findIndex((e) => e + 10 <= a);
      if (r < 0) { r = rows.length; rows.push([]); ends.push(-1e9); }
      rows[r]!.push({ item, x0, x1, lx, lw, align });
      ends[r] = b;
    }
    out.push({ layer, rows });
  }
  return out;
}

export default function S56RegleFrequences(_: VizProps) {
  const [f, setF] = useState(440);
  const [on, setOn] = useState<Record<LayerId, boolean>>({ vivant: true, musique: true, machines: true, espace: true });
  const [fontKey, setFontKey] = useState(0);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S56");
  const voice = useRef<Tone | null>(null);
  const dragging = useRef(false);

  useEffect(() => { let live = true; document.fonts?.ready.then(() => { if (live) setFontKey((k) => k + 1); }); return () => { live = false; }; }, []);

  const w = size.w || 800;
  const layout = useMemo(() => layoutLayers(w, on, fontKey), [w, on, fontKey]);
  const ROW = 22, HEAD = 22;
  const axisBlock = TOP_BAND + 78;  // bande + axe + graduations Hz + graduations λ
  const lanesH = layout.reduce((s, l) => s + HEAD + l.rows.length * ROW + 8, 0);
  const needH = PAD + axisBlock + lanesH + 26;
  const narrow = w < 760;
  const ar = Math.max(narrow ? 0.2 : 0.55, Math.min(3.2, w / needH));
  // Sous 760 px, la règle prend toute la hauteur utile (pas de plafond à 70vh) et le canvas laisse
  // défiler la page au doigt : on règle la fréquence par un toucher, le curseur ou les repères rapides.
  useEffect(() => { const el = wrapRef.current; if (el) el.style.maxHeight = narrow ? "none" : ""; }, [narrow, wrapRef]);

  const audible = f >= 20 && f <= 20000;
  const here = ITEMS.filter((it) => on[it.layer] && (it.hi ? f >= it.lo && f <= it.hi : Math.abs(Math.log10(f / it.lo)) < 0.06));
  const notSoundHere = here.filter((it) => it.notSound);

  // ------------------------------------------------------------------ dessin (sur changement, pas en boucle)
  useEffect(() => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    const y0 = PAD;
    const xa = X(20, w), xb = X(20000, w);
    // bandes : infra / audible / ultra, frontières floues (dégradés de ±0,2 décade)
    const fz = (w - 2 * PAD) / DEC * 0.22;
    const band = (xl: number, xr: number, col: string) => { g.fillStyle = col; g.fillRect(xl, y0, xr - xl, TOP_BAND); };
    band(PAD, w - PAD, "rgba(231,220,193,.035)");
    const grad = g.createLinearGradient(xa - fz, 0, xb + fz, 0);
    const ga = fz / (xb - xa + 2 * fz);
    grad.addColorStop(0, "rgba(95,227,200,0)"); grad.addColorStop(ga * 2, "rgba(95,227,200,.16)");
    grad.addColorStop(1 - ga * 2, "rgba(95,227,200,.16)"); grad.addColorStop(1, "rgba(95,227,200,0)");
    g.fillStyle = grad; g.fillRect(xa - fz, y0, xb - xa + 2 * fz, TOP_BAND);
    // maximum de sensibilité 2–5 kHz
    g.fillStyle = "rgba(95,227,200,.22)"; g.fillRect(X(2000, w), y0, X(5000, w) - X(2000, w), TOP_BAND);
    // frontières floues : traits pointillés estompés
    g.setLineDash([2, 3]); g.lineWidth = 1;
    for (const x of [xa, xb]) { g.strokeStyle = "rgba(214,172,85,.55)"; g.beginPath(); g.moveTo(x, y0 - 2); g.lineTo(x, y0 + TOP_BAND + 34); g.stroke(); }
    g.setLineDash([]);
    g.font = `600 10px ${FONT.roman}`; g.textBaseline = "middle"; g.textAlign = "center";
    const bandLabel = (t: string, alt: string, xl: number, xr: number) => {
      const room = xr - xl - 8;
      const s = g.measureText(t).width <= room ? t : g.measureText(alt).width <= room ? alt : "";
      if (s) { g.fillStyle = C.muted; g.fillText(s, (xl + xr) / 2, y0 + TOP_BAND / 2); }
    };
    bandLabel("INFRASONS", "INFRA", PAD, xa);
    bandLabel("AUDIBLE (OREILLE JEUNE)", "AUDIBLE", xa, xb);
    bandLabel("ULTRASONS", "ULTRA", xb, w - PAD);

    // axe
    const ay = y0 + TOP_BAND + 12;
    g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(PAD, ay); g.lineTo(w - PAD, ay); g.stroke();
    // graduations : décades (grandes) et 2, 5 (petites)
    for (let d = -2; d <= 9; d++) {
      for (const m of [1, 2, 5]) {
        const fr = m * Math.pow(10, d); if (fr < F_MIN || fr > F_MAX) continue;
        const x = X(fr, w); g.beginPath(); g.moveTo(x, ay); g.lineTo(x, ay + (m === 1 ? 7 : 3)); g.stroke();
      }
    }
    const decLabel = (d: number) => { const v = Math.pow(10, d); return v < 1 ? `${fmt(v, 2)} Hz` : v < 1e3 ? `${v} Hz` : v < 1e6 ? `${v / 1e3} kHz` : v < 1e9 ? `${v / 1e6} MHz` : "1 GHz"; };
    const tickRow = (y: number, text: (d: number) => string, color: string, font: string) => {
      g.font = font; g.fillStyle = color; g.textBaseline = "top";
      let lastR = -1e9;
      const step = (w - 2 * PAD) / DEC;
      for (let d = -2; d <= 9; d++) {
        const x = X(Math.pow(10, d), w), s = text(d), tw = g.measureText(s).width;
        let lx = x - tw / 2; lx = Math.max(PAD - 4, Math.min(w - PAD + 4 - tw, lx));
        // une décade sur deux si la place manque
        if (step < 52 && (d + 2) % 2 === 1) continue;
        if (lx < lastR + 6) continue;
        g.textAlign = "left"; g.fillText(s, lx, y); lastR = lx + tw;
      }
    };
    tickRow(ay + 10, decLabel, C.goldB, `11px ${FONT.mono}`);
    tickRow(ay + 26, (d) => `λ ${fmtL(C_AIR / Math.pow(10, d))}`, C.soft, `11px ${FONT.mono}`);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    {
      const t1 = "FRÉQUENCE (ÉCHELLE LOGARITHMIQUE) · λ QU'AURAIT UN SON DANS L'AIR (343 m/s)";
      const t2 = "FRÉQUENCE (LOG) · λ D'UN SON DANS L'AIR";
      g.fillText(g.measureText(t1).width <= w - 2 * PAD ? t1 : t2, PAD, ay + 46);
    }

    // trait du curseur (sous les calques)
    const xc = X(f, w);
    g.strokeStyle = "rgba(95,227,200,.55)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(xc, y0 - 2); g.lineTo(xc, h - 22); g.stroke();
    // calques
    let y = y0 + axisBlock;
    const avail = h - y - 26;
    const totalRows = layout.reduce((s, l) => s + l.rows.length, 0);
    const rowH = Math.max(19, Math.min(ROW, (avail - layout.length * (HEAD + 8)) / Math.max(1, totalRows)));
    for (const L of layout) {
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = L.layer.color; g.textAlign = "left"; g.textBaseline = "middle";
      g.fillText(L.layer.label.toUpperCase(), PAD, y + HEAD / 2);
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(PAD + g.measureText(L.layer.label.toUpperCase()).width + 10, y + HEAD / 2); g.lineTo(w - PAD, y + HEAD / 2); g.stroke();
      y += HEAD;
      for (const row of L.rows) {
        const cy = y + rowH / 2, ch = rowH - 5;
        for (const r of row) {
          const it = r.item;
          const hit = it.hi ? f >= it.lo && f <= it.hi : Math.abs(Math.log10(f / it.lo)) < 0.06;
          const col = it.notSound ? C.warn : L.layer.color;
          g.globalAlpha = hit ? 1 : 0.62;
          g.strokeStyle = col; g.fillStyle = col;
          if (it.hi) {
            const x1 = Math.max(r.x0 + 2, r.x1);
            g.globalAlpha = hit ? 0.26 : 0.12; g.fillRect(r.x0, cy - ch / 2, x1 - r.x0, ch);
            g.globalAlpha = hit ? 1 : 0.62; g.lineWidth = 2;
            if (it.notSound) g.setLineDash([4, 3]);
            g.beginPath(); g.moveTo(r.x0, cy + ch / 2 - 1); g.lineTo(x1, cy + ch / 2 - 1); g.stroke();
            g.setLineDash([]);
            g.fillRect(r.x0, cy - ch / 2, 1.5, ch); g.fillRect(x1 - 1.5, cy - ch / 2, 1.5, ch);
          } else {
            g.beginPath(); g.moveTo(r.x0, cy - 5); g.lineTo(r.x0 + 5, cy); g.lineTo(r.x0, cy + 5); g.lineTo(r.x0 - 5, cy); g.closePath();
            if (it.notSound) { g.lineWidth = 1.5; g.stroke(); } else g.fill();
          }
          g.font = LABEL_FONT; g.textAlign = "left"; g.textBaseline = "middle";
          const inside = !!it.hi && r.lx >= r.x0 && r.lx + r.lw <= r.x1;
          if (!inside && it.hi && r.lx < r.x1 && r.lx + r.lw > r.x0) {  // étiquette repoussée sur sa plage : fond sombre
            g.globalAlpha = 0.82; g.fillStyle = C.void; g.fillRect(r.lx - 3, cy - 8, r.lw + 6, 16); g.globalAlpha = hit ? 1 : 0.62;
          }
          g.fillStyle = hit ? C.ink : C.muted;
          g.fillText(it.notSound ? `${it.label} ≠ son` : it.label, r.lx, cy);
          g.globalAlpha = 1;
        }
        y += rowH;
      }
      y += 8;
    }
    // hors axe
    g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    const off = "← hors axe : modes p du Soleil ~3 mHz, onde de Lamb de Hunga Tonga ~0,6 mHz";
    g.fillText(g.measureText(off).width < w - 2 * PAD ? off : "← hors axe : Soleil ~3 mHz", PAD, h - 6);

    // curseur
    g.fillStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 8; g.beginPath(); g.arc(xc, ay, 6, 0, Math.PI * 2); g.fill();
    g.shadowBlur = 0; g.fillStyle = C.void; g.beginPath(); g.arc(xc, ay, 2.5, 0, Math.PI * 2); g.fill();
  }, [ctx, size, f, layout, axisBlock]);

  // ------------------------------------------------------------------ interaction
  const setFromX = (x: number) => {
    const v = Math.max(F_MIN, Math.min(F_MAX, Finv(x, size.w)));
    setFreq(Number(v.toPrecision(3)));
  };
  const setFreq = (v: number) => {
    setF(v);
    if (voice.current) { if (v >= 20 && v <= 20000) voice.current.freq = v; else audio.stop(); }
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); setFromX(pointerPos(e, e.currentTarget).x); };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (dragging.current) setFromX(pointerPos(e, e.currentTarget).x); };
  const onUp = () => { dragging.current = false; };

  const play = () => {
    if (!audible) return;
    const v = tone(f, { gain: 0.16 });
    voice.current = v;
    audio.start(() => { v.stop(); voice.current = null; });
  };

  const jump = (v: number) => setFreq(v);

  // Clavier MIDI : la touche place le repère sur la règle à la fréquence exacte de la note (la3 = 440 Hz) et la fait
  // entendre tant qu'elle est tenue (elle n'est audible que dans 20 Hz – 20 kHz). Vélocité : niveau, jamais plus
  // fort qu'au clic. Pitch bend : ± 2 demi-tons autour de la note. Molette : multiplie la fréquence jusqu'à × 1 000,
  // pour faire passer le repère de l'audible à l'ultrason, où le son se coupe.
  const mk = useRef({ base: 0, bend: 0, wheel: 0, gain: 0.16, held: [] as number[] });
  const mFreq = () => { const m = mk.current; return Math.max(F_MIN, Math.min(F_MAX, Number((m.base * Math.pow(2, m.bend / 12) * Math.pow(1000, m.wheel)).toPrecision(6)))); };
  const mApply = () => {
    const v = mFreq();
    setFreq(v);
    if (!voice.current && v >= 20 && v <= 20000 && mk.current.held.length) {
      const t = tone(v, { gain: mk.current.gain });
      voice.current = t;
      audio.start(() => { t.stop(); voice.current = null; });
    }
  };
  useMidi("S56", {
    noteOn: (n, vel) => {
      const m = mk.current;
      m.held = [...m.held.filter((x) => x !== n), n];
      m.base = midiToHz(n); m.gain = 0.16 * (0.3 + 0.7 * vel);
      if (voice.current) voice.current.level(m.gain);
      mApply();
    },
    noteOff: (n) => {
      const m = mk.current;
      m.held = m.held.filter((x) => x !== n);
      if (!m.held.length) { audio.stop(); return; }
      m.base = midiToHz(m.held[m.held.length - 1]!); mApply();
    },
    bend: (st) => { mk.current.bend = st; if (mk.current.base) mApply(); },
    cc: (num, v) => { if (num === 1) { mk.current.wheel = v; if (mk.current.base) mApply(); } },
  }, { hint: "Chaque touche place le repère sur la règle à la fréquence de la note et la fait entendre tant qu'elle est tenue. Le pitch bend décale d'un ou deux demi-tons ; la molette monte le repère jusqu'à mille fois plus haut, vers l'ultrason, où le son cesse.", bendRange: 2 });

  return (
    <Frame id="S56"
      readouts={<>
        <Metric label="Fréquence f" value={fmtHz(f)} tone="phos" />
        <Metric label="Période T = 1/f" value={fmtT(1 / f)} />
        <Metric label={notSoundHere.length ? "λ d'un son dans l'air (comparaison)" : "λ d'un son dans l'air (343 m/s)"} value={fmtL(C_AIR / f)} />
        <Metric label={notSoundHere.length ? "λ d'un son dans l'eau (comparaison)" : "λ d'un son dans l'eau (1 500 m/s)"} value={fmtL(C_EAU / f)} />
        <Metric label="Bande" value={bandOf(f)} tone={audible ? "phos" : "gold"} />
      </>}
      controls={<>
        <Range label="Fréquence" value={f} min={F_MIN} max={F_MAX} log onChange={(v) => setFreq(Number(v.toPrecision(3)))} format={(v) => fmtHz(v)} />
        <div className="sv-row" role="group" aria-label="Repères rapides">
          <button type="button" className="sv-btn" onClick={() => jump(0.2)}>0,2 Hz</button>
          <button type="button" className="sv-btn" onClick={() => jump(16)}>16 Hz</button>
          <button type="button" className="sv-btn" onClick={() => jump(440)}>440 Hz</button>
          <button type="button" className="sv-btn" onClick={() => jump(3000)}>3 kHz</button>
          <button type="button" className="sv-btn" onClick={() => jump(83000)}>83 kHz</button>
          <button type="button" className="sv-btn" onClick={() => jump(3e6)}>3 MHz</button>
        </div>
        <Group title="Calques">
          <div className="sv-row">
            {LAYERS.map((l) => (
              <Toggle key={l.id} label={l.label} on={on[l.id]} onChange={(v) => setOn((o) => ({ ...o, [l.id]: v }))} />
            ))}
          </div>
        </Group>
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} disabled={!audible && !audio.playing}
          label={audible ? `Écouter ${fmtHz(f)}` : "Hors de l'audible"} />
        {!audible ? <Note>{f < 20 ? "Sous 20 Hz, ni l'oreille ni les enceintes ne suivent : le bouton reste grisé." : "Au-dessus de 20 kHz, le navigateur et les enceintes ne produisent rien d'utile : le bouton reste grisé."}</Note>
          : f < 60 || f > 14000 ? <Note>À cette fréquence, beaucoup d'enceintes et d'oreilles ne rendent presque rien : un silence ici ne dit rien du son lui-même.</Note> : null}
      </>}
      below={<>
        <Legend items={[
          { color: "rgba(95,227,200,.45)", label: "oreille humaine : maximum de sensibilité 2–5 kHz" },
          { color: C.phos, label: "vivant" }, { color: C.goldB, label: "musique et voix" },
          { color: C.parch, label: "machines et médecine" }, { color: C.muted, label: "Terre et espace" },
          { color: C.warn, label: "pas une onde de pression (champ EM, plasma)", dash: true },
        ]} />
        <div className="sv-note" aria-live="polite" style={{ marginTop: 10 }}>
          <b>À {fmtHz(f)} :</b>{" "}
          {here.length === 0 ? "aucun repère des calques affichés." : null}
        </div>
        {notSoundHere.length ? (
          <p className="sv-note" style={{ marginTop: 6 }}><b>Longueurs d'onde hypothétiques.</b> Les λ affichées sont celles qu'aurait un son de même fréquence dans l'air ou dans l'eau. {notSoundHere.map((it) => it.label).join(", ")} : ce n'est pas une onde de pression dans l'air ; sa longueur d'onde réelle, si elle en a une, dépend de son propre milieu et de sa relation de dispersion, pas de 343 m/s.</p>
        ) : null}
        {here.length ? (
          <ul className="sv-note" style={{ margin: "6px 0 0", paddingLeft: 18, display: "grid", gap: 4 }}>
            {here.map((it) => <li key={it.label}><b>{it.label}</b> — {it.note}</li>)}
          </ul>
        ) : null}
      </>}
      limits={<>Les frontières 20 Hz et 20 kHz sont des repères statistiques pour une oreille jeune, pas des murs : elles sont dessinées floues. Les bandes animales viennent de protocoles différents (comportementaux ou physiologiques, dans l'air ou dans l'eau) et sont indicatives. Une fréquence seule ne fixe pas la longueur d'onde : λ = c/f suppose un milieu donné et une célérité qui ne dépend pas de la fréquence (milieu non dispersif). Ici λ est calculée pour un son dans l'air sec à 20 °C (343 m/s) et dans l'eau de mer (1 500 m/s) ; pour les repères qui ne sont pas des sons (plasma, champ électromagnétique), ce n'est qu'une comparaison. Au-delà de quelques centaines de kilohertz, l'air absorbe l'onde en quelques millimètres : λ y reste une valeur de calcul. Le son joué est un sinus au niveau modéré ; le navigateur ne produit ni infrason ni ultrason. Au clavier MIDI, la touche donne la fréquence exacte de la note (la3 = 440 Hz, tempérament égal) ; la molette la multiplie jusqu'à × 1 000, et le son se coupe hors de 20 Hz – 20 kHz.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={ar} minH={300} interactive={!narrow}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Axe des fréquences de 0,01 Hz à 1 GHz ; curseur à ${fmtHz(f)}, bande ${bandOf(f)}, longueur d'onde dans l'air ${fmtL(C_AIR / f)}.`} />
    </Frame>
  );
}
