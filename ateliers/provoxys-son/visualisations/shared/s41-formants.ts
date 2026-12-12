// Voix source-filtre (S41, S42) : table des voyelles, source glottique, résonateurs de formants.
//
// VOYELLES — valeurs moyennes de voix d'hommes adultes, français, d'après Calliope
//   (J.-P. Tubach éd., « La parole et son traitement automatique », Masson, 1989),
//   reprises au tableau 1 de Georgeton, Paillereau, Landron, Gao & Kamiyama,
//   « Analyse formantique des voyelles orales du français en contexte isolé »,
//   JEP-TALN-RECITAL 2012 (https://aclanthology.org/F12-1019.pdf).
//   F4 de [i] : la source imprime la même valeur que F3 (3 389 Hz), manifestement une
//   coquille ; on prend 3 800 Hz, ordre de grandeur des autres corpus.
//
// SOURCE — impulsion glottique de Rosenberg (1971, type B) : ouverture en cosinus
//   surélevé (40 % de la période), fermeture en quart de cosinus (16 %), phase close.
//   On utilise sa DÉRIVÉE : le rayonnement aux lèvres dérive le débit (+6 dB/octave),
//   c'est donc ce que l'on entend (Fant 1960).
//
// FILTRE — résonateurs numériques de Klatt (1980) en cascade :
//   y[n] = A x[n] + B y[n−1] + C y[n−2],  C = −e^{−2πBT},  B = 2e^{−πBT}cos(2πFT),  A = 1 − B − C.
//   Gain 1 (0 dB) en continu, pic à F de largeur B.

export type VowelId = "i" | "e" | "ɛ" | "a" | "ɔ" | "o" | "u" | "y";
export type Vowel = { id: VowelId; ipa: string; ex: string; F: [number, number, number, number] };

export const VOWELS: readonly Vowel[] = [
  { id: "i", ipa: "[i]", ex: "lit", F: [306, 2456, 3389, 3800] },
  { id: "e", ipa: "[e]", ex: "blé", F: [417, 2351, 3128, 4161] },
  { id: "ɛ", ipa: "[ɛ]", ex: "lait", F: [660, 2080, 2954, 4231] },
  { id: "a", ipa: "[a]", ex: "patte", F: [788, 1503, 2737, 3950] },
  { id: "ɔ", ipa: "[ɔ]", ex: "port", F: [634, 1180, 2690, 3950] },
  { id: "o", ipa: "[o]", ex: "peau", F: [461, 855, 2756, 3805] },
  { id: "u", ipa: "[u]", ex: "loup", F: [311, 804, 2485, 3550] },
  { id: "y", ipa: "[y]", ex: "lu", F: [305, 2046, 2535, 3570] },
];
export const vowelById = (id: VowelId) => VOWELS.find((v) => v.id === id)!;

/** Cinquième formant (fixe) et largeurs de bande usuelles (ordre de grandeur, Klatt 1980). */
export const F5 = 4500;
export const BW: [number, number, number, number, number] = [80, 100, 140, 200, 280];
/** « Formant du chanteur » (Sundberg 1974) : F3, F4, F5 resserrés vers 2,5–3 kHz. */
export const SINGER: [number, number, number] = [2550, 2850, 3150];
export const SINGER_BW: [number, number, number] = [170, 190, 220];

/** Formants effectifs (F1…F5) et largeurs de bande, selon le mode chanteur. */
export function tract(F: readonly number[], singer: boolean): { F: number[]; B: number[] } {
  if (!singer) return { F: [F[0]!, F[1]!, F[2]!, F[3]!, F5], B: [...BW] };
  // F2 d'un [i] ou d'un [e] peut dépasser le groupe : on le laisse sous F3.
  const f2 = Math.min(F[1]!, SINGER[0] - 250);
  return { F: [F[0]!, f2, SINGER[0], SINGER[1], SINGER[2]], B: [BW[0], BW[1], SINGER_BW[0], SINGER_BW[1], SINGER_BW[2]] };
}

// ------------------------------------------------------------------ source

export const ROS_TP = 0.4, ROS_TN = 0.16;

