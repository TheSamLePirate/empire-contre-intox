// S54 — Les trois familles (remplace les schémas V17, V18, V19).
// Écran 1 : « pas un micro / une antenne à plasma » (Gurnett).
// Écran 2 : huit objets ; pour chacun, ce qui oscille, le milieu, le capteur, la fréquence native,
//           la mise en audio et son FACTEUR, affichés avant l'écoute ; vue propre à l'objet
//           (spectre des modes p, spectre dynamique type III et Voyager en rampe plasma, chirp LIGO…).
// Écran 3 : jeu de tri « où ranger ce son de l'espace ? », avec correction expliquée.
// Tous les sons sont SYNTHÉTISÉS ; les spectres sont des données simulées d'après les formes publiées.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng } from "../shared/hooks";
import { audioCtx, out, bufferFrom, sampleRate, noiseBuffer, glide } from "../shared/audio";
import { C, FONT, PLASMA_LUT, fmt, fmtHz } from "../shared/colors";
import { OBJECTS, FAM_LABEL, fpe, N_AIR_CM3, F_PERSEE, sup, type Fam, type SpaceObj } from "../shared/s54-objets";
import { useMidi, midiToHz } from "../shared/midi";
import type { VizProps } from "../shared/types";

type Screen = "gurnett" | "objets" | "tri";
const FAM_COLOR: Record<Fam, string> = { A: C.goldB, B: C.phos, G: C.parch, D: C.warn };
const L0 = -16, L1 = 8;                                  // règle : 10⁻¹⁶ → 10⁸ Hz

