// S43 — L'oreille de bout en bout, puis la cochlée.
// Écran 1 : coupe schématique de l'oreille (SVG généré par le code, géométrie paramétrée),
//   organes survolables / touchables, fiche avec les grandeurs CALCULÉES :
//   résonance du conduit f = c / 4L ; gain de l'oreille moyenne = (S_tympan / S_fenêtre) × levier ;
//   transmission air → eau sans adaptation T = 4 Z₁Z₂ / (Z₁ + Z₂)².
// Écran 2 : cochlée déroulée. Carte de Greenwood (1990), paramètres humains :
//   f = A (10^{a x} − k), A = 165,4 Hz, a = 2,1, k = 0,88, x = distance relative depuis l'APEX,
//   membrane basilaire de 35 mm. Onde progressive (Békésy) : enveloppe asymétrique (pente douce
//   côté base, chute raide côté apex), phase qui s'accumule vers le maximum ; amplificateur actif
//   (cellules ciliées externes) = gain local compressif, plus fort à bas niveau.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, PlayButton, Choice, Toggle, Group, Note, Legend, Button } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas } from "../shared/hooks";
import { audioCtx, out } from "../shared/audio";
import { useMidi, midiToHz } from "../shared/midi";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";

// ------------------------------------------------------------------ constantes physiques
const C_AIR = 343;                 // m/s, air à 20 °C
const RHO_AIR = 1.204;             // kg/m³
const Z_AIR = RHO_AIR * C_AIR;     // ≈ 413 Pa·s/m
const Z_EAU = 1000 * 1480;         // ≈ 1,48 MPa·s/m (eau, proche de la périlymphe)
const L_CANAL = 0.025;             // m, conduit auditif ≈ 2,5 cm
const S_TYMPAN = 55;               // mm², surface EFFICACE du tympan
const S_OVALE = 3.2;               // mm², platine de l'étrier
const LEVIER = 1.3;                // bras de levier marteau / enclume
const BM_MM = 35;                  // longueur de la membrane basilaire
const GW = { A: 165.4, a: 2.1, k: 0.88 };

/** Greenwood : fréquence caractéristique à s mm de la BASE. */
const fAt = (sBase: number) => GW.A * (Math.pow(10, GW.a * (1 - sBase / BM_MM)) - GW.k);
/** Position (mm depuis la base) de la fréquence f. */
const sOf = (f: number) => BM_MM * (1 - Math.log10(f / GW.A + GW.k) / GW.a);
const F_MIN = fAt(BM_MM), F_MAX = fAt(0);   // ≈ 20 Hz et ≈ 20,7 kHz

const areaGain = S_TYMPAN / S_OVALE;
const pressGain = areaGain * LEVIER;
const tAirEau = (4 * Z_AIR * Z_EAU) / Math.pow(Z_AIR + Z_EAU, 2);
const fCanal = C_AIR / (4 * L_CANAL);

// ------------------------------------------------------------------ organes (écran 1)
type OrganId = "pavillon" | "conduit" | "tympan" | "osselets" | "fenetre" | "cochlee" | "nerf" | "trompe" | "canaux";
type Organ = { id: OrganId; n: number; name: string; zone: "externe" | "moyenne" | "interne" | "cerveau"; role: string; data: { k: string; v: string }[] };