/** Dérivée du débit glottique de Rosenberg, phase p ∈ [0,1), unité : par période. */
export function rosenbergDeriv(p: number): number {
  if (p < ROS_TP) return 0.5 * (Math.PI / ROS_TP) * Math.sin((Math.PI * p) / ROS_TP);
  if (p < ROS_TP + ROS_TN) return -(Math.PI / (2 * ROS_TN)) * Math.sin((Math.PI * (p - ROS_TP)) / (2 * ROS_TN));
  return 0;
}
/** Débit glottique lui-même (0 → 1), pour le dessin de l'onde source. */
export function rosenbergFlow(p: number): number {
  if (p < ROS_TP) return 0.5 * (1 - Math.cos((Math.PI * p) / ROS_TP));
  if (p < ROS_TP + ROS_TN) return Math.cos((Math.PI * (p - ROS_TP)) / (2 * ROS_TN));
  return 0;
}

let harm: Float32Array | null = null;
/** Amplitude (dB, harmonique 1 = 0 dB) des harmoniques n = 1…N de la dérivée de Rosenberg. */
export function sourceHarmonicsDb(): Float32Array {
  if (harm) return harm;
  const M = 8192, N = 600;
  const x = new Float64Array(M);
  for (let i = 0; i < M; i++) x[i] = rosenbergDeriv(i / M);
  const out = new Float32Array(N + 1);
  let ref = 1;
  for (let n = 1; n <= N; n++) {
    let re = 0, im = 0;
    for (let i = 0; i < M; i++) { const a = (2 * Math.PI * n * i) / M; re += x[i]! * Math.cos(a); im -= x[i]! * Math.sin(a); }
    const m = Math.hypot(re, im) / M;
    if (n === 1) ref = m;
    out[n] = 20 * Math.log10(Math.max(1e-9, m / ref));
  }
  harm = out;
  return out;
}

// ------------------------------------------------------------------ filtre

export type Reso = { a: number; b: number; c: number };
export function klatt(F: number, B: number, fs: number): Reso {
  const T = 1 / fs;
  const c = -Math.exp(-2 * Math.PI * B * T);
  const b = 2 * Math.exp(-Math.PI * B * T) * Math.cos(2 * Math.PI * F * T);
  return { a: 1 - b - c, b, c };
}

/** Réponse en amplitude (dB) de la cascade de résonateurs à la fréquence f. */
export function tractDb(F: readonly number[], B: readonly number[], f: number, fs: number): number {
  const w = (2 * Math.PI * f) / fs;
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  let db = 0;
  for (let k = 0; k < F.length; k++) {
    const r = klatt(F[k]!, B[k]!, fs);
    // 1 − b e^{−jω} − c e^{−2jω}
    const re = 1 - r.b * c1 - r.c * c2, im = r.b * s1 + r.c * s2;
    db += 20 * Math.log10(Math.abs(r.a) / Math.max(1e-12, Math.hypot(re, im)));
  }
  return db;
}

/** Spectre moyen SCHÉMATIQUE d'un orchestre : maximum vers 400–500 Hz, pente d'environ −10 dB/octave au-dessus
 *  (allure de la figure de Sundberg, 1977 ; pas une mesure). */
export function orchestraDb(f: number): number {
  const lo = 1 / Math.sqrt(1 + Math.pow(150 / Math.max(1, f), 4));
  const hi = 1 / Math.pow(1 + Math.pow(f / 500, 2), 0.83);
  return 20 * Math.log10(lo * hi + 1e-9);
}

/** Synthèse hors temps réel (pour le dessin de l'onde) : n échantillons, régime établi. */
export function synthOffline(f0: number, F: readonly number[], B: readonly number[], fs: number, n: number, settle = 0.08, tiltFa = 0): Float32Array {
  const rs = F.map((f, k) => klatt(f, B[k]!, fs));
  // tiltFa > 0 : passe-bas de phase de retour de la voix naturelle (même filtre que le worklet)
  const ta = tiltFa > 0 ? Math.exp((-2 * Math.PI * tiltFa) / fs) : 0;
  let tl = 0;
  const y1 = new Float64Array(rs.length), y2 = new Float64Array(rs.length);
  const skip = Math.floor(settle * fs);
  const out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < skip + n; i++) {
    let x = rosenbergDeriv(ph);
    if (ta) { tl = (1 - ta) * x + ta * tl; x = tl; }
    ph += f0 / fs; if (ph >= 1) ph -= 1;
    for (let k = 0; k < rs.length; k++) {
      const r = rs[k]!;
      const y = r.a * x + r.b * y1[k]! + r.c * y2[k]!;
      y2[k] = y1[k]!; y1[k] = y; x = y;
    }
    if (i >= skip) out[i - skip] = x;
  }
  return out;
}