// ---------------------------------------------------------------- formats
function fmtF(f: number): string {
  if (f >= 1e-3) return fmtHz(f);
  const e = Math.floor(Math.log10(f)), m = f / Math.pow(10, e);
  return `${fmt(m, 1)} × 10${sup(e)} Hz`;
}
function fmtFactor(n: number): string {
  if (Math.abs(n) < 0.005) return "× 1 (natif)";
  const F = Math.pow(2, n);
  if (n < 0) return `÷ ${fmt(1 / F, 0)}`;
  if (F < 1e6) return `× ${fmt(F, 0)}`;
  const e = Math.floor(Math.log10(F));
  return `× ${fmt(F / Math.pow(10, e), 2)} × 10${sup(e)}`;
}
const fmtOct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n), Math.abs(n - Math.round(n)) < 0.005 ? 0 : 1)} octave${Math.abs(n) >= 2 ? "s" : ""}`;

// ---------------------------------------------------------------- modèles
/** Modes p du Soleil (asymptotique) : ν = Δν (n + ℓ/2 + ε) − ℓ(ℓ+1) D0. */
const DNU = 135e-6, EPS = 1.45, D0 = 1.5e-6;
function sunModes() {
  const vis = [1, 1.5, 0.55, 0.06];
  const m: { f: number; a: number; l: number }[] = [];
  for (let l = 0; l <= 3; l++) for (let n = 8; n <= 36; n++) {
    const f = DNU * (n + l / 2 + EPS) - l * (l + 1) * D0;
    if (f < 1.2e-3 || f > 5.2e-3) continue;
    const env = Math.exp(-0.5 * ((f - 3.1e-3) / 0.55e-3) ** 2);
    m.push({ f, a: env * vis[l]!, l });
  }
  return m;
}
/** Chirp newtonien (masse de chirp ~30 M☉, repère du détecteur), puis décroissance à ~250 Hz. */
const TC = 30 * 4.925491e-6;
const fOfTau = (tau: number) => (1 / Math.PI) * Math.pow(5 / (256 * tau), 3 / 8) * Math.pow(TC, -5 / 8);
const tauOfF = (f: number) => (5 / 256) * Math.pow(TC, -5 / 3) * Math.pow(Math.PI * f, -8 / 3);
function ligoWave(sr: number, shift = 1) {
  const F0 = 35, FMAX = 250, RD = 0.004;
  const T0 = tauOfF(F0), Tm = tauOfF(FMAX);
  const n = Math.ceil((T0 - Tm + 8 * RD) * sr);
  const h = new Float32Array(n), fr = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, tau = T0 - t;
    let f: number, a: number;
    if (tau > Tm) { f = fOfTau(tau); a = Math.pow(f / FMAX, 2 / 3); }
    else { f = FMAX; a = Math.exp(-(Tm - tau) / RD); }
    ph += (2 * Math.PI * f * shift) / sr;
    h[i] = a * Math.sin(ph); fr[i] = f;
  }
  return { h, fr, dur: n / sr };
}
/** Type III : f_pe ∝ 1/r (n_e ∝ r⁻²), 20 kHz à 1 UA ; faisceau à v, départ à 4 R☉. */
const F_1AU = 20e3, AU_RS = 215, RSUN = 6.957e8, C_L = 2.998e8;
const fAtR = (rRs: number) => (F_1AU * AU_RS) / rRs;
const rAtF = (f: number) => (F_1AU * AU_RS) / f;
const BURSTS = [{ t0: 120, v: 0.3, I: 1 }, { t0: 560, v: 0.22, I: 0.7 }, { t0: 1020, v: 0.35, I: 0.85 }];
const arrival = (b: { t0: number; v: number }, f: number) => b.t0 + ((rAtF(f) - 4) * RSUN) / (b.v * C_L);

// jeu de tri
type Phen = "A" | "B" | "X";
type Aud = "natif" | "transpose" | "sonif";
const QUIZ: { id: string; text: string; phen: Phen; aud: Aud; f: number; why: string }[] = [
  { id: "q1", text: "Les oscillations de cinq minutes du Soleil (SOHO, GONG)", phen: "A", aud: "transpose", f: 3e-3,
    why: "Des modes de pression dans un fluide stellaire (A). À ~3 mHz, il faut multiplier les fréquences (×42 000 environ, ~15 octaves) pour les entendre." },
  { id: "q2", text: "Voyager 1, 2012–2013 : des tons de 2 à 3 kHz au-delà de l'héliopause", phen: "B", aud: "natif", f: 2.6e3,
    why: "Des oscillations d'électrons mesurées par des antennes (B). Leur fréquence est déjà dans la bande audio : le signal passe au haut-parleur sans transposition." },
  { id: "q3", text: "Le si bémol de l'amas de Persée, publié par la NASA en 2022", phen: "A", aud: "transpose", f: F_PERSEE,
    why: "De vraies ondes de pression dans le gaz chaud (A), mais d'une période de ~10 millions d'années : l'écoute exige +57 ou +58 octaves (facteurs ~1,4 × 10¹⁷ et ~2,9 × 10¹⁷)." },
  { id: "q4", text: "Les sifflements (whistlers) des éclairs de Jupiter, Voyager 1979", phen: "B", aud: "natif", f: 3e3,
    why: "Une onde électromagnétique guidée par le plasma magnétosphérique (B), captée par antenne, déjà audible : Gurnett l'a reconnue au casque." },
  { id: "q5", text: "GW150914, le « chirp » de LIGO", phen: "X", aud: "natif", f: 150,
    why: "Ni pression ni plasma : une onde gravitationnelle. Sa fréquence monte de ~35 à ~250 Hz, dans la bande audio : on peut la jouer telle quelle (on la transpose souvent vers l'aigu)." },
  { id: "q6", text: "Les pics du fond diffus cosmologique (Planck)", phen: "A", aud: "sonif", f: NaN,
    why: "Des ondes acoustiques d'un fluide primordial (A), figées il y a ~13,8 milliards d'années. Il n'y a pas de fréquence d'horloge à transposer : toute écoute est un codage choisi (C)." },
  { id: "q7", text: "Un sursaut radio de type III qui dérive vers le bas", phen: "B", aud: "transpose", f: 2e5,
    why: "Un faisceau d'électrons excite des ondes de Langmuir (B) converties en radio, du MHz à ~20 kHz : au-dessus de l'audible, il faut diviser les fréquences." },
  { id: "q8", text: "Une courbe de lumière d'étoile (Kepler) jouée en musique", phen: "X", aud: "sonif", f: NaN,
    why: "Aucune vibration : une luminosité qui baisse au passage d'une planète. La hauteur du son est un codage des données (C), pas une onde captée." },
];
const PHEN_OPTS = [{ value: "A", label: "A · pression" }, { value: "B", label: "B · plasma" }, { value: "X", label: "Autre" }] as const;
const AUD_OPTS = [{ value: "natif", label: "Natif" }, { value: "transpose", label: "Transposé" }, { value: "sonif", label: "Sonification" }] as const;

// ---------------------------------------------------------------- composant
export default function S54TroisFamilles({ seed = 54 }: VizProps) {
  const [screen, setScreen] = useState<Screen>("gurnett");
  const [objId, setObjId] = useState("soleil");
  const [ne, setNe] = useState(0.08);
  const [nOct, setNOct] = useState(OBJECTS[0]!.nDefault);
  const [qi, setQi] = useState(0);
  const [ans, setAns] = useState<Record<string, { phen?: Phen; aud?: Aud; checked?: boolean }>>({});
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S54");
  const obj = OBJECTS.find((o) => o.id === objId)!;
  const selObj = (id: string) => { const o = OBJECTS.find((x) => x.id === id)!; setObjId(id); setNOct(o.nDefault); };

  const modes = useMemo(sunModes, []);
  const live = useRef<{ bp: BiquadFilterNode; osc: OscillatorNode } | null>(null);
  const play0 = useRef({ t0: 0, len: 1 });
  const st = useRef({ screen, obj, ne, nOct, qi });
  st.current = { screen, obj, ne, nOct, qi };

  // ------- images hors écran : spectres dynamiques (rampe plasma)
  const dyn = useMemo(() => {
    const r = rng(seed);
    const W = 420, H = 170;
    const mk = () => { const cv = document.createElement("canvas"); cv.width = W; cv.height = H; return cv; };
    // Voyager PWS : 2012,0 → 2014,6 ; 100 Hz → 10 kHz (log)
    const v = mk(), gv = v.getContext("2d")!, iv = gv.createImageData(W, H), pv = new Uint32Array(iv.data.buffer);
    const ev = [{ a: 2012.76, b: 2012.92, f0: 2.1e3, f1: 2.3e3, I: 0.9 }, { a: 2013.25, b: 2013.42, f0: 2.5e3, f1: 2.7e3, I: 1 }];
    for (let x = 0; x < W; x++) {
      const yr = 2012 + (x / W) * 2.6;
      for (let y = 0; y < H; y++) {
        const lf = 4 - (y / H) * 2, f = Math.pow(10, lf);
        let I = 0.08 + 0.06 * r();
        for (const e of ev) {
          if (yr < e.a || yr > e.b) continue;
          const u = (yr - e.a) / (e.b - e.a), fc = e.f0 + (e.f1 - e.f0) * u;
          const z = Math.log10(f / fc) / 0.035;
          I += e.I * Math.exp(-0.5 * z * z) * (0.7 + 0.3 * Math.sin(u * 23) + 0.15 * r()) * Math.sin(Math.PI * u) ** 0.3;
        }
        pv[y * W + x] = PLASMA_LUT[Math.min(255, Math.max(0, Math.round(I * 255)))]!;
      }
    }
    gv.putImageData(iv, 0, 0);
    // Type III : 0 → 30 min ; 10 kHz → 3 MHz (log)
    const t3 = mk(), g3 = t3.getContext("2d")!, i3 = g3.createImageData(W, H), p3 = new Uint32Array(i3.data.buffer);
    const lfMin = 4, lfMax = Math.log10(3e6);
    for (let y = 0; y < H; y++) {
      const f = Math.pow(10, lfMax - (y / H) * (lfMax - lfMin));
      const tauD = 30 * Math.pow(1e6 / f, 0.7);
      for (let x = 0; x < W; x++) {
        const t = (x / W) * 1800;
        let I = 0.07 + 0.06 * r();
        for (const b of BURSTS) {
          for (const [ff, k] of [[f, 1], [f / 2, 0.45]] as const) {   // fondamental à f_pe, harmonique à 2 f_pe
            if (ff < F_1AU || ff > fAtR(4)) continue;
            const ta = arrival(b, ff);
            if (t < ta) continue;
            const dt = t - ta;
            I += b.I * k * (1 - Math.exp(-dt / (tauD * 0.15))) * Math.exp(-dt / tauD);
          }
        }
        p3[y * W + x] = PLASMA_LUT[Math.min(255, Math.max(0, Math.round(Math.min(1, I) * 255)))]!;
      }
    }
    g3.putImageData(i3, 0, 0);
    return { voyager: v, type3: t3 };
  }, [seed]);
  const ligo = useMemo(() => ligoWave(20000), []);
  const sunSpec = useMemo(() => {
    const n = 700, P = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const f = 1.5e-3 + (i / (n - 1)) * 3.5e-3;
      let s = 0; for (const m of modes) s += (m.a * m.a) / (1 + ((f - m.f) / 1.2e-6) ** 2);
      P[i] = s;
    }
    let mx = 0; for (const v of P) mx = Math.max(mx, v);
    for (let i = 0; i < n; i++) P[i] = P[i]! / mx;
    return P;
  }, [modes]);

  const midi = useRef({ vel: 1, base: null as null | { n: number; ne: number }, bend: 0, held: [] as { n: number; vel: number }[] });
  const playedSig = useRef("");

  // ------- audio (tout est synthétisé)
  const stopLive = () => { live.current = null; };
  const makeBuffer = (o: SpaceObj, n: number): { buf: AudioBuffer; loop: boolean; len: number } => {
    const sr = sampleRate();
    const F = Math.pow(2, n);
    const R = rng(seed + 7);
    const make = (dur: number, fn: (t: number, i: number) => number) => {
      const N = Math.floor(dur * sr), d = new Float32Array(N);
      let pk = 1e-9;
      for (let i = 0; i < N; i++) { const v = fn(i / sr, i); d[i] = v; const a = Math.abs(v); if (a > pk) pk = a; }
      const fade = Math.floor(0.03 * sr);
      for (let i = 0; i < N; i++) { let g = 0.28 / pk; if (i < fade) g *= i / fade; if (i > N - fade) g *= (N - i) / fade; d[i] = d[i]! * g; }
      return bufferFrom(d, sr);
    };
    if (o.id === "soleil") {
      const ph = modes.map(() => R() * 6.28), lf = modes.map(() => 0.15 + 0.35 * R()), lp = modes.map(() => R() * 6.28);
      const w = modes.map((m) => 2 * Math.PI * m.f * F);
      return { buf: make(10, (t) => { let s = 0; for (let k = 0; k < modes.length; k++) s += modes[k]!.a * (0.55 + 0.45 * Math.sin(6.283 * lf[k]! * t + lp[k]!)) * Math.sin(w[k]! * t + ph[k]!); return s; }), loop: true, len: 10 };
    }
    if (o.id === "seisme") {
      const fs = [4.6e-3, 5e-3, 5.4e-3].map((f) => f * F);
      return { buf: make(5, (t) => { const u = t - 0.2; if (u < 0) return 0; const e = Math.exp(-u / 0.9) * (1 - Math.exp(-u / 0.01)); return e * (Math.sin(6.283 * fs[1]! * u) + 0.6 * Math.sin(6.283 * fs[0]! * u + 1) + 0.5 * Math.sin(6.283 * fs[2]! * u + 2)); }), loop: true, len: 5 };
    }
    if (o.id === "cmb") {
      return { buf: make(4, (t) => { const e = Math.sin(Math.PI * t / 4) ** 0.5; return e * (Math.sin(6.283 * 220 * t) + 0.45 * Math.sin(6.283 * 540 * t) + 0.44 * Math.sin(6.283 * 810 * t)); }), loop: true, len: 4 };
    }
    if (o.id === "persee") {
      const f0 = F_PERSEE * F;
      return { buf: make(6, (t) => { const sw = 0.6 + 0.4 * Math.sin(6.283 * t / 6 - 1.57); return sw * (Math.sin(6.283 * f0 * t) + 0.3 * Math.sin(12.566 * f0 * t) + 0.12 * Math.sin(18.85 * f0 * t)); }), loop: true, len: 6 };
    }
    if (o.id === "type3") {
      let ph1 = 0, ph2 = 0;
      const b = BURSTS[0]!;
      return { buf: make(5, (t) => {
        const tn = t * 375, r = 4 + (b.v * C_L * tn) / RSUN;
        if (t > 4 || r > AU_RS) return 0;
        const f = fAtR(r) * F;
        ph1 += (6.283 * f) / sr; ph2 += (6.283 * 2 * f) / sr;
        const e = (1 - Math.exp(-t / 0.05)) * Math.exp(-t / 2.5);
        return e * (Math.sin(ph1) + 0.4 * Math.sin(ph2)) * (0.8 + 0.2 * R());
      }), loop: true, len: 5 };
    }
    if (o.id === "ligo") {
      const w = ligoWave(sr, F);
      const N = Math.floor(1.5 * sr), d = new Float32Array(N);
      d.set(w.h.subarray(0, Math.min(N, w.h.length)), Math.floor(0.2 * sr));
      for (let i = 0; i < N; i++) d[i] = d[i]! * 0.28;
      return { buf: bufferFrom(d, sr), loop: true, len: 1.5 };
    }
    // courbe de lumière
    let ph = 0;
    return { buf: make(6, (t) => {
      let flux = 1 + 0.0005 * Math.sin(6.283 * 1.3 * t) + 0.0004 * (R() - 0.5);
      for (const c of [1.6, 4.4]) { const u = Math.abs(t - c) / 0.35; if (u < 1) flux -= 0.01 * Math.min(1, (1 - u) * 4); }
      const f = 520 * (1 + 25 * (flux - 1));
      ph += (6.283 * f) / sr;
      return Math.sin(ph) + 0.3 * Math.sin(2 * ph);
    }), loop: true, len: 6 };
  };

  const play = () => {
    const c = audioCtx();
    const sink = c.createGain(); sink.gain.value = 0; sink.connect(out());
    sink.gain.setTargetAtTime(midi.current.vel, c.currentTime, 0.02);
    playedSig.current = `${st.current.screen}|${st.current.obj.id}|${st.current.nOct}`;
    const S = st.current;
    const isLive = S.screen === "gurnett" || (S.screen === "objets" && S.obj.id === "voyager");
    let src: AudioScheduledSourceNode[] = [];
    if (isLive) {
      const n = c.createBufferSource(); n.buffer = noiseBuffer(2, seed); n.loop = true;
      const f = fpe(S.ne) * Math.pow(2, S.screen === "objets" ? S.nOct : 0);
      const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = 22;
      const gN = c.createGain(); gN.gain.value = 1.6;
      const osc = c.createOscillator(); osc.frequency.value = f;
      const gO = c.createGain(); gO.gain.value = 0.05;
      n.connect(bp).connect(gN).connect(sink); osc.connect(gO).connect(sink);
      n.start(); osc.start();
      live.current = { bp, osc };
      src = [n, osc];
      play0.current = { t0: c.currentTime, len: 1 };
    } else {
      const o = S.screen === "tri" ? OBJECTS.find((x) => x.id === "soleil")! : S.obj;
      const { buf, loop, len } = makeBuffer(o, S.nOct);
      const b = c.createBufferSource(); b.buffer = buf; b.loop = loop; b.connect(sink); b.start();
      src = [b];
      play0.current = { t0: c.currentTime, len };
    }
    audio.start(() => {
      const t = c.currentTime;
      sink.gain.cancelScheduledValues(t); sink.gain.setTargetAtTime(0, t, 0.015);
      src.forEach((s) => { try { s.stop(t + 0.1); } catch { /* */ } });
      setTimeout(() => { try { sink.disconnect(); } catch { /* */ } }, 200);
      stopLive();
    });
  };
  // relance quand l'objet, l'écran ou la transposition change pendant l'écoute
  const playingRef = useRef(false); playingRef.current = audio.playing;
  useEffect(() => {
    if (!playingRef.current) return;
    if (playedSig.current === `${screen}|${objId}|${nOct}`) return;   // déjà joué avec ce réglage (touche MIDI)
    if (live.current && (screen === "gurnett" || objId === "voyager")) return;
    audio.stop(); const id = setTimeout(play, 60); return () => clearTimeout(id);
  }, [screen, objId, nOct]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const L = live.current; if (!L) return;
    const f = fpe(ne) * Math.pow(2, screen === "objets" ? nOct : 0);
    glide(L.bp.frequency, f, 0.03); glide(L.osc.frequency, f, 0.03);
  }, [ne, nOct, screen]);


  // Clavier MIDI. Le rôle de la touche dépend de l'écran :
  //  - Fréquence plasma (Gurnett) : la touche fixe la densité électronique dont f_pe est la note (ramenée par octaves
  //    dans 0,001 – 0,3 cm⁻³, soit ~284 Hz – 4,9 kHz) ;
  //  - Huit objets : la touche fixe la fréquence ENTENDUE de référence (celle de la mesure « Fréquence entendue »), donc
  //    la transposition, ramenée par octaves dans la plage du curseur « Transposer de » ; Voyager fixe la densité ;
  //    le fond diffus et la courbe de lumière (sonifications, sans transposition) ne changent pas de hauteur ;
  //  - Jeu de tri : la touche fait entendre le son du Soleil au réglage courant.
  // Vélocité : niveau (≤ au clic). Pitch bend (± 1 demi-ton) : décale la note. Pas de molette.
  const foldTo = (f: number, lo: number, hi: number) => { let x = f; while (x < lo) x *= 2; while (x > hi) x /= 2; return x; };
  const midiTune = (hz: number): { nOct?: number; ne?: number } => {
    const S = st.current;
    if (S.screen === "gurnett" || (S.screen === "objets" && S.obj.id === "voyager")) {
      const k = S.screen === "objets" ? Math.pow(2, S.nOct) : 1;
      const f = foldTo(hz / k, fpe(0.001) * 1.0001, fpe(0.3) / 1.0001);
      return { ne: Math.max(0.001, Math.min(0.3, Math.pow(f / fpe(1), 2))) };
    }
    if (S.screen === "objets" && S.obj.fNative !== null && S.obj.nMax - S.obj.nMin >= 1) {
      const o = S.obj, f0 = o.fNative!;
      const f = foldTo(hz, f0 * Math.pow(2, o.nMin) * 1.0001, f0 * Math.pow(2, o.nMax) / 1.0001);
      return { nOct: Math.max(o.nMin, Math.min(o.nMax, Math.log2(f / f0))) };
    }
    return {};
  };
  const midiApply = (n: number, vel: number, bendSt: number) => {
    const m = midi.current;
    m.vel = 0.3 + 0.7 * vel;
    const t = midiTune(midiToHz(n) * Math.pow(2, bendSt / 12));
    if (t.nOct !== undefined) { st.current = { ...st.current, nOct: t.nOct }; setNOct(t.nOct); }
    if (t.ne !== undefined) { st.current = { ...st.current, ne: t.ne }; setNe(t.ne); }
    if (!playingRef.current) { play(); playingRef.current = true; }
  };
  useMidi("S54", {
    noteOn: (n, vel) => {
      const m = midi.current;
      m.held = [...m.held.filter((x) => x.n !== n), { n, vel }];
      m.base = { n, ne: 0 };
      midiApply(n, vel, m.bend);
    },
    noteOff: (n) => {
      const m = midi.current;
      m.held = m.held.filter((x) => x.n !== n);
      if (!m.held.length) { audio.stop(); m.base = null; m.vel = 1; return; }
      const l = m.held[m.held.length - 1]!; m.base = { n: l.n, ne: 0 }; midiApply(l.n, l.vel, m.bend);
    },
    bend: (b) => { const m = midi.current; m.bend = b; if (m.base && m.held.length) midiApply(m.base.n, m.held[m.held.length - 1]!.vel, b); },
  }, { hint: "Sur l'écran des huit objets, la touche fixe la fréquence entendue, donc la transposition (ramenée par octaves dans la plage du curseur) et joue le son ; Voyager et l'écran plasma règlent la densité électronique. Le fond diffus et la courbe de lumière ne changent pas de hauteur. Pitch bend : un demi-ton.", bendRange: 1 });

  // ---------------------------------------------------------------- dessin
  const R0 = useMemo(() => {
    const r = rng(seed + 3);
    return {
      ions: Array.from({ length: 26 }, () => ({ x: r(), y: r() })),
      gas: Array.from({ length: 7 }, () => ({ x: r(), y: r(), vx: r() - 0.5, vy: r() - 0.5 })),
    };
  }, [seed]);

  const text = (g: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, font: string, color: string, align: CanvasTextAlign = "left") => {
    const prev = g.font;
    g.font = font; g.fillStyle = color; g.textAlign = align;
    let t = s;
    while (t.length > 3 && g.measureText(t).width > maxW) t = t.slice(0, -2);
    if (t !== s) t = t.trimEnd() + "…";
    g.fillText(t, x, y); g.textAlign = "left"; g.font = prev;
  };
  /** Paragraphe replié à la largeur, renvoie la hauteur utilisée. */
  const para = (g: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, lh: number, font: string, color: string) => {
    g.font = font; g.fillStyle = color; g.textBaseline = "top";
    const words = s.split(" "); let line = "", yy = y;
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (g.measureText(t).width > maxW && line) { g.fillText(line, x, yy); yy += lh; line = w; } else line = t;
    }
    if (line) { g.fillText(line, x, yy); yy += lh; }
    return yy - y;
  };

  const ruler = (g: CanvasRenderingContext2D, x: number, y: number, w: number, marks: { f: number; color: string; label?: string; hollow?: boolean }[], arrow?: { from: number; to: number; label: string }) => {
    const X = (f: number) => x + ((Math.log10(f) - L0) / (L1 - L0)) * w;
    // bandes
    g.fillStyle = "rgba(214,172,85,.13)"; g.fillRect(X(20), y - 9, X(2e4) - X(20), 18);
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke();
    g.font = `600 10px ${FONT.roman}`; g.textBaseline = "bottom"; g.fillStyle = C.gold; g.textAlign = "center";
    const aud = "AUDIBLE";
    if (X(2e4) - X(20) > g.measureText(aud).width + 4) g.fillText(aud, (X(20) + X(2e4)) / 2, y - 11);
    g.textAlign = "left";
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.fillStyle = C.soft;
    const step = w < 420 ? 6 : w < 800 ? 4 : 2;
    for (let e = L0; e <= L1; e += step) {
      const xx = X(Math.pow(10, e));
      g.strokeStyle = C.line; g.beginPath(); g.moveTo(xx, y - 3); g.lineTo(xx, y + 3); g.stroke();
      const lab = `10${sup(e)}`;
      const tw = g.measureText(lab).width;
      g.fillText(lab, Math.min(x + w - tw, Math.max(x, xx - tw / 2)), y + 6);
    }
    g.textAlign = "right"; g.fillText("Hz", x + w, y + 20); g.textAlign = "left";
    if (arrow) {
      const a = X(arrow.from), b = X(arrow.to), yy = y - 22;
      g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.setLineDash([4, 3]);
      g.beginPath(); g.moveTo(a, y - 5); g.quadraticCurveTo((a + b) / 2, yy - 16, b, y - 5); g.stroke(); g.setLineDash([]);
      const dir = b > a ? 1 : -1;
      g.fillStyle = C.goldB; g.beginPath(); g.moveTo(b, y - 5); g.lineTo(b - dir * 8, y - 11); g.lineTo(b - dir * 2, y - 13); g.fill();
      g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom"; g.textAlign = "center";
      const lw = g.measureText(arrow.label).width;
      g.fillText(arrow.label, Math.min(x + w - lw / 2, Math.max(x + lw / 2, (a + b) / 2)), yy - 10); g.textAlign = "left";
    }
    for (const m of marks) {
      if (!isFinite(m.f)) continue;
      const xx = X(Math.min(1e8, Math.max(1e-16, m.f)));
      g.beginPath(); g.arc(xx, y, 5, 0, Math.PI * 2);
      if (m.hollow) { g.strokeStyle = m.color; g.lineWidth = 2; g.stroke(); } else { g.fillStyle = m.color; g.fill(); }
    }
    return X;
  };

  const draw = (t: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const S = st.current, { w, h } = size, pad = 14;
    g.clearRect(0, 0, w, h);
    g.textBaseline = "top";
    const playing = playingRef.current;
    const tp = playing ? (audioCtx().currentTime - play0.current.t0) % play0.current.len : -1;

    if (S.screen === "gurnett") {
      const side = w >= 640;
      const pw = side ? (w - 3 * pad) / 2 : w - 2 * pad;
      const phL = side ? h - 2 * pad : (h - 3 * pad) * 0.42, phR = side ? h - 2 * pad : (h - 3 * pad) - phL;
      const Lx = pad, Ly = pad, Rx = side ? 2 * pad + pw : pad, Ry = side ? pad : 2 * pad + phL;
      g.strokeStyle = C.line2; g.strokeRect(Lx + 0.5, Ly + 0.5, pw - 1, phL - 1); g.strokeRect(Rx + 0.5, Ry + 0.5, pw - 1, phR - 1);
      let ph = phL;
      // --- gauche : pas un micro
      text(g, "CE QUE GURNETT N'ÉCOUTE PAS", Lx + 12, Ly + 12, pw - 24, `600 11px ${FONT.roman}`, C.soft);
      text(g, "un microphone dans le vide interstellaire", Lx + 12, Ly + 30, pw - 24, `italic 13px ${FONT.serif}`, C.muted);
      const mcx = Lx + pw * 0.3, mcy = Ly + ph * (side ? 0.46 : 0.42);
      // micro
      g.strokeStyle = C.parch; g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(mcx, mcy - 18, 12, 19, 0, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(mcx, mcy - 10, 20, 0.1 * Math.PI, 0.9 * Math.PI); g.moveTo(mcx, mcy + 10); g.lineTo(mcx, mcy + 30); g.moveTo(mcx - 12, mcy + 30); g.lineTo(mcx + 12, mcy + 30); g.stroke();
      // particules rares, en vol libre
      const bx0 = Lx + 10, bx1 = Lx + pw - 10, by0 = Ly + 50, by1 = Ly + ph * (side ? 0.7 : 0.58);
      g.fillStyle = C.muted;
      for (const p of R0.gas) {
        const xx = bx0 + (((p.x + p.vx * t * 0.05) % 1 + 1) % 1) * (bx1 - bx0), yy = by0 + (((p.y + p.vy * t * 0.05) % 1 + 1) % 1) * (by1 - by0);
        g.beginPath(); g.arc(xx, yy, 2, 0, Math.PI * 2); g.fill();
      }
      // onde de pression qui ne se forme pas
      g.strokeStyle = "rgba(255,154,110,.7)"; g.lineWidth = 1.4; g.setLineDash([3, 5]);
      g.beginPath();
      for (let x = 0; x < pw * 0.5; x += 2) { const a = Math.exp(-x / 40); const y = mcy - 8 + 12 * a * Math.sin(x / 7 - t * 3); if (x === 0) g.moveTo(mcx + 28 + x, y); else g.lineTo(mcx + 28 + x, y); }
      g.stroke(); g.setLineDash([]);
      const ratio = N_AIR_CM3 / 0.1;
      const e = Math.floor(Math.log10(ratio));
      const yT = Ly + ph * (side ? 0.72 : 0.58);
      para(g, `Milieu interstellaire : ~0,1 particule par cm³. Air à 20 °C : ${fmt(N_AIR_CM3 / 1e19, 1)} × 10¹⁹ molécules par cm³, soit ~${fmt(ratio / Math.pow(10, e), 1)} × 10${sup(e)} fois plus. Trop peu de collisions : aucune onde de pression audible ne se propage, un micro n'enregistrerait rien.`, Lx + 12, yT, pw - 24, 17, `13px ${FONT.serif}`, C.parch);
      // --- droite : une antenne à plasma
      ph = phR;
      text(g, "CE QU'IL ÉCOUTE", Rx + 12, Ry + 12, pw - 24, `600 11px ${FONT.roman}`, C.soft);
      text(g, "une antenne dans un plasma", Rx + 12, Ry + 30, pw - 24, `italic 13px ${FONT.serif}`, C.muted);
      const f = fpe(S.ne), fVis = 0.9, slow = f / fVis;
      const zx0 = Rx + 12, zx1 = Rx + pw - 12, zy0 = Ry + 52, zy1 = Ry + ph * (side ? 0.52 : 0.42);
      // ions (or, fixes) et électrons (phosphore, oscillent)
      for (const p of R0.ions) {
        const xx = zx0 + p.x * (zx1 - zx0), yy = zy0 + p.y * (zy1 - zy0);
        g.fillStyle = C.gold; g.fillRect(xx - 2, yy - 2, 4, 4);
        const dx = 9 * Math.sin(2 * Math.PI * fVis * t);
        g.fillStyle = C.phos; g.beginPath(); g.arc(xx + 7 + dx, yy + 5, 2.2, 0, Math.PI * 2); g.fill();
      }
      // sonde et antennes
      const scx = (zx0 + zx1) / 2, scy = (zy0 + zy1) / 2;
      g.fillStyle = C.navy; g.strokeStyle = C.goldB; g.lineWidth = 1.2;
      g.fillRect(scx - 12, scy - 8, 24, 16); g.strokeRect(scx - 12, scy - 8, 24, 16);
      g.strokeStyle = C.goldB; g.lineWidth = 2;
      const La = Math.min(pw * 0.33, 150);
      g.beginPath(); g.moveTo(scx - 12, scy - 4); g.lineTo(scx - 12 - La * 0.9, scy - 4 - La * 0.35); g.moveTo(scx + 12, scy - 4); g.lineTo(scx + 12 + La * 0.9, scy - 4 - La * 0.35); g.stroke();
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "top"; g.textAlign = "right";
      g.fillText("ralenti ×" + fmt(slow, 0), Rx + pw - 12, Ry + 12); g.textAlign = "left";
      text(g, "or : ions, presque immobiles · phosphore : électrons", zx0, zy1 + 4, pw - 24, `italic 12px ${FONT.serif}`, C.muted);
      // trace du champ électrique
      const ty = zy1 + 58, tA = 14;
      text(g, "CHAMP ÉLECTRIQUE MESURÉ", zx0, ty - 36, pw - 24, `600 10px ${FONT.roman}`, C.soft);
      g.strokeStyle = C.phos; g.lineWidth = 1.5; g.shadowColor = C.phosGlow; g.shadowBlur = 6;
      g.beginPath();
      for (let x = zx0; x <= zx1; x += 2) { const y = ty - tA * Math.sin(2 * Math.PI * (fVis * t - (x - zx0) / 60)); if (x === zx0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.shadowBlur = 0;
      g.font = `12px ${FONT.mono}`; g.fillStyle = C.phos; g.textBaseline = "top";
      g.fillText(`f_pe = ${fmtHz(f)}`, zx0, ty + tA + 6);
      // chaîne
      const cy = ty + tA + 34;
      const boxes = ["ANTENNE", "RÉCEPTEUR PWS", "HAUT-PARLEUR"];
      g.font = `600 10px ${FONT.roman}`;
      const bw = boxes.map((b) => g.measureText(b).width + 14);
      const gap = 16, tot = bw.reduce((a, b) => a + b, 0) + gap * 2;
      const vertical = tot > pw - 24;
      let bx = zx0, by = cy;
      boxes.forEach((b, i) => {
        const wB = bw[i]!;
        g.strokeStyle = C.gold; g.lineWidth = 1; g.strokeRect(bx + 0.5, by + 0.5, wB, 22);
        g.fillStyle = C.parch; g.textBaseline = "middle"; g.fillText(b, bx + 7, by + 12);
        if (i < 2) {
          g.strokeStyle = C.goldB; g.beginPath();
          if (vertical) { g.moveTo(bx + 12, by + 23); g.lineTo(bx + 12, by + 30); } else { g.moveTo(bx + wB + 2, by + 11); g.lineTo(bx + wB + gap - 2, by + 11); }
          g.stroke();
        }
        if (vertical) by += 30; else bx += wB + gap;
      });
      const yEnd = (vertical ? by : cy + 30) + 6;
      if (yEnd < Ry + ph - 20) para(g, "Le son naît dans votre pièce, au haut-parleur : la fréquence mesurée est déjà audible, rien n'est transposé.", zx0, yEnd, pw - 24, 17, `13px ${FONT.serif}`, C.parch);
      return;
    }

    if (S.screen === "tri") {
      // règle commune : tous les objets du jeu, colorés quand la réponse est juste
      const x0 = pad + 10, x1 = w - pad - 10, y = h * 0.6;
      text(g, "OÙ TOMBENT CES SONS SUR L'ÉCHELLE DES FRÉQUENCES ?", pad, pad, w - 2 * pad, `600 11px ${FONT.roman}`, C.soft);
      const marks = QUIZ.filter((q) => isFinite(q.f)).map((q) => {
        const a = ansRef.current[q.id];
        const ok = a?.checked && a.phen === q.phen && a.aud === q.aud;
        const col = q.phen === "A" ? FAM_COLOR.A : q.phen === "B" ? FAM_COLOR.B : FAM_COLOR.G;
        return { f: q.f, color: a?.checked ? (ok ? col : C.warn) : C.soft, hollow: QUIZ[S.qi]?.id !== q.id };
      });
      const X = ruler(g, x0, y, x1 - x0, marks);
      // étiquettes, en rangées pour ne pas se chevaucher
      g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom";
      const rows: number[] = [];
      QUIZ.forEach((q, i) => {
        if (!isFinite(q.f)) return;
        const lab = `${i + 1}`;
        const xx = X(q.f), lw = g.measureText(lab).width + 6;
        let r = 0; while ((rows[r] ?? -1e9) > xx - lw / 2) r++;
        rows[r] = xx + lw / 2;
        g.fillStyle = QUIZ[S.qi]?.id === q.id ? C.ink : C.muted;
        g.fillText(lab, xx - lw / 2 + 3, y - 28 - r * 15);
      });
      const cur = QUIZ[S.qi]!;
      if (isFinite(cur.f)) {
        const xx = X(cur.f);
        g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.ink; g.textBaseline = "bottom";
        const lab = `${S.qi + 1}. ${cur.text}`;
        const lw = Math.min(g.measureText(lab).width, w - 2 * pad);
        text(g, lab, Math.min(w - pad - lw, Math.max(pad, xx - lw / 2)), Math.max(pad + 34, y - 28 - (rows.length + 0.6) * 15 - 12), w - 2 * pad, `italic 13px ${FONT.serif}`, C.ink);
        g.strokeStyle = C.line; g.beginPath(); g.moveTo(xx, y - 8); g.lineTo(xx, y - 26 - rows.length * 15 - 6); g.stroke();
      }
      para(g, "Les numéros renvoient aux cartes du jeu. Les pics du fond diffus et la courbe de lumière n'ont pas de fréquence d'horloge : ils ne figurent pas sur la règle.", pad, y + 38, w - 2 * pad, 16, `italic 12px ${FONT.serif}`, C.soft);
      return;
    }

    // ------------------------------------------------ écran « objets »
    const o = S.obj;
    const F = Math.pow(2, S.nOct);
    const fNat = o.id === "voyager" ? fpe(S.ne) : o.fNative;
    const rulerY = pad + 64;
    text(g, `${FAM_LABEL[o.fam].toUpperCase()}`, pad, pad, w - 2 * pad, `600 11px ${FONT.roman}`, FAM_COLOR[o.fam]);
    const marks: { f: number; color: string; hollow?: boolean }[] = [];
    let arrow: { from: number; to: number; label: string } | undefined;
    if (fNat !== null) {
      marks.push({ f: fNat, color: FAM_COLOR[o.fam] });
      if (Math.abs(S.nOct) > 0.005) { marks.push({ f: fNat * F, color: FAM_COLOR[o.fam], hollow: true }); arrow = { from: fNat, to: fNat * F, label: `${fmtOct(S.nOct)} : ${fmtFactor(S.nOct)}` }; }
    }
    ruler(g, pad + 6, rulerY, w - 2 * pad - 12, marks, arrow);
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top";
    const leg = fNat === null ? "aucune fréquence native sur la règle" : `● natif ${fmtF(fNat)}${arrow ? `   ○ entendu ${fmtF(fNat * F)}` : ""}`;
    text(g, leg, pad, rulerY + 26, w - 2 * pad, `11px ${FONT.mono}`, C.muted);
    // vue de l'objet
    const vx = pad + 50, vy = rulerY + 60, vw = w - vx - pad, vh = h - vy - 34;
    if (vh < 40) return;
    g.strokeStyle = C.line2; g.strokeRect(vx + 0.5, vy + 0.5, vw - 1, vh - 1);
    const mono = `11px ${FONT.mono}`;
    const axisLabel = (s: string) => { text(g, s, vx, vh + vy + 20, vw, `600 10px ${FONT.roman}`, C.soft); g.font = mono; };
    const yLabel = (s: string) => { text(g, s, vx, vy - 14, vw, `600 10px ${FONT.roman}`, C.soft); g.font = mono; };
    const cursor = (u: number) => { if (u < 0 || u > 1) return; const xx = vx + u * vw; g.strokeStyle = C.phos; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xx, vy); g.lineTo(xx, vy + vh); g.stroke(); };
    g.font = `11px ${FONT.mono}`;

    if (o.id === "soleil") {
      const fx = (f: number) => vx + ((f - 1.5e-3) / 3.5e-3) * vw;
      yLabel("PUISSANCE DES MODES p (SPECTRE SIMULÉ)");
      g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.beginPath();
      for (let i = 0; i < sunSpec.length; i++) { const x = vx + (i / (sunSpec.length - 1)) * vw, y = vy + vh - 4 - sunSpec[i]! * (vh - 30); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      for (let k = 1.5; k <= 5; k += 0.5) { const xx = fx(k * 1e-3); g.fillStyle = C.soft; g.textBaseline = "top"; g.fillText(fmt(k, 1), xx - 8, vy + vh + 4); }
      axisLabel("FRÉQUENCE NATIVE, EN MILLIHERTZ");
      // cote Δν entre deux modes ℓ = 0 voisins de 3 mHz
      const l0 = modes.filter((m) => m.l === 0).sort((a, b) => Math.abs(a.f - 3.05e-3) - Math.abs(b.f - 3.05e-3));
      const [m1, m2] = [l0[0]!, modes.filter((m) => m.l === 0 && m.f > l0[0]!.f).sort((a, b) => a.f - b.f)[0]!];
      const ya = vy + 18;
      g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(fx(m1.f), ya); g.lineTo(fx(m2.f), ya); g.moveTo(fx(m1.f), ya - 4); g.lineTo(fx(m1.f), ya + 4); g.moveTo(fx(m2.f), ya - 4); g.lineTo(fx(m2.f), ya + 4); g.stroke();
      g.font = mono; g.fillStyle = C.goldB; g.textBaseline = "bottom"; g.fillText(`Δν = ${fmt(DNU * 1e6, 0)} µHz`, fx(m2.f) + 6, ya + 6);
    } else if (o.id === "seisme") {
      yLabel("ONDE CIRCULAIRE À LA SURFACE (SCHÉMA ANIMÉ)");
      g.save(); g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
      const cx = vx + vw * 0.35, cy = vy + vh * 0.5, R = Math.min(vw, vh) * 0.9;
      g.fillStyle = "rgba(243,217,138,.06)"; g.beginPath(); g.arc(vx + vw * 1.1, cy, vw * 0.9, 0, Math.PI * 2); g.fill();
      for (let k = 0; k < 5; k++) {
        const u = ((t * 0.18 + k / 5) % 1);
        const r = R * Math.pow(u, 1.5) * 0.6;
        g.strokeStyle = `rgba(243,217,138,${(0.9 * (1 - u)).toFixed(3)})`; g.lineWidth = 2;
        g.beginPath(); g.ellipse(cx, cy, r, r * 0.55, 0, 0, Math.PI * 2); g.stroke();
      }
      g.fillStyle = C.warn; g.beginPath(); g.arc(cx, cy, 4, 0, Math.PI * 2); g.fill();
      g.restore();
      para(g, "L'onde accélère en s'éloignant : elle plonge, se réfracte (c croît avec la profondeur) et remonte plus loin.", vx + 10, vy + vh - 40, vw - 20, 16, `italic 12px ${FONT.serif}`, C.muted);
    } else if (o.id === "cmb") {
      yLabel("SPECTRE DE PUISSANCE (FORME STYLISÉE D'APRÈS PLANCK)");
      const pk = [[220, 5700, 85], [540, 2600, 75], [810, 2500, 75], [1130, 1250, 75], [1450, 850, 75]] as const;
      const D = (l: number) => { let s = 1100 * Math.exp(-l / 900) * (l < 120 ? 1 : 0.5 + 0.5 * Math.exp(-(l - 120) / 60)); for (const [c, a, wd] of pk) s += a * Math.exp(-0.5 * ((l - c) / wd) ** 2); return s * Math.exp(-((l / 2400) ** 2)); };
      const lx = (l: number) => vx + (l / 2000) * vw;
      g.strokeStyle = C.goldB; g.lineWidth = 1.6; g.beginPath();
      for (let l = 2; l <= 2000; l += 4) { const y = vy + vh - 4 - (D(l) / 6000) * (vh - 30); if (l === 2) g.moveTo(lx(l), y); else g.lineTo(lx(l), y); }
      g.stroke();
      g.fillStyle = C.goldB; g.textBaseline = "bottom";
      for (const [c] of pk.slice(0, 3)) { const s = `ℓ ≈ ${c}`; const tw = g.measureText(s).width; g.fillText(s, Math.min(vx + vw - tw, lx(c) - tw / 2), vy + vh - 4 - (D(c) / 6000) * (vh - 30) - 4); }
      g.fillStyle = C.soft; g.textBaseline = "top"; for (const l of [0, 500, 1000, 1500, 2000]) g.fillText(String(l), Math.min(vx + vw - 28, lx(l)), vy + vh + 4);
      axisLabel("MULTIPÔLE ℓ (ÉCHELLE ANGULAIRE), PAS UNE FRÉQUENCE");
    } else if (o.id === "persee") {
      yLabel("ONDULATIONS DE PRESSION DANS LE GAZ (SCHÉMA)");
      const cx = vx + vw / 2, cy = vy + vh / 2, R = Math.min(vw, vh) * 0.48;
      for (let k = 0; k < 6; k++) {
        const u = (k + (t * 0.08) % 1) / 6, r = u * R;
        g.strokeStyle = `rgba(243,217,138,${(0.75 * (1 - u)).toFixed(3)})`; g.lineWidth = 3;
        g.beginPath(); g.ellipse(cx, cy, r * 1.25, r, 0.3, 0, Math.PI * 2); g.stroke();
      }
      g.fillStyle = C.void; g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.fill(); g.strokeStyle = C.warn; g.lineWidth = 1.5; g.stroke();
      text(g, `période ≈ ${fmt(9.6, 1)} millions d'années`, vx + 10, vy + vh - 22, vw - 20, `12px ${FONT.mono}`, C.goldB);
    } else if (o.id === "type3" || o.id === "voyager") {
      const img = o.id === "type3" ? dyn.type3 : dyn.voyager;
      g.imageSmoothingEnabled = true;
      g.drawImage(img, vx, vy, vw, vh);
      if (o.id === "type3") {
        yLabel("SPECTRE DYNAMIQUE SIMULÉ (FORME TYPE III, DENSITÉ EN 1/R²)");
        const lfMax = Math.log10(3e6), fy = (f: number) => vy + ((lfMax - Math.log10(f)) / (lfMax - 4)) * vh;
        g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = C.soft;
        for (const f of [1e4, 1e5, 1e6]) g.fillText(fmtHz(f), vx - 4, fy(f));
        g.textAlign = "left";
        const y20 = fy(F_1AU);
        g.strokeStyle = C.gold; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(vx, y20); g.lineTo(vx + vw, y20); g.stroke(); g.setLineDash([]);
        text(g, "f_pe à 1 UA ≈ 20 kHz", vx + 6, y20 - 16, vw - 12, `italic 12px ${FONT.serif}`, C.goldB);
        g.fillStyle = C.soft; g.textBaseline = "top"; for (const m of [0, 10, 20, 30]) g.fillText(`${m} min`, Math.min(vx + vw - 40, vx + (m / 30) * vw), vy + vh + 4);
        axisLabel("TEMPS (MINUTES) — LA FRÉQUENCE DÉRIVE VERS LE BAS");
        if (playing) cursor(Math.min(1, (tp * 375) / 1800));
      } else {
        yLabel("SPECTRE DYNAMIQUE STYLISÉ TYPE PWS (D'APRÈS GURNETT ET AL. 2013)");
        const fy = (f: number) => vy + ((4 - Math.log10(f)) / 2) * vh;
        const yx = (yr: number) => vx + ((yr - 2012) / 2.6) * vw;
        g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = C.soft;
        for (const f of [100, 1e3, 1e4]) g.fillText(fmtHz(f), vx - 4, fy(f) + (f === 1e4 ? 6 : f === 100 ? -6 : 0));
        g.textAlign = "left";
        const xh = yx(2012.65);
        g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(xh, vy); g.lineTo(xh, vy + vh); g.stroke();
        text(g, "héliopause, août 2012", xh + 4, vy + 4, vx + vw - xh - 6, `italic 12px ${FONT.serif}`, C.goldB);
        // f_pe déduite (pointillé) : héliogaine puis milieu interstellaire
        g.strokeStyle = C.goldB; g.setLineDash([4, 4]); g.beginPath();
        g.moveTo(vx, fy(350)); g.lineTo(xh, fy(350));
        g.moveTo(yx(2012.84), fy(2.2e3)); g.lineTo(yx(2013.34), fy(2.6e3)); g.lineTo(yx(2014.5), fy(2.9e3)); g.stroke(); g.setLineDash([]);
        text(g, "~300–400 Hz dans l'héliogaine", vx + 6, fy(350) + 4, xh - vx - 8, `italic 12px ${FONT.serif}`, C.muted);
        text(g, "oct.–nov. 2012 · ~2,1–2,2 kHz", yx(2012.76), fy(2.2e3) + 14, vw * 0.3, `11px ${FONT.mono}`, C.parch);
        text(g, "avr.–mai 2013 · ~2,6 kHz", yx(2013.25), fy(2.6e3) + 16, vx + vw - yx(2013.25) - 4, `11px ${FONT.mono}`, C.parch);
        // curseur n_e
        const fc = fpe(S.ne);
        if (fc > 100 && fc < 1e4) {
          const yy = fy(fc);
          g.strokeStyle = C.phos; g.lineWidth = 1.5; g.beginPath(); g.moveTo(vx, yy); g.lineTo(vx + vw, yy); g.stroke();
          g.font = `12px ${FONT.mono}`; g.fillStyle = C.phos; g.textBaseline = "bottom";
          g.fillText(`n_e = ${fmt(S.ne, 3)} cm⁻³ → ${fmtHz(fc)}`, vx + 6, yy - 3);
        }
        g.fillStyle = C.soft; g.textBaseline = "top"; g.font = `11px ${FONT.mono}`;
        for (const yr of [2012, 2013, 2014]) g.fillText(String(yr), Math.min(vx + vw - 32, yx(yr)), vy + vh + 4);
        axisLabel("TEMPS");
      }
    } else if (o.id === "ligo") {
      yLabel("DÉFORMATION h(t), FORME DE SYNTHÈSE (PIC RÉEL ~10⁻²¹)");
      const n = ligo.h.length, mid = vy + vh * 0.42, A = vh * 0.32;
      g.strokeStyle = C.parch; g.lineWidth = 1.3; g.beginPath();
      const cols = Math.floor(vw);
      for (let i = 0; i < n; i += 2) { const x = vx + (i / n) * vw, y = mid - ligo.h[i]! * A; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      // fréquence (or)
      const fy = (f: number) => vy + vh - 6 - ((f - 30) / 240) * (vh * 0.3);
      g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.beginPath();
      for (let c = 0; c < cols; c += 2) { const i = Math.floor((c / cols) * n); const y = fy(ligo.fr[i]!); if (c === 0) g.moveTo(vx + c, y); else g.lineTo(vx + c, y); }
      g.stroke();
      g.fillStyle = C.goldB; g.textBaseline = "bottom";
      text(g, `fréquence : 35 → ~250 Hz (×${fmt(Math.pow(2, S.nOct), 0)} à l'écoute)`, vx + 6, vy + vh - 8 - vh * 0.3, vw - 12, `11px ${FONT.mono}`, C.goldB);
      g.fillStyle = C.soft; g.textBaseline = "top"; g.font = `11px ${FONT.mono}`;
      g.fillText("0", vx, vy + vh + 4); g.textAlign = "right"; g.fillText(`${fmt(ligo.dur, 2)} s`, vx + vw, vy + vh + 4); g.textAlign = "left";
      axisLabel("TEMPS (s)");
      if (playing && tp >= 0.2) cursor((tp - 0.2) / ligo.dur);
    } else {
      yLabel("LUMINOSITÉ RELATIVE (DONNÉES SIMULÉES)");
      const fl = (u: number) => { let v = 1 + 0.0005 * Math.sin(6.283 * 1.3 * u * 6); for (const c of [1.6 / 6, 4.4 / 6]) { const d = Math.abs(u - c) / (0.35 / 6); if (d < 1) v -= 0.01 * Math.min(1, (1 - d) * 4); } return v; };
      const fy = (v: number) => vy + 20 + ((1.003 - v) / 0.015) * (vh - 30);
      g.strokeStyle = C.warn; g.lineWidth = 1.4; g.beginPath();
      for (let c = 0; c <= vw; c += 2) { const y = fy(fl(c / vw)); if (c === 0) g.moveTo(vx + c, y); else g.lineTo(vx + c, y); }
      g.stroke();
      text(g, "transit : −1 %", vx + (1.6 / 6) * vw + 14, fy(0.992), vw * 0.5, `11px ${FONT.mono}`, C.warn);
      text(g, "codage choisi : luminosité → hauteur (−1 % ⇒ −25 % de fréquence)", vx + 6, vy + vh - 20, vw - 12, `italic 12px ${FONT.serif}`, C.muted);
      axisLabel("TEMPS (JOURS, COMPRIMÉS À L'ÉCOUTE)");
      if (playing) cursor(tp / 6);
    }
  };
  const ansRef = useRef(ans); ansRef.current = ans;
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ---------------------------------------------------------------- commandes
  const q = QUIZ[qi]!;
  const a = ans[q.id] ?? {};
  const score = QUIZ.filter((x) => { const r = ans[x.id]; return r?.checked && r.phen === x.phen && r.aud === x.aud; }).length;
  const checkedN = QUIZ.filter((x) => ans[x.id]?.checked).length;
  const fNat = obj.id === "voyager" ? fpe(ne) : obj.fNative;
  const heard = fNat !== null ? fNat * Math.pow(2, nOct) : null;
  const neRange = <Range label="Densité électronique (par cm³)" value={ne} min={0.001} max={0.3} log onChange={setNe} format={(v) => `${fmt(v, v < 0.01 ? 4 : 3)} cm⁻³`} />;
  const nePresets = (
    <div className="sv-row">
      <Button onClick={() => setNe(0.0015)}>Héliogaine</Button>
      <Button onClick={() => setNe(0.08)}>Milieu interstellaire</Button>
    </div>
  );

  let readouts: React.ReactNode, controls: React.ReactNode;
  if (screen === "gurnett") {
    readouts = <>
      <Metric label="Densité électronique" value={fmt(ne, ne < 0.01 ? 4 : 3)} unit="cm⁻³" />
      <Metric label="Fréquence plasma" value={fmtHz(fpe(ne))} tone="phos" />
      <Metric label="Air / milieu interstellaire" value={`~10${sup(Math.round(Math.log10(N_AIR_CM3 / 0.1)))}`} unit="fois plus dense" />
      <Metric label="Transposition" value="aucune" />
    </>;
    controls = <>
      {neRange}{nePresets}
      <Note>f_pe = 8,98 kHz × √(n_e en cm⁻³) : densité × 4, fréquence × 2. Hausse de hauteur = hausse de densité.</Note>
      <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Écouter la fréquence plasma" />
    </>;
  } else if (screen === "objets") {
    readouts = <>
      <Metric label="Famille" value={obj.fam === "A" || obj.fam === "B" ? obj.fam : obj.fam === "G" ? "gravitation" : "données"} tone="phos" />
      <Metric label="Fréquence native" value={fNat !== null ? fmtF(fNat) : "—"} />
      <Metric label="Mise en audio" value={obj.audio === "sonif" ? "sonification" : fmtFactor(nOct)} />
      <Metric label="Fréquence entendue" value={heard !== null ? fmtF(heard) : "codée"} />
    </>;
    controls = <>
      <Group title="Objet">
        <div className="sv-row" role="group" aria-label="Objet">
          {OBJECTS.map((o) => (
            <button key={o.id} type="button" className={`sv-btn${o.id === objId ? " is-primary" : ""}`} aria-pressed={o.id === objId} onClick={() => selObj(o.id)}>{o.short}</button>
          ))}
        </div>
      </Group>
      {obj.id === "voyager" ? <>{neRange}{nePresets}</> : null}
      {obj.nMax > obj.nMin ? <Range label="Transposer de" value={nOct} min={obj.nMin} max={obj.nMax} step={0.01} onChange={setNOct} format={(v) => (Math.abs(v) < 0.005 ? "0 (natif)" : `${fmtOct(v)} (${fmtFactor(v)})`)} /> : null}
      <Group title="Avant d'écouter">
        <p className="sv-note"><b>Physique.</b> {obj.vibre} {obj.milieu}</p>
        <p className="sv-note"><b>Force de rappel.</b> {obj.rappel}</p>
        <p className="sv-note"><b>Capteur.</b> {obj.capteur} <b>Grandeur enregistrée :</b> {obj.grandeur}</p>
        <p className="sv-note"><b>Fréquence native.</b> {obj.fText}.</p>
        <p className="sv-note"><b>Mise en audio.</b> {obj.audio === "sonif" ? obj.audioText : Math.abs(nOct) < 0.005 ? `${obj.audioText} Fréquence jouée : ${fNat !== null ? fmtF(fNat) : "—"}.` : `${fmtFactor(nOct)} (${fmtOct(nOct)})${fNat !== null && heard !== null ? ` : ${fmtF(fNat)} → ${fmtF(heard)}` : ""}. ${obj.audioText}`}</p>
      </Group>
      <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Écouter (son de synthèse)" />
    </>;
  } else {
    const setA = (patch: { phen?: Phen; aud?: Aud }) => setAns((s) => ({ ...s, [q.id]: { ...s[q.id], ...patch, checked: false } }));
    const ok = a.checked && a.phen === q.phen && a.aud === q.aud;
    readouts = <>
      <Metric label="Carte" value={`${qi + 1} / ${QUIZ.length}`} />
      <Metric label="Bien rangées" value={`${score} / ${checkedN}`} tone="phos" />
    </>;
    controls = <>
      <Group title={`Carte ${qi + 1}`}>
        <p className="sv-note" style={{ fontSize: "1rem", color: "var(--sv-parch)" }}>{q.text}</p>
        <Choice label="Qu'est-ce qui oscille ?" value={(a.phen ?? "") as Phen} options={PHEN_OPTS} onChange={(v) => setA({ phen: v })} />
        <Choice label="Comment l'entend-on ?" value={(a.aud ?? "") as Aud} options={AUD_OPTS} onChange={(v) => setA({ aud: v })} />
        <Button primary disabled={!a.phen || !a.aud} onClick={() => setAns((s) => ({ ...s, [q.id]: { ...s[q.id], checked: true } }))}>Vérifier</Button>
        {a.checked ? (
          <p className="sv-note" role="status" style={{ borderLeft: `2px solid ${ok ? C.phos : C.warn}`, paddingLeft: 10 }}>
            <b style={{ color: ok ? C.phos : C.warn }}>{ok ? "Juste." : `À corriger : ${q.phen === "A" ? "A (pression)" : q.phen === "B" ? "B (plasma)" : "autre physique"}, ${q.aud === "natif" ? "natif" : q.aud === "transpose" ? "transposé" : "sonification"}.`}</b> {q.why}
          </p>
        ) : null}
      </Group>
      <div className="sv-row">
        <Button disabled={qi === 0} onClick={() => setQi(qi - 1)}>Précédente</Button>
        <Button disabled={qi === QUIZ.length - 1} onClick={() => setQi(qi + 1)}>Suivante</Button>
      </div>
      <Button onClick={() => { setAns({}); setQi(0); }}>Recommencer</Button>
    </>;
  }

  return (
    <Frame id="S54"
      readouts={readouts}
      controls={<>
        <Choice label="Écran" value={screen} onChange={setScreen}
          options={[{ value: "gurnett", label: "1 · Antenne, pas micro" }, { value: "objets", label: "2 · Les objets" }, { value: "tri", label: "3 · Trier" }]} />
        {controls}
      </>}
      below={<Legend items={[
        { color: FAM_COLOR.A, label: "A · pression dans un fluide (Soleil, Persée, CMB)" },
        { color: FAM_COLOR.B, label: "B · onde de plasma, captée par antenne" },
        { color: FAM_COLOR.G, label: "onde gravitationnelle (LIGO)" },
        { color: FAM_COLOR.D, label: "C · sonification : un codage de données" },
      ]} />}
      limits={<>Qu'une piste soit audible ne dit rien de la nature de l'onde : Voyager (plasma) et LIGO (espace-temps) tombent dans la bande audio sans être des sons, et le Soleil ou Persée ne s'entendent qu'après transposition. Pour chaque piste, lire ce qui oscille, le milieu, la force de rappel, la grandeur enregistrée et la transformation audio. Tous les sons sont synthétisés dans le navigateur et annoncés avec leur transformation : aucun n'est un enregistrement. Les spectres (modes p, type III, Voyager PWS, CMB, courbe de lumière) sont des données simulées qui reprennent la forme publiée, pas les mesures. La fréquence plasma suit f_pe = (1/2π)·√(n_e e²/ε₀ m_e). Persée : période de ~10 millions d'années (Chandra, 2003), remontée de 57 ou 58 octaves comme la sonification NASA de 2022. Soleil : facteur ×42 000 (~15 octaves) de la sonification de Stanford. Le chirp de LIGO est une forme d'onde newtonienne simplifiée (masse de chirp ~30 masses solaires), pas les données du détecteur. Au clavier MIDI, la touche ne joue pas « la note » de l'objet : elle règle la transposition pour que la fréquence entendue de référence (celle de la mesure) soit la note, ramenée par octaves dans la plage du curseur ; le facteur reste affiché.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={screen === "tri" ? 2.4 : 1.45} minH={screen === "gurnett" ? (size.w > 0 && size.w < 640 ? 740 : 520) : screen === "tri" ? 220 : 460}
        label={screen === "gurnett" ? "À gauche, un microphone dans le vide interstellaire n'enregistre rien ; à droite, une antenne mesure les oscillations des électrons du plasma à la fréquence plasma." : screen === "objets" ? `${obj.name} : ${FAM_LABEL[obj.fam]}, fréquence native ${fNat !== null ? fmtF(fNat) : "sans objet"}.` : "Règle des fréquences de 10 puissance moins 16 à 10 puissance 8 hertz, avec les objets du jeu de tri."} />
    </Frame>
  );
}