const ORGANS: Organ[] = [
  { id: "pavillon", n: 1, name: "Pavillon", zone: "externe", role: "Recueille le son et le colore selon sa direction : ses replis filtrent surtout au-dessus de 3 à 4 kHz, un indice pour savoir si le son vient d'en haut, d'en bas, de devant ou de derrière.",
    data: [{ k: "Taille", v: "quelques centimètres" }, { k: "Filtrage directionnel", v: "au-dessus de 3–4 kHz" }] },
  { id: "conduit", n: 2, name: "Conduit auditif", zone: "externe", role: "Tube fermé par le tympan : il résonne en quart d'onde et renforce la région où l'oreille est la plus sensible.",
    data: [{ k: "Longueur L", v: `≈ ${fmt(L_CANAL * 100, 1)} cm` }, { k: "Résonance c / 4L", v: `≈ ${fmt(fCanal / 1000, 1)} kHz` }, { k: "Mesurée", v: "vers 2,5–4 kHz selon la personne" }] },
  { id: "tympan", n: 3, name: "Tympan", zone: "moyenne", role: "Membrane conique d'environ un centimètre qui convertit les variations de pression de l'air en mouvement mécanique. Près du seuil d'audition, elle se déplace de bien moins qu'un diamètre d'atome.",
    data: [{ k: "Surface efficace", v: `≈ ${fmt(S_TYMPAN, 0)} mm²` }, { k: "Épaisseur", v: "≈ 0,1 mm" }] },
  { id: "osselets", n: 4, name: "Osselets", zone: "moyenne", role: "Marteau, enclume, étrier : un transformateur mécanique passif. La force recueillie sur le grand tympan est concentrée sur la petite platine de l'étrier, avec un léger effet de levier : la pression monte, le mouvement diminue d'autant. Aucune puissance n'est créée. L'étrier est le plus petit os du corps.",
    data: [{ k: "Rapport des surfaces", v: `${fmt(S_TYMPAN, 0)} / ${fmt(S_OVALE, 1)} ≈ × ${fmt(areaGain, 0)}` }, { k: "Levier (force)", v: `× ${fmt(LEVIER, 1)}` },
      { k: "Pression : tympan → platine", v: `≈ × ${fmt(pressGain, 0)} (+ ${fmt(20 * Math.log10(pressGain), 0)} dB), modèle idéal` },
      { k: "Débit de vibration (volume)", v: `÷ ${fmt(pressGain, 0)} : puissance conservée` },
      { k: "Mesuré (os temporaux)", v: "plus faible, et variable avec la fréquence" }] },
  { id: "fenetre", n: 5, name: "Fenêtres ovale et ronde", zone: "interne", role: "L'étrier pousse la fenêtre ovale ; le liquide de la cochlée, incompressible, fait bomber la fenêtre ronde en sens inverse. Sans elle, rien ne pourrait bouger.",
    data: [{ k: "Platine de l'étrier", v: `≈ ${fmt(S_OVALE, 1)} mm²` }, { k: "Air → eau, onde plane, sans adaptation", v: `${fmt(tAirEau * 100, 2)} % de l'énergie (${fmt(10 * Math.log10(tAirEau), 0)} dB)` }] },
  { id: "cochlee", n: 6, name: "Cochlée", zone: "interne", role: "Limaçon rempli de liquide. La membrane basilaire, étroite et raide à la base, large et souple à l'apex, répond au maximum à des endroits différents selon la fréquence. L'organe de Corti porte les cellules ciliées ; les externes apportent une amplification active, alimentée par le vivant (Kemp, 1978 : l'oreille émet des otoémissions). Ce n'est pas le même mécanisme que la transformation passive de l'oreille moyenne.",
    data: [{ k: "Tours", v: "≈ 2,5 à 2,75" }, { k: "Membrane basilaire", v: `≈ ${BM_MM} mm déroulée` }, { k: "Cellules ciliées", v: "≈ 3 500 internes, 12 000 externes" }] },
  { id: "nerf", n: 7, name: "Nerf auditif", zone: "cerveau", role: "Les cellules ciliées internes transforment le mouvement en influx. Le message passe par plusieurs relais du tronc cérébral et du thalamus avant le cortex auditif.",
    data: [{ k: "Fibres", v: "≈ 30 000" }, { k: "Relais", v: "noyaux cochléaires, olive supérieure, colliculus inférieur, corps genouillé médian" }] },
  { id: "trompe", n: 8, name: "Trompe d'Eustache", zone: "moyenne", role: "Relie l'oreille moyenne à l'arrière du nez : elle égalise la pression de part et d'autre du tympan (le « pop » en avion). Elle ne transmet pas le son.",
    data: [{ k: "Rôle", v: "équilibre des pressions" }] },
  { id: "canaux", n: 9, name: "Canaux semi-circulaires", zone: "interne", role: "Voisins de la cochlée, ils appartiennent au vestibule : ils mesurent les rotations de la tête. Ils servent l'équilibre, pas l'audition.",
    data: [{ k: "Nombre", v: "3, à peu près orthogonaux" }] },
];

// ------------------------------------------------------------------ géométrie de la coupe (repère 1000 × 600)
const SP = { cx: 705, cy: 335, r0: 92, r1: 13, turns: 2.6, a0: Math.PI };
function spiralPts(n = 90) {
  const b = Math.log(SP.r0 / SP.r1) / (SP.turns * 2 * Math.PI);
  const pts: { x: number; y: number; t: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, th = t * SP.turns * 2 * Math.PI, r = SP.r0 * Math.exp(-b * th);
    pts.push({ x: SP.cx + r * Math.cos(SP.a0 + th), y: SP.cy + r * Math.sin(SP.a0 + th), t });
  }
  return pts;
}
const LABELS: Record<OrganId, { x: number; y: number; tx: number; ty: number; anchor: "start" | "middle" | "end" }> = {
  pavillon: { x: 40, y: 560, tx: 70, ty: 450, anchor: "start" },
  conduit: { x: 300, y: 212, tx: 300, ty: 250, anchor: "middle" },
  tympan: { x: 420, y: 118, tx: 438, ty: 244, anchor: "middle" },
  osselets: { x: 520, y: 70, tx: 478, ty: 196, anchor: "middle" },
  canaux: { x: 700, y: 66, tx: 655, ty: 122, anchor: "start" },
  fenetre: { x: 520, y: 470, tx: 576, ty: 330, anchor: "end" },
  cochlee: { x: 800, y: 480, tx: 745, ty: 405, anchor: "start" },
  nerf: { x: 960, y: 225, tx: 900, ty: 292, anchor: "end" },
  trompe: { x: 720, y: 580, tx: 628, ty: 520, anchor: "start" },
};

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.getBoundingClientRect().width));
    ro.observe(el); setW(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}