/** Voyelle de référence la plus proche dans le plan (log F1, log F2). */
export function nearestVowel(f1: number, f2: number, scale = 1): { v: Vowel; d: number } {
  let best = VOWELS[0]!, bd = Infinity;
  for (const v of VOWELS) {
    const d = Math.hypot(Math.log(f1 / (v.F[0] * scale)) * 1.6, Math.log(f2 / (v.F[1] * scale)));
    if (d < bd) { bd = d; best = v; }
  }
  return { v: best, d: bd };
}

/** F3, F4 interpolés (inverse des distances) pour un point libre (F1, F2) du plan. */
export function interpHigh(f1: number, f2: number): [number, number] {
  let w = 0, a = 0, b = 0;
  for (const v of VOWELS) {
    const d = Math.hypot(Math.log(f1 / v.F[0]) * 1.6, Math.log(f2 / v.F[1])) + 1e-3;
    const k = 1 / (d * d);
    w += k; a += k * v.F[2]; b += k * v.F[3];
  }
  return [a / w, b / w];
}

// ------------------------------------------------------------------ voix naturelle
//
// Une source PARFAITEMENT périodique sonne « machine » : aucune voix humaine ne répète deux
// fois exactement la même période. Le mode « voix naturelle » ajoute, dans cet ordre :
//
// 1. FLUTTER — lente fluctuation de f0, somme de trois sinus à 12,7 ; 7,1 et 4,7 Hz :
//      Δf0 = (FL/50)·(f0/100)·[sin 2π·12,7t + sin 2π·7,1t + sin 2π·4,7t]  (Hz), FL = 25.
//    Klatt, D. H. & Klatt, L. C. (1990), « Analysis, synthesis, and perception of voice quality
//    variations among female and male talkers », J. Acoust. Soc. Am. 87 (2), p. 820-857 (KLSYN88).
// 2. JITTER et SHIMMER — à chaque période, une petite variation aléatoire de la durée
//    (écart-type 0,4 %) et de l'amplitude (écart-type 3 %, ≈ 0,25 dB) : ordres de grandeur d'une
//    voix saine (jitter local < 1 %, shimmer local de quelques dixièmes de dB).
// 3. VIBRATO — seulement avec le « formant du chanteur » : 5,5 Hz, ± 1,5 % (≈ ± 26 cents).
//    Un chanteur lyrique va souvent plus loin (± 50 à 100 cents) ; on reste discret.
// 4. SOUFFLE — bruit d'aspiration injecté à l'entrée du conduit, modulé par l'ouverture de la
//    glotte (plus fort quand elle est ouverte), comme dans KLSYN88.
// 5. PHASE DE RETOUR — la glotte ne se ferme pas instantanément : dans le modèle LF (Fant,
//    Liljencrants & Lin, 1985, « A four-parameter model of glottal flow », STL-QPSR 26 (4),
//    p. 1-13), la phase de retour exponentielle de durée Ta agit comme un filtre passe-bas du
//    premier ordre de coupure Fa = 1/(2π·Ta). On garde l'impulsion de Rosenberg et on lui
//    applique ce passe-bas (Fa = 2 kHz, Ta ≈ 0,08 ms) : aigus un peu moins durs. Ce filtre est
//    DESSINÉ dans le spectre de la source (`sourceTiltDb`) ; les micro-variations 1-4 ne le sont pas.
// 6. PETITE PIÈCE — réverbération courte (réseau de quatre lignes à retard, TR60 ≈ 0,3 s,
//    faible niveau) : une voix entendue sans aucune pièce autour sonne, elle aussi, artificielle.
//
// La « voix brute » coupe 1 à 6 : c'est l'ancienne source, strictement périodique, sans pièce.

/** Coupure du passe-bas de phase de retour (voix naturelle). */
export const RETURN_FA = 2000;

/** Atténuation (dB, ≤ 0) du passe-bas de phase de retour à la fréquence f (filtre numérique du worklet). */
export function sourceTiltDb(f: number, fs: number, fa = RETURN_FA): number {
  const a = Math.exp((-2 * Math.PI * fa) / fs), w = (2 * Math.PI * f) / fs;
  const re = 1 - a * Math.cos(w), im = a * Math.sin(w);
  return 20 * Math.log10((1 - a) / Math.hypot(re, im));
}

// ------------------------------------------------------------------ worklet

export const VOICE_WORKLET = "s41-voice";
export type VoiceMsg = {
  f0?: number; F?: number[]; B?: number[]; whisper?: number; gain?: number;
  orchestra?: number; on?: boolean;
  /** 1 = voix naturelle (micro-variations, souffle, phase de retour, pièce) ; 0 = voix brute. */
  natural?: number;
  /** Profondeur relative du vibrato (0,015 = ± 1,5 %), active en voix naturelle seulement. */
  vibrato?: number;
  /** Niveau de la petite pièce (0 à 1, défaut 1), en voix naturelle seulement. */
  room?: number;
};

/**
 * Processeur audio autonome (sérialisé par loadWorklet : AUCUNE référence extérieure,
 * pas de champ de classe, pas d'opérateur ** — esbuild les transformerait en appels d'aide
 * hors de portée). Source de Rosenberg dérivée (discontinuité de fermeture corrigée par
 * polyBLEP) ou bruit ; voix naturelle (voir plus haut) ; cascade de 5 résonateurs de Klatt ;
 * bruit « orchestre » optionnel ; petite pièce ; paramètres lissés.
 */