function EarSection({ sel, setSel, width }: { sel: OrganId | null; setSel: (o: OrganId) => void; width: number }) {
  const k = Math.max(0.2, width / 1000);          // pixels CSS par unité du repère
  const labels = width >= 640;
  const fs = 13.5 / k;                              // ≈ 13,5 px CSS
  const spiral = useMemo(() => spiralPts(), []);
  const on = (id: OrganId) => sel === id;
  const col = (id: OrganId, base: string) => (on(id) ? C.phos : base);
  const hit = (id: OrganId) => ({
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === "mouse") setSel(id); },
    onClick: () => setSel(id), style: { cursor: "pointer" } as React.CSSProperties,
  });
  const bone = "rgba(231,220,193,.55)", soft = "rgba(231,220,193,.28)";
  return (
    <svg viewBox="0 0 1000 600" width="100%" role="img" aria-labelledby="s43-t s43-d" style={{ display: "block", touchAction: "manipulation" }}>
      <title id="s43-t">Coupe schématique de l'oreille humaine</title>
      <desc id="s43-d">De gauche à droite : pavillon, conduit auditif, tympan, osselets, fenêtres ovale et ronde, cochlée, nerf auditif ; trompe d'Eustache vers le bas, canaux semi-circulaires vers le haut.</desc>
      {/* zones */}
      <rect x="425" y="92" width="555" height="440" rx="26" fill="rgba(231,220,193,.035)" stroke={C.line2} />
      {([["OREILLE EXTERNE", 205], ["MOYENNE", 505], ["INTERNE", 880]] as const).map(([t, x]) => (
        labels ? <text key={t} x={x} y={24} textAnchor="middle" style={{ font: `600 ${11 / k}px ${FONT.roman}`, letterSpacing: ".14em", fill: C.gold, opacity: 0.8 }}>{t}</text> : null
      ))}
      {/* trajet du son : pointillés phosphore */}
      <path d="M 120 283 L 430 283 M 575 276 C 600 300, 620 330, 640 335" stroke={C.phos} strokeOpacity=".35" strokeWidth={2 / k} strokeDasharray={`${6 / k} ${6 / k}`} fill="none" />

      {/* 1 pavillon */}
      <g {...hit("pavillon")}>
        <path d="M 176 246 C 150 150 122 72 74 80 C 22 90 22 205 44 262 C 62 322 36 424 96 470 C 132 498 166 440 170 382 C 172 352 170 332 176 318 Z" fill={on("pavillon") ? "rgba(95,227,200,.14)" : "rgba(231,220,193,.08)"} stroke={col("pavillon", bone)} strokeWidth={2.2} />
        <path d="M 150 300 C 118 280 104 222 112 170 M 90 130 C 70 190 76 260 100 330" fill="none" stroke={col("pavillon", soft)} strokeWidth={1.6} />
      </g>
      {/* 2 conduit */}
      <g {...hit("conduit")}>
        <path d="M 172 248 C 260 236 340 262 432 244 L 446 326 C 340 330 260 306 172 318 Z" fill={on("conduit") ? "rgba(95,227,200,.14)" : "rgba(95,227,200,.04)"} stroke="none" />
        <path d="M 172 248 C 260 236 340 262 432 244 M 172 318 C 260 306 340 330 446 326" fill="none" stroke={col("conduit", bone)} strokeWidth={2.2} />
      </g>
      {/* cavité de l'oreille moyenne */}
      <ellipse cx="506" cy="286" rx="66" ry="100" fill="rgba(14,26,46,.75)" stroke={C.line} />
      {/* 8 trompe */}
      <g {...hit("trompe")}>
        <path d="M 500 382 C 530 440 580 490 640 540" fill="none" stroke="transparent" strokeWidth={30} />
        <path d="M 500 382 C 530 440 580 490 640 540" fill="none" stroke={col("trompe", soft)} strokeWidth={14} strokeLinecap="round" opacity=".8" />
      </g>
      {/* 3 tympan */}
      <g {...hit("tympan")}>
        <path d="M 432 240 Q 456 284 446 330" fill="none" stroke="transparent" strokeWidth={26} />
        <path d="M 432 240 Q 456 284 446 330" fill="none" stroke={col("tympan", C.goldB)} strokeWidth={5} strokeLinecap="round" />
      </g>
      {/* 4 osselets */}
      <g {...hit("osselets")}>
        <rect x="440" y="180" width="140" height="130" fill="transparent" />
        <path d="M 446 288 L 466 206" stroke={col("osselets", C.gold)} strokeWidth={7} strokeLinecap="round" />
        <circle cx="469" cy="198" r="12" fill={col("osselets", C.gold)} />
        <path d="M 481 198 C 492 190 505 196 507 206 L 512 266" fill="none" stroke={col("osselets", C.gold)} strokeWidth={7} strokeLinecap="round" />
        <path d="M 512 268 L 566 256 M 512 274 L 566 296" stroke={col("osselets", C.gold)} strokeWidth={4.5} strokeLinecap="round" />
        <path d="M 569 250 L 569 302" stroke={col("osselets", C.gold)} strokeWidth={6} strokeLinecap="round" />
      </g>
      {/* 9 canaux semi-circulaires + vestibule */}
      <g {...hit("canaux")}>
        <ellipse cx="630" cy="162" rx="38" ry="54" fill="none" stroke={col("canaux", bone)} strokeWidth={9} />
        <ellipse cx="672" cy="196" rx="46" ry="26" fill="none" stroke={col("canaux", bone)} strokeWidth={9} transform="rotate(-18 672 196)" />
        <ellipse cx="598" cy="205" rx="22" ry="40" fill="none" stroke={col("canaux", bone)} strokeWidth={9} transform="rotate(24 598 205)" />
      </g>
      <ellipse cx="606" cy="262" rx="34" ry="44" fill="rgba(231,220,193,.16)" stroke={bone} strokeWidth={2} />
      {/* 6 cochlée (spirale d'épaisseur décroissante) */}
      <g {...hit("cochlee")}>
        <circle cx={SP.cx} cy={SP.cy} r={SP.r0 + 18} fill="transparent" />
        {spiral.slice(1).map((p, i) => {
          const q = spiral[i]!;
          return <line key={i} x1={q.x} y1={q.y} x2={p.x} y2={p.y} stroke={col("cochlee", `rgba(231,220,193,${(0.62 - 0.25 * p.t).toFixed(2)})`)} strokeWidth={26 - 17 * p.t} strokeLinecap="round" />;
        })}
        {spiral.slice(1).map((p, i) => {
          const q = spiral[i]!;
          return <line key={`m${i}`} x1={q.x} y1={q.y} x2={p.x} y2={p.y} stroke={on("cochlee") ? C.void : "rgba(5,8,17,.75)"} strokeWidth={Math.max(1.2, 3 - 2 * p.t)} />;
        })}
      </g>
      {/* 5 fenêtres */}
      <g {...hit("fenetre")}>
        <ellipse cx="578" cy="276" rx="16" ry="34" fill="transparent" />
        <ellipse cx="578" cy="276" rx="5" ry="25" fill={col("fenetre", C.goldB)} opacity=".95" />
        <ellipse cx="584" cy="344" rx="16" ry="22" fill="transparent" />
        <ellipse cx="584" cy="344" rx="5" ry="13" fill="none" stroke={col("fenetre", C.goldB)} strokeWidth={3} />
      </g>
      {/* 7 nerf */}
      <g {...hit("nerf")}>
        <rect x="700" y="255" width="280" height="90" fill="transparent" />
        {[-14, -7, 0, 7, 14].map((d) => (
          <path key={d} d={`M ${SP.cx + 4} ${SP.cy + d * 0.4} C 780 ${SP.cy + d}, 850 ${300 + d * 1.4}, 975 ${292 + d * 1.6}`} fill="none" stroke={col("nerf", C.gold)} strokeOpacity={on("nerf") ? 1 : 0.7} strokeWidth={2.2} />
        ))}
        <path d="M 650 205 C 700 240, 760 262, 820 280" fill="none" stroke={col("nerf", C.gold)} strokeOpacity=".45" strokeWidth={2} />
      </g>
      {/* étiquettes (larges) ou numéros (étroits) */}
      {ORGANS.map((o) => {
        const L = LABELS[o.id];
        if (labels) {
          return (
            <g key={o.id} {...hit(o.id)}>
              <line x1={L.x + (L.anchor === "end" ? -4 : L.anchor === "start" ? 4 : 0)} y1={L.y + (L.y < L.ty ? 6 : -fs)} x2={L.tx} y2={L.ty} stroke={on(o.id) ? C.phos : C.goldD} strokeWidth={1 / k} />
              <circle cx={L.tx} cy={L.ty} r={3 / k} fill={on(o.id) ? C.phos : C.gold} />
              <text x={L.x} y={L.y} textAnchor={L.anchor} style={{ font: `600 ${fs}px ${FONT.roman}`, letterSpacing: ".08em", fill: on(o.id) ? C.phos : C.parch, textTransform: "uppercase" }}>{`${o.n} · ${o.name}`}</text>
            </g>
          );
        }
        const r = 13 / k;
        return (
          <g key={o.id} {...hit(o.id)}>
            <circle cx={L.tx} cy={L.ty} r={r} fill={on(o.id) ? C.phos : "rgba(5,8,17,.85)"} stroke={on(o.id) ? C.phos : C.gold} strokeWidth={1.5 / k} />
            <text x={L.tx} y={L.ty + 4.5 / k} textAnchor="middle" style={{ font: `600 ${13 / k}px ${FONT.mono}`, fill: on(o.id) ? C.void : C.goldB }}>{o.n}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------------ écran 2 : membrane basilaire
type Kind = "sinus" | "trois" | "complexe";
type Comp = { f: number; a: number };

/** Gain de l'amplificateur actif (dB) selon le niveau : fort à bas niveau, faible à fort niveau (compression). */
const activeGain = (lvl: number) => Math.max(5, Math.min(45, 50 - 0.45 * lvl));

/** Enveloppe (dB, 0 au maximum passif) d'une composante de fréquence f au point s (mm depuis la base). */
function envDb(s: number, f: number, active: boolean, lvl: number) {
  const sc = sOf(f);
  const sp = sc - 1.8;                                   // pic passif décalé vers la base (plus large, plus bas)
  let db = s <= sp ? -(sp - s) * 2.4 : -Math.pow(s - sp, 1.6) * 5;
  if (active) {
    const g = activeGain(lvl);
    db += g * Math.exp(-0.5 * Math.pow((s - sc) / 0.9, 2));
    if (s > sc) db -= Math.pow(s - sc, 2) * 6;            // coupure apicale plus nette
  }
  return db;
}
/** Phase accumulée (rad) : ≈ 3 cycles jusqu'au maximum, puis la longueur d'onde se raccourcit encore. */
function phaseAt(s: number, f: number) {
  const sc = Math.max(1, sOf(f)), u = s / sc;
  return 2 * Math.PI * (3 * Math.pow(Math.min(u, 1), 2.2) + (u > 1 ? 7 * (u - 1) : 0));
}

function components(kind: Kind, f: number): Comp[] {
  if (kind === "sinus") return [{ f, a: 1 }];
  if (kind === "trois") return [{ f: 250, a: 1 }, { f: 1000, a: 1 }, { f: 4000, a: 1 }];
  const out: Comp[] = [];
  for (let n = 1; n <= 10; n++) { const fn = n * f; if (fn < F_MAX) out.push({ f: fn, a: 1 / n }); }
  return out;
}

export default function S43Oreille(_: VizProps) {
  const [screen, setScreen] = useState<"coupe" | "cochlee">("coupe");
  const [sel, setSel] = useState<OrganId | null>("osselets");
  const [f, setF] = useState(1000);
  const [kind, setKind] = useState<Kind>("sinus");
  const [active, setActive] = useState(true);
  const [lvl, setLvl] = useState(40);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const svgBox = useWidth<HTMLDivElement>();
  const audio = useAudioOwner("S43");
  const voices = useRef<{ o: OscillatorNode; g: GainNode }[]>([]);
  const comps = useMemo(() => components(kind, f), [kind, f]);
  const organ = ORGANS.find((o) => o.id === sel) ?? null;

  // ------------------------------------------------------------------ son
  const stopVoices = () => {
    const c = audioCtx(), t = c.currentTime;
    for (const v of voices.current) { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.015); v.o.stop(t + 0.1); }
    const old = voices.current; voices.current = [];
    setTimeout(() => old.forEach((v) => { try { v.o.disconnect(); v.g.disconnect(); } catch { /* */ } }), 200);
  };
  const startVoices = (cs: Comp[]) => {
    const c = audioCtx();
    const sum = cs.reduce((a, b) => a + b.a, 0);
    const audible = cs.filter((x) => x.f < c.sampleRate / 2 - 500);
    voices.current = audible.map((x) => {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = x.f; g.gain.value = 0;
      o.connect(g).connect(out()); o.start();
      g.gain.setTargetAtTime((0.26 * velGain.current * x.a) / Math.max(1, sum), c.currentTime, 0.02);
      return { o, g };
    });
  };
  const velGain = useRef(1);
  const play = () => { startVoices(comps); audio.start(stopVoices); };
  // Clavier MIDI : la touche envoie ce sinus (ou cette fondamentale) dans la cochlée déroulée ; la place de
  // Greenwood et la membrane suivent. Fréquence ramenée par octaves dans la plage du curseur ; la vélocité règle
  // le « niveau simulé » du modèle (20–90 dB SPL) et un peu le volume ; le pitch bend affine la fréquence.
  const midiHeld = useRef<number[]>([]);
  const midiBase = useRef(1000), midiBend = useRef(0), midiKind = useRef<Kind>("sinus");
  const midiF = () => {
    const [lo, hi] = midiKind.current === "complexe" ? [60, 1000] : [30, 16000];
    let fr = midiBase.current * Math.pow(2, midiBend.current / 12);
    while (fr < lo) fr *= 2; while (fr > hi) fr /= 2;
    return fr;
  };
  useMidi("S43", {
    noteOn: (n, vel) => {
      const k: Kind = kind === "trois" ? "sinus" : kind;
      midiKind.current = k; midiBase.current = midiToHz(n); midiHeld.current.push(n);
      const fr = midiF();
      velGain.current = 0.4 + 0.6 * vel;
      setScreen("cochlee"); setKind(k); setF(fr); setLvl(Math.round(20 + 70 * vel));
      if (!audio.playing) { startVoices(components(k, fr)); audio.start(stopVoices); }
    },
    noteOff: (n) => {
      midiHeld.current = midiHeld.current.filter((x) => x !== n);
      const h = midiHeld.current;
      if (h.length) { midiBase.current = midiToHz(h[h.length - 1]!); setF(midiF()); }
      else if (audio.playing) audio.stop();
    },
    bend: (st) => { midiBend.current = st; if (midiHeld.current.length) setF(midiF()); },
  }, { hint: "Une touche envoie ce sinus dans la cochlée déroulée : la place de Greenwood se déplace ; la vélocité règle le niveau simulé ; le pitch bend affine la fréquence. Fréquence ramenée par octaves dans la plage du curseur.", bendRange: 2 });
  useEffect(() => {
    if (!audio.playing) return;
    const same = voices.current.length === comps.length;
    if (same) { const c = audioCtx(); voices.current.forEach((v, i) => v.o.frequency.setTargetAtTime(comps[i]!.f, c.currentTime, 0.01)); }
    else { stopVoices(); startVoices(comps); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comps]);
  useEffect(() => { if (screen === "coupe" && audio.playing) audio.stop(); }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ dessin de la cochlée déroulée
  const env = useRef({ key: "", n: 0, xs: new Float32Array(0), A: [] as Float32Array[], P: [] as Float32Array[], peak: 1 });
  const draw = (t: number) => {
    const g = ctx(); if (!g || size.w < 10 || screen !== "cochlee") return;
    const { w, h } = size, narrow = w < 600;
    g.clearRect(0, 0, w, h);
    const padL = 16, padR = 16, x0 = padL + (narrow ? 0 : 30), x1 = w - padR - (narrow ? 0 : 30);
    const X = (s: number) => x0 + (s / BM_MM) * (x1 - x0);
    const yMid = h * 0.44, amp = Math.min(h * 0.28, 170);
    // enveloppes (recalculées quand les paramètres changent)
    const n = Math.max(80, Math.floor((x1 - x0) / 2));
    const key = `${n}|${comps.map((c) => c.f.toFixed(1)).join(",")}|${active}|${lvl}`;
    if (key !== env.current.key) {
      const xs = new Float32Array(n + 1);
      const A: Float32Array[] = [], P: Float32Array[] = [];
      // référence d'affichage FIXE : pic actif d'un son de même niveau → on voit le pic s'effondrer sans ampli
      // référence : maximum de l'enveloppe ACTIVE d'une composante seule, au même niveau
      let ref = -999;
      for (let i = 0; i <= 400; i++) ref = Math.max(ref, envDb((i / 400) * BM_MM, comps[0]!.f, true, lvl));
      let peak = 0;
      for (const c of comps) {
        const a = new Float32Array(n + 1), p = new Float32Array(n + 1);
        for (let i = 0; i <= n; i++) {
          const s = (i / n) * BM_MM; xs[i] = s;
          const lin = c.a * Math.pow(10, (envDb(s, c.f, active, lvl) - ref) / 20);
          a[i] = Math.sqrt(lin);                         // affichage compressé (racine carrée)
          p[i] = phaseAt(s, c.f);
        }
        A.push(a); P.push(p);
      }
      for (let i = 0; i <= n; i++) { let s = 0; for (const a of A) s += a[i]!; peak = Math.max(peak, s); }
      env.current = { key, n, xs, A, P, peak: Math.max(1, peak) };
    }
    const E = env.current, norm = 1 / E.peak;
    // conduit : rampe vestibulaire / tympanique stylisées + membrane qui s'élargit
    g.fillStyle = "rgba(231,220,193,.05)"; g.strokeStyle = C.line2; g.lineWidth = 1;
    g.beginPath(); g.roundRect(x0 - 8, yMid - amp - 26, x1 - x0 + 16, 2 * amp + 52, 14); g.fill(); g.stroke();
    g.beginPath();
    for (let i = 0; i <= 40; i++) { const s = (i / 40) * BM_MM, wdt = 1 + 5 * (s / BM_MM); const x = X(s); if (i === 0) g.moveTo(x, yMid - wdt); else g.lineTo(x, yMid - wdt); }
    for (let i = 40; i >= 0; i--) { const s = (i / 40) * BM_MM, wdt = 1 + 5 * (s / BM_MM); g.lineTo(X(s), yMid + wdt); }
    g.closePath(); g.fillStyle = "rgba(214,172,85,.18)"; g.fill();
    // enveloppe (± somme des amplitudes)
    g.setLineDash([5, 4]); g.strokeStyle = C.gold; g.lineWidth = 1.2;
    for (const sg of [1, -1]) {
      g.beginPath();
      for (let i = 0; i <= E.n; i++) { let s = 0; for (const a of E.A) s += a[i]!; const y = yMid - sg * s * norm * amp; const x = X(E.xs[i]!); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    }
    g.setLineDash([]);
    // onde instantanée (ralentie : 0,8 cycle affiché par seconde)
    const W = 2 * Math.PI * 0.8 * t;
    g.strokeStyle = C.phos; g.lineWidth = 2.2; g.shadowColor = C.phosGlow; g.shadowBlur = 8;
    g.beginPath();
    for (let i = 0; i <= E.n; i++) {
      let u = 0;
      for (let k = 0; k < E.A.length; k++) u += E.A[k]![i]! * Math.cos(W * (1 + 0.07 * k) - E.P[k]![i]!);
      const x = X(E.xs[i]!), y = yMid - u * norm * amp;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke(); g.shadowBlur = 0;
    // repères : base / apex
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom";
    const top = yMid - amp - 30;
    g.textAlign = "left"; g.fillText(narrow ? "BASE · AIGUS" : "BASE (FENÊTRE OVALE) · AIGUS · ÉTROITE ET RAIDE", x0 - 8, top);
    g.textAlign = "right"; g.fillText(narrow ? "APEX · GRAVES" : "APEX (HÉLICOTRÈME) · GRAVES · LARGE ET SOUPLE", x1 + 8, top);
    // maxima (un par composante résolue) : position et fréquence
    const peaks = comps.map((c, k) => {
      const a = E.A[k]!; let bi = 0; for (let i = 1; i <= E.n; i++) if (a[i]! > a[bi]!) bi = i;
      return { f: c.f, s: E.xs[bi]!, v: a[bi]! * norm };
    }).filter((p) => p.v > 0.12);
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "left";
    const placed: { a: number; b: number; row: number }[] = [];
    for (const p of peaks.sort((a, b) => a.s - b.s)) {
      const x = X(p.s);
      g.strokeStyle = "rgba(95,227,200,.45)"; g.lineWidth = 1; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(x, yMid + amp * 0.3); g.lineTo(x, yMid + amp + 12); g.stroke(); g.setLineDash([]);
      const lab = `${fmtHz(p.f)} · ${fmt(p.s, 1)} mm`, tw = g.measureText(lab).width;
      let lx = Math.max(x0 - 8, Math.min(x1 + 8 - tw, x - tw / 2));
      let row = 0; while (placed.some((q) => q.row === row && lx < q.b + 8 && lx + tw > q.a - 8)) row++;
      if (row > 2) continue;
      placed.push({ a: lx, b: lx + tw, row });
      g.fillStyle = C.phos; g.fillText(lab, lx, yMid + amp + 14 + row * 15);
    }
    // axes : mm depuis la base (haut) et fréquence caractéristique (bas)
    const yA = Math.min(h - 34, yMid + amp + 72);
    g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yA); g.lineTo(x1, yA); g.stroke();
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom"; g.textAlign = "left";
    g.fillText("FRÉQUENCE CARACTÉRISTIQUE (GREENWOOD)", x0, yA - 4);
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top";
    const ticks = narrow ? [16000, 4000, 1000, 250, 50] : [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20];
    let lastR = -1e9;
    for (const ft of ticks) {
      if (ft > F_MAX || ft < F_MIN * 0.99) continue;
      const x = X(sOf(ft)); g.strokeStyle = C.gold; g.beginPath(); g.moveTo(x, yA); g.lineTo(x, yA + 4); g.stroke();
      const lab = ft >= 1000 ? `${fmt(ft / 1000, 0)} k` : `${ft}`, tw = g.measureText(lab).width;
      const lx = Math.max(x0 - 8, Math.min(x1 + 8 - tw, x - tw / 2));
      if (lx < lastR + 6) continue;
      g.fillStyle = C.goldB; g.fillText(lab, lx, yA + 7); lastR = lx + tw;
    }
    g.textAlign = "right"; g.fillStyle = C.soft; g.fillText("Hz", x1 + 8, yA + 21 > h - 12 ? yA + 7 : yA + 21);
    g.textAlign = "left";
  };
  useAnimation(draw, screen === "cochlee", { fps: 30, visRef: wrapRef });

  const main = comps[0]!;
  const fLo = Math.min(...comps.map((c) => c.f)), fHi = Math.max(...comps.map((c) => c.f));
  const slow = fLo === fHi ? fmt(fLo / 0.8, 0) : `${fmt(fLo / 0.8, 0)} à ${fmt(fHi / 0.8, 0)}`;
  const sMain = sOf(kind === "trois" ? 1000 : f);

  return (
    <Frame id="S43"
      readouts={screen === "coupe" ? <>
        <Metric label="Résonance du conduit" value={`≈ ${fmt(fCanal / 1000, 1)} kHz`} />
        <Metric label="Pression tympan → platine (idéal)" value={`× ${fmt(pressGain, 0)}`} unit={`+${fmt(20 * Math.log10(pressGain), 0)} dB`} tone="phos" />
      </> : <>
        <Metric label={kind === "trois" ? "Sons" : kind === "complexe" ? "Fondamentale" : "Fréquence"} value={kind === "trois" ? "0,25 · 1 · 4 kHz" : fmtHz(main.f)} tone="phos" />
        <Metric label="Place de Greenwood" value={kind === "trois" ? comps.map((c) => fmt(sOf(c.f), 1)).join(" · ") : fmt(sMain, 1)} unit="mm de la base" />
        <Metric label="Gain actif local (déplacement)" value={active ? `≈ ${fmt(activeGain(lvl), 0)} dB` : "coupé"} />
      </>}
      controls={<>
        <Choice label="Écran" value={screen} onChange={setScreen}
          options={[{ value: "coupe", label: "1 · La coupe" }, { value: "cochlee", label: "2 · La cochlée déroulée" }]} />
        {screen === "coupe" ? <>
          <div className="sv-choice__b" role="group" aria-label="Organes">
            {ORGANS.map((o) => (
              <button key={o.id} type="button" aria-pressed={sel === o.id} className={sel === o.id ? "is-on" : ""} onClick={() => setSel(o.id)}>{o.n} · {o.name}</button>
            ))}
          </div>
          {organ ? (
            <Group title={`${organ.n} · ${organ.name} · oreille ${organ.zone === "cerveau" ? "interne → cerveau" : organ.zone}`}>
              <p className="sv-note" style={{ color: C.parch, fontSize: "0.95rem" }}>{organ.role}</p>
              <table className="sv-table"><tbody>
                {organ.data.map((d) => <tr key={d.k}><th scope="row">{d.k}</th><td className="num" style={{ textAlign: "right" }}>{d.v}</td></tr>)}
              </tbody></table>
            </Group>
          ) : null}
          <Button primary onClick={() => setScreen("cochlee")}>Dérouler la cochlée →</Button>
        </> : <>
          <Choice label="Son envoyé" value={kind} onChange={(k) => { setKind(k); if (k === "complexe") setF(200); else if (k === "sinus") setF(1000); }}
            options={[{ value: "sinus", label: "Un sinus" }, { value: "trois", label: "Trois sinus" }, { value: "complexe", label: "Son complexe" }]} />
          {kind !== "trois" ? <Range label={kind === "complexe" ? "Fondamentale" : "Fréquence"} value={f} min={kind === "complexe" ? 60 : 30} max={kind === "complexe" ? 1000 : 16000} log onChange={setF} format={(v) => fmtHz(v)} /> : null}
          <Range label="Niveau simulé" value={lvl} min={20} max={90} step={1} onChange={setLvl} format={(v) => `${fmt(v, 0)} dB SPL`} />
          <Toggle label="Amplificateur actif (cellules ciliées externes)" on={active} onChange={setActive} />
          <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Écouter ce son" />
          <Note>Le niveau simulé règle le modèle, pas le volume : le son joué reste modéré.</Note>
        </>}
      </>}
      below={screen === "cochlee" ? <Legend items={[
        { color: C.phos, label: "membrane basilaire à un instant (onde progressive, ralentie)" },
        { color: C.gold, label: "enveloppe de l'onde (Békésy)", dash: true },
      ]} /> : <Note>Survolez ou touchez un organe (ou choisissez-le dans la liste) : sa fiche s'affiche. Le trajet du son se lit de gauche à droite.</Note>}
      limits={screen === "coupe"
        ? <>Coupe schématique, proportions arrangées pour la lisibilité : la cochlée réelle tient dans un pois, les osselets mesurent quelques millimètres. Le « × {fmt(pressGain, 0)} » est un gain de pression calculé pour un transformateur idéal (rapport des surfaces tympan / platine × levier), sans pertes et indépendant de la fréquence ; le débit de vibration baisse du même facteur, si bien que la puissance transmise n'augmente pas. Mesuré sur os temporaux, le gain de pression de l'oreille moyenne est plus faible et varie avec la fréquence. Le « 0,1 % » compare une onde plane arrivant de l'air sur une étendue d'eau : un repère d'ordre de grandeur, pas l'impédance d'entrée réelle de la cochlée.</>
        : <>Modèle d'enveloppe illustratif, pas une simulation hydrodynamique : la position du maximum suit la carte de Greenwood (paramètres humains), mais la forme, la phase et le gain de l'amplificateur (≈ 5 à 45 dB de déplacement local selon le niveau) sont des ordres de grandeur. La cochlée sépare dans l'espace certaines composantes fréquentielles, ce qui évoque une analyse spectrale ; ce n'est pas une FFT : c'est une banque de filtres vivante, active, non linéaire, dont la réponse dépend du niveau et du temps. L'amplitude est affichée en racine carrée et le mouvement est ralenti environ {slow} fois ; le vrai déplacement se compte en nanomètres. Le son joué ne dépasse pas 16 kHz et reste à niveau modéré. Au clavier MIDI, la fréquence est ramenée par octaves dans la plage du curseur (30 Hz–16 kHz, ou 60–1000 Hz pour la fondamentale d'un son complexe) ; la vélocité règle le niveau simulé du modèle, pas le volume.</>}
    >
      <div ref={svgBox.ref} style={{ padding: "6px 4px 2px", display: screen === "coupe" ? "block" : "none" }}>
        <EarSection sel={sel} setSel={setSel} width={svgBox.w} />
      </div>
      {/* le canvas reste monté (useCanvas s'attache au montage) ; il est seulement masqué sur l'écran 1 */}
      <div style={{ display: screen === "cochlee" ? "block" : "none" }}>
        <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 600 ? 1.05 : 1.9} minH={320}
          label={`Cochlée déroulée : ${comps.length} composante(s) ; maximum principal à ${fmt(sMain, 1)} mm de la base.`} />
      </div>
    </Frame>
  );
}