export function voiceWorklet() {
  type St = {
    f0: number; tf0: number; F: number[]; tF: number[]; B: number[]; tB: number[];
    wh: number; twh: number; g: number; tg: number; orc: number; torc: number;
    nat: number; tnat: number; vib: number; tvib: number; room: number; troom: number;
    ph: number; t: number; jit: number; shim: number; tl: number;
    y1: number[]; y2: number[]; ca: number[]; cb: number[]; cc: number[];
    seed: number; l1: number; l2: number; h1: number; dead: boolean; fresh: boolean;
    dl: Float32Array[]; di: number[]; dlp: number[]; dg: number[]; tail: number;
  };
  const G = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    registerProcessor: (n: string, c: unknown) => void;
    sampleRate: number;
  };
  const states = new WeakMap<object, St>();
  const TWO_PI = 2 * Math.PI;
  class VoiceProc extends G.AudioWorkletProcessor {
    constructor() {
      super();
      const fs = G.sampleRate;
      // petite pièce : quatre lignes à retard de longueurs premières entre elles (≈ 23 à 41 ms)
      const lens = [1031, 1327, 1523, 1801].map((L) => Math.max(8, Math.round((L * fs) / 44100)));
      const RT = 0.3;
      const st: St = {
        f0: 120, tf0: 120, F: [788, 1503, 2737, 3950, 4500], tF: [788, 1503, 2737, 3950, 4500],
        B: [80, 100, 140, 200, 280], tB: [80, 100, 140, 200, 280], wh: 0, twh: 0, g: 0, tg: 0, orc: 0, torc: 0,
        nat: 1, tnat: 1, vib: 0, tvib: 0, room: 1, troom: 1,
        ph: 0, t: 0, jit: 0, shim: 1, tl: 0,
        y1: [0, 0, 0, 0, 0], y2: [0, 0, 0, 0, 0], ca: [0, 0, 0, 0, 0], cb: [0, 0, 0, 0, 0], cc: [0, 0, 0, 0, 0],
        seed: 22222, l1: 0, l2: 0, h1: 0, dead: false, fresh: true,
        dl: lens.map((L) => new Float32Array(L)), di: [0, 0, 0, 0], dlp: [0, 0, 0, 0],
        dg: lens.map((L) => Math.pow(10, (-3 * L) / (RT * fs))), tail: 0,
      };
      states.set(this, st);
      this.port.onmessage = (e: MessageEvent) => {
        const m = e.data as {
          f0?: number; F?: number[]; B?: number[]; whisper?: number; gain?: number; orchestra?: number; on?: boolean;
          natural?: number; vibrato?: number; room?: number;
        };
        if (m.f0 !== undefined) st.tf0 = m.f0;
        if (m.F) st.tF = m.F.slice(0, 5);
        if (m.B) st.tB = m.B.slice(0, 5);
        if (m.whisper !== undefined) st.twh = m.whisper;
        if (m.orchestra !== undefined) st.torc = m.orchestra;
        if (m.natural !== undefined) st.tnat = m.natural;
        if (m.vibrato !== undefined) st.tvib = m.vibrato;
        if (m.room !== undefined) st.troom = m.room;
        if (m.gain !== undefined) st.tg = m.gain;
        if (m.on === false) { st.tg = 0; st.dead = true; }
        if (st.fresh && m.gain !== undefined && m.gain > 0) {
          // premier son : on part directement des bonnes valeurs (pas de glissement depuis [a])
          st.fresh = false;
          st.F = st.tF.slice(); st.B = st.tB.slice();
          st.wh = st.twh; st.orc = st.torc; st.nat = st.tnat; st.vib = st.tvib; st.room = st.troom;
          // attaque naturelle : f0 part un peu plus bas et rejoint sa cible (≈ 25 ms)
          st.f0 = st.tf0 * (1 - 0.05 * st.nat);
        }
      };
    }
    process(_in: Float32Array[][], outs: Float32Array[][]) {
      const st = states.get(this)!;
      const out = outs[0]?.[0];
      if (!out) return true;
      const fs = G.sampleRate, n = out.length, T = 1 / fs;
      // lissage par bloc (≈ 25 ms)
      const k = 1 - Math.exp(-n / (0.025 * fs));
      st.f0 += (st.tf0 - st.f0) * k; st.wh += (st.twh - st.wh) * k; st.orc += (st.torc - st.orc) * k;
      st.nat += (st.tnat - st.nat) * k; st.vib += (st.tvib - st.vib) * k; st.room += (st.troom - st.room) * k;
      const a = st.ca, b = st.cb, c = st.cc;
      for (let j = 0; j < 5; j++) {
        st.F[j]! += (st.tF[j]! - st.F[j]!) * k; st.B[j]! += (st.tB[j]! - st.B[j]!) * k;
        c[j] = -Math.exp(-2 * Math.PI * st.B[j]! * T);
        b[j] = 2 * Math.exp(-Math.PI * st.B[j]! * T) * Math.cos(2 * Math.PI * st.F[j]! * T);
        a[j] = 1 - b[j]! - c[j]!;
      }
      const TP = 0.4, TN = 0.16, TC = TP + TN, H = Math.PI / (2 * TN);
      const nat = st.nat, vib = st.vib, f0 = st.f0;
      // attaque ≈ 35 ms, extinction ≈ 60 ms (constantes de temps)
      const gStep = 1 - Math.exp(-1 / ((st.tg > st.g ? 0.035 : 0.06) * fs));
      const lpk = 1 - Math.exp((-2 * Math.PI * 500) / fs);
      const tiltA = Math.exp((-2 * Math.PI * 2000) / fs);      // phase de retour, Fa = 2 kHz
      const flA = 0.5 * (f0 / 100);                           // flutter de Klatt, FL = 25
      const dampK = 1 - Math.exp((-2 * Math.PI * 4500) / fs);  // amortissement des aigus dans la pièce
      const roomAmt = 0.2 * nat * st.room;
      const dl = st.dl, di = st.di, dlp = st.dlp, dg = st.dg;
      let tail = 0;
      for (let i = 0; i < n; i++) {
        // --- hauteur instantanée
        const tt = st.t; st.t += T; if (st.t > 1000) st.t -= 1000;
        const fl = flA * (Math.sin(TWO_PI * 12.7 * tt) + Math.sin(TWO_PI * 7.1 * tt) + Math.sin(TWO_PI * 4.7 * tt));
        const fi = f0 * (1 + nat * (st.jit + vib * Math.sin(TWO_PI * 5.5 * tt))) + nat * fl;
        const dt = fi / fs;
        // --- dérivée du débit de Rosenberg (+ polyBLEP à la fermeture, saut de +H)
        const p = st.ph;
        let v = 0, flow = 0;
        if (p < TP) { const s = Math.sin((Math.PI * p) / TP); v = 0.5 * (Math.PI / TP) * s; flow = 0.5 * (1 - Math.cos((Math.PI * p) / TP)); }
        else if (p < TC) { const u = (Math.PI * (p - TP)) / (2 * TN); v = -H * Math.sin(u); flow = Math.cos(u); }
        let t = p - TC; if (t < -0.5) t += 1; else if (t >= 0.5) t -= 1;
        if (t >= 0 && t < dt) { const x = t / dt; v += (H / 2) * (x + x - x * x - 1); }
        else if (t < 0 && t > -dt) { const x = t / dt; v += (H / 2) * (x * x + x + x + 1); }
        st.ph += dt;
        if (st.ph >= 1) {
          st.ph -= 1;
          // nouvelle période : jitter (durée) et shimmer (amplitude), gaussiennes approchées
          let s0 = st.seed, u1 = 0, u2 = 0;
          for (let q = 0; q < 6; q++) {
            s0 ^= s0 << 13; s0 ^= s0 >>> 17; s0 ^= s0 << 5;
            if (q < 3) u1 += (s0 >>> 0) / 4294967296; else u2 += (s0 >>> 0) / 4294967296;
          }
          st.seed = s0;
          // somme de 3 uniformes : écart-type 0,5 → × 2 pour un écart-type ≈ 1
          st.jit = 0.004 * 2 * (u1 - 1.5);
          st.shim = 1 + nat * 0.03 * 2 * (u2 - 1.5);
        }
        v *= st.shim;
        // --- phase de retour : passe-bas du 1er ordre (Fa = 2 kHz), dosé par `nat`
        st.tl = (1 - tiltA) * v + tiltA * st.tl;
        v += nat * (st.tl - v);
        // --- bruits (xorshift)
        let s = st.seed; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; st.seed = s;
        const wn = ((s >>> 0) / 4294967296) * 2 - 1;
        // souffle : bruit d'aspiration modulé par l'ouverture de la glotte
        const asp = nat * wn * 0.008 * (0.3 + 0.7 * flow);
        let x = (1 - st.wh) * (v * 0.015 + asp) + st.wh * wn * 0.12;
        for (let j = 0; j < 5; j++) {
          const y = a[j]! * x + b[j]! * st.y1[j]! + c[j]! * st.y2[j]!;
          st.y2[j] = st.y1[j]!; st.y1[j] = y; x = y;
        }
        // orchestre schématique : bruit passe-bas (deux pôles à 500 Hz) moins un passe-haut doux
        let s2 = st.seed; s2 ^= s2 << 13; s2 ^= s2 >>> 17; s2 ^= s2 << 5; st.seed = s2;
        const wn2 = ((s2 >>> 0) / 4294967296) * 2 - 1;
        st.l1 += (wn2 - st.l1) * lpk; st.l2 += (st.l1 - st.l2) * lpk;
        const hp = st.l2 - st.h1; st.h1 += hp * 0.02;
        st.g += (st.tg - st.g) * gStep;
        const dry = st.g * (x + st.orc * hp * 1.4);
        // --- petite pièce : réseau de 4 lignes à retard, matrice de Householder, aigus amortis
        const o0 = dl[0]![di[0]!]!, o1 = dl[1]![di[1]!]!, o2 = dl[2]![di[2]!]!, o3 = dl[3]![di[3]!]!;
        const hs = 0.5 * (o0 + o1 + o2 + o3);
        for (let q = 0; q < 4; q++) {
          const o = q === 0 ? o0 : q === 1 ? o1 : q === 2 ? o2 : o3;
          dlp[q] = dlp[q]! + (o - hs - dlp[q]!) * dampK;
          const inj = (q & 1 ? -dry : dry) * 0.5;
          dl[q]![di[q]!] = inj + dg[q]! * dlp[q]!;
          di[q] = di[q]! + 1 >= dl[q]!.length ? 0 : di[q]! + 1;
        }
        const wet = (o0 - o1 + o2 - o3) * 0.5;
        const y = dry + roomAmt * wet;
        const aw = wet < 0 ? -wet : wet; if (aw > tail) tail = aw;
        out[i] = y;
      }
      st.tail = tail;
      for (let ch = 1; ch < (outs[0]?.length ?? 0); ch++) outs[0]![ch]!.set(out);
      // arrêt demandé, fondu et queue de réverbération terminés : le processeur se libère
      return !(st.dead && st.g < 1e-4 && st.tail * roomAmt < 1e-5);
    }
  }
  G.registerProcessor("s41-voice", VoiceProc);
}
