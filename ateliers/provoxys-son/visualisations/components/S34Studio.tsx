// S34 — Le studio : station de travail audionumérique (DAW) complète dans le navigateur.
// Morceau (pistes, clips, boucle), éditeur (piano roll, pas à pas), sept instruments de synthèse,
// douze effets d'insertion, deux bus de retour, table de mixage, master avec la mesure de sonie
// ITU-R BS.1770 (pondération K exacte, portes −70 LUFS et −10 LU) et la normalisation à −14 LUFS,
// clavier virtuel / d'ordinateur / MIDI, enregistrement avec décompte, sauvegarde et export WAV
// hors ligne. Tout reste dans le navigateur.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Frame } from "../shared/Frame";
import { useAnimation, useAudioOwner } from "../shared/hooks";
import { audioCtx, out, dbToGain } from "../shared/audio";
import { C } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { Loudness, encodeWav, dbfs } from "../shared/s34-dsp";
import { Engine, Transport, renderOffline } from "../shared/s34-engine";
import { SampleBank, INSTS, presetState } from "../shared/s34-inst";
import {
  barTicks, clickTicks, STEP, TPB, SIGS, GRIDS, clamp, uid, findClip, songEnd, validateProject, pcmToB64, b64ToPcm, trackColor, nextClipName,
  type Project, type Track, type NoteEv, type ProjectFile, type SampleData,
} from "../shared/s34-model";
import { DEMOS, makeDemo, emptyProject } from "../shared/s34-demos";
import { StudioCtx, type StudioApi, type Tab, type FxTarget } from "../shared/s34-api";
import { Icon, IconBtn, Pop, Sel, Seg, TickCtx, useBox, type TickInfo, type Lv, fmtDb } from "../shared/s34-ui-common";
import { DragValue } from "../shared/s34-controls";
import { Arrangement } from "../shared/s34-ui-arrange";
import { Editor } from "../shared/s34-ui-roll";
import { InstPanel } from "../shared/s34-ui-inst";
import { FxRack } from "../shared/s34-ui-fx";
import { Mixer } from "../shared/s34-ui-mixer";
import { MasterView, type Meas } from "../shared/s34-ui-master";
import { Keyboard, PC_KEYS, detectLayout, type KbdState } from "../shared/s34-ui-keys";
import { useMidi, useMidiState, enableMidi, focusMidi, midiState } from "../shared/midi";
import { CSS } from "../shared/s34-styles";

const STORE = "eci-s34-projet-v2";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "song", label: "Morceau", icon: "song" },
  { id: "edit", label: "Éditeur", icon: "edit" },
  { id: "inst", label: "Instrument", icon: "inst" },
  { id: "fx", label: "Effets", icon: "fx" },
  { id: "mix", label: "Mixeur", icon: "mixer" },
  { id: "master", label: "Master", icon: "master" },
];
const QUANT = [{ v: 0, l: "libre" }, { v: TPB / 4, l: "1/16" }, { v: TPB / 2, l: "1/8" }, { v: TPB, l: "1/4" }, { v: TPB / 6, l: "1/16 T" }];

type Rec = { on: boolean; track: string; clip: string; place: string; pending: Map<string, { m: number; v: number; tick: number }>; key: string; n: number };

export default function S34Studio({ seed = 34 }: VizProps) {
  void seed;
  // ---------------------------------------------------------------- projet + annuler / rétablir
  const init = useMemo(() => makeDemo("simple"), []);
  const [proj, setProjRaw] = useState<Project>(init);
  const projRef = useRef(proj);
  const hist = useRef<{ past: Project[]; future: Project[]; key: string; t: number }>({ past: [], future: [], key: "", t: 0 });
  const [, setHistTick] = useState(0);
  const update = useCallback((fn: (p: Project) => Project, key = "") => {
    const cur = projRef.current, next = fn(cur);
    if (next === cur) return;
    const H = hist.current, now = performance.now();
    const group = key && key === H.key && (key.startsWith("rec") || now - H.t < 1200);
    if (!group) { H.past.push(cur); if (H.past.length > 200) H.past.shift(); setHistTick((n) => n + 1); }
    H.key = key; H.t = now;
    if (H.future.length) { H.future = []; setHistTick((n) => n + 1); }
    projRef.current = next; setProjRaw(next);
  }, []);
  const doUndo = () => { const H = hist.current, prev = H.past.pop(); if (!prev) return; H.future.push(projRef.current); H.key = ""; projRef.current = prev; setProjRaw(prev); setHistTick((n) => n + 1); };
  const doRedo = () => { const H = hist.current, nx = H.future.pop(); if (!nx) return; H.past.push(projRef.current); H.key = ""; projRef.current = nx; setProjRaw(nx); setHistTick((n) => n + 1); };
  const replaceProject = (p: Project, msg?: string) => { update(() => p); const t = p.tracks[0]; setSel(t?.id ?? ""); const c = t?.arr[0] ? t.arr[0].clip : t?.clips[0]?.id ?? null; setOpen(t ? { track: t.id, clip: c } : null); setCursor(p.loop.on ? p.loop.a * barTicks(p.sig) : 0); resetMeasure(); if (msg) toast(msg); };

  // ---------------------------------------------------------------- état d'interface
  const [sel, setSel] = useState(init.tracks[0]!.id);
  const [open, setOpen] = useState<{ track: string; clip: string | null } | null>({ track: init.tracks[0]!.id, clip: init.tracks[0]!.arr[0]?.clip ?? null });
  const [tab, setTab] = useState<Tab>("edit");
  const [fxTarget, setFxTarget] = useState<FxTarget>(`t:${init.tracks[0]!.id}`);
  const [cursor, setCursorS] = useState(0);
  const cursorRef = useRef(0);
  const setCursor = (t: number) => { cursorRef.current = t; setCursorS(t); };
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [metro, setMetro] = useState(false);
  const [countIn, setCountIn] = useState(1);
  const [quantIn, setQuantIn] = useState(TPB / 4);
  const [normOn, setNormOn] = useState(false);
  const [kbdOpen, setKbdOpen] = useState(true);
  const [kbd, setKbdS] = useState<KbdState>({ oct: 3, vel: 0.8, layout: "azerty", pc: true, sustain: false });
  const setKbd = (p: Partial<KbdState>) => setKbdS((k) => ({ ...k, ...p }));
  const [held, setHeld] = useState<Set<number>>(new Set());
  const [help, setHelp] = useState(false);
  const [menu, setMenu] = useState<"" | "proj" | "export" | "rec">("");
  const [msg, setMsg] = useState<{ t: string; id: number } | null>(null);
  const [restore, setRestore] = useState<{ file: ProjectFile; when: string } | null>(null);
  const [exporting, setExporting] = useState<{ k: number; label: string } | null>(null);
  const [arrH, setArrH] = useState<number | null>(null);
  const [bankVer, setBankVer] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const recBtn = useRef<HTMLButtonElement | null>(null), projBtn = useRef<HTMLButtonElement | null>(null), expBtn = useRef<HTMLButtonElement | null>(null), helpBtn = useRef<HTMLButtonElement | null>(null);
  const fileIn = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const rootBox = useBox(rootRef);
  const compact = rootBox.w > 0 && rootBox.w < 760;
  const toast = useCallback((t: string) => setMsg({ t, id: Date.now() }), []);
  useEffect(() => { if (!msg) return; const id = window.setTimeout(() => setMsg(null), 5200); return () => window.clearTimeout(id); }, [msg]);
  useEffect(() => { void detectLayout().then((l) => setKbd({ layout: l })); }, []);
  // sur un écran étroit, la vue « morceau » devient un onglet
  useEffect(() => { if (!compact && tab === "song") setTab("edit"); }, [compact]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- moteur
  const audio = useAudioOwner("S34");
  const bank = useRef(new SampleBank()).current;
  const engine = useRef<Engine | null>(null);
  const building = useRef<Promise<Engine> | null>(null);
  const transport = useRef<Transport | null>(null);
  const meas = useRef<Meas>({ meter: new Loudness(), hist: { lufs: new Float32Array(150).fill(-Infinity), peak: new Float32Array(150).fill(-Infinity), rmsL: 0, rmsR: 0, pkL: 0, pkR: 0, i: 0, n: 0 }, normDb: 0 });
  const normRef = useRef(normOn); normRef.current = normOn;
  const metroRef = useRef(metro); metroRef.current = metro;
  const playingRef = useRef(false);
  const rec = useRef<Rec>({ on: false, track: "", clip: "", place: "", pending: new Map(), key: "", n: 0 });
  const live = useRef(new Map<string, { m: number; v: ReturnType<Engine["noteOn"]>; track: string }>());
  const sustained = useRef(new Set<string>());
  const exportCap = useRef<{ chunks: Float32Array[][]; frames: number; resolve: (c: Float32Array[]) => void } | null>(null);

  const resetMeasure = () => { const M = meas.current; M.meter.reset(); M.hist.lufs.fill(-Infinity); M.hist.peak.fill(-Infinity); M.hist.n = 0; };
  const onTap = (d: { t: string; z?: number[]; pk?: number[]; ms?: number[]; ch?: Float32Array[] }) => {
    const M = meas.current, H = M.hist;
    if (d.t === "b" && d.z && d.pk && d.ms) {
      H.pkL = Math.max(d.pk[0]!, H.pkL * 0.8); H.pkR = Math.max(d.pk[1]!, H.pkR * 0.8);
      H.rmsL = 0.7 * H.rmsL + 0.3 * Math.sqrt(d.ms[0]!); H.rmsR = 0.7 * H.rmsR + 0.3 * Math.sqrt(d.ms[1]!);
      if (!playingRef.current) return;
      const m = M.meter;
      m.push(d.z[0]!, d.z[1]!, Math.max(d.pk[0]!, d.pk[1]!));
      H.lufs[H.i] = m.momentary(); H.peak[H.i] = dbfs(Math.max(d.pk[0]!, d.pk[1]!));
      H.i = (H.i + 1) % H.lufs.length; H.n++;
      // normalisation « plateforme » : vise −14 LUFS intégrés, sans dépasser −1 dBFS de crête
      const e = engine.current;
      if (normRef.current && e && m.seconds() >= 2) {
        const I = m.integrated(), pk = dbfs(m.peak);
        if (Number.isFinite(I)) { const g = Math.min(-14 - I, -1 - pk); M.normDb = g; e.norm.gain.setTargetAtTime(dbToGain(g), e.c.currentTime, 0.3); }
      }
    } else if (d.t === "c" && d.ch && exportCap.current) exportCap.current.chunks.push(d.ch);
    else if (d.t === "e" && exportCap.current) {
      const X = exportCap.current; exportCap.current = null;
      const nc = X.chunks[0]?.length ?? 2, n = X.chunks.reduce((a, c) => a + c[0]!.length, 0);
      const chs = Array.from({ length: nc }, () => new Float32Array(n));
      let o = 0; for (const c of X.chunks) { for (let k = 0; k < nc; k++) chs[k]!.set(c[k]!, o); o += c[0]!.length; }
      X.resolve(chs);
    }
  };
  useEffect(() => { if (!normOn && engine.current) { meas.current.normDb = 0; const e = engine.current; e.norm.gain.setTargetAtTime(1, e.c.currentTime, 0.1); } }, [normOn]);

  const ensure = useCallback((): Promise<Engine> => {
    if (engine.current) return Promise.resolve(engine.current);
    if (building.current) return building.current;
    const c = audioCtx();
    building.current = (async () => {
      await Engine.prepare(c, true);
      const e = new Engine(c, { live: true, dest: out(), measure: true }, bank);
      e.sync(projRef.current);
      if (e.tap) e.tap.port.onmessage = (ev) => onTap(ev.data);
      engine.current = e;
      transport.current = new Transport(e, () => projRef.current, {
        metro: () => metroRef.current || rec.current.on,
        onEnd: () => { stopPlay(true); toast("Fin du morceau."); },
      });
      setEngineReady(true);
      return e;
    })();
    building.current.catch(() => { building.current = null; toast("Le moteur audio n'a pas pu démarrer dans ce navigateur."); });
    return building.current;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { engine.current?.sync(proj); }, [proj]);
  // enregistrements réels utilisés par le projet (préréglage, démo, fichier) : chargés dès qu'ils apparaissent
  useEffect(() => {
    const ids = proj.tracks.map((t) => t.inst.sample).filter((id) => id?.startsWith("real:") && !bank.get(id));
    if (ids.length) void bank.loadReal(ids, audioCtx()).then((n) => { if (n) setBankVer((k) => k + 1); }).catch(() => toast("Un enregistrement du projet n'a pas pu être chargé."));
  }, [proj]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Prend la sortie audio (l'atelier qui jouait s'arrête) ; « couper tout » arrête le studio. */
  const claim = () => { if (!audio.playing) audio.start(() => { stopPlay(false); engine.current?.allOff(true); }); };

  // ---------------------------------------------------------------- transport
  const startPlay = async (withRec = false) => {
    const e = await ensure();
    claim();
    const P = projRef.current, bar = barTicks(P.sig);
    let from = cursorRef.current;
    if (P.loop.on && (from < P.loop.a * bar || from >= P.loop.b * bar)) from = P.loop.a * bar;
    resetMeasure();
    playingRef.current = true; setPlaying(true);
    transport.current!.start(from, withRec ? countIn : 0);
    playFrom.current = from;
  };
  const playFrom = useRef(0);
  function stopPlay(keepPos: boolean) {
    const tr = transport.current, e = engine.current;
    if (rec.current.on) finishRecord();
    let pos: number | null = null;
    if (tr && e && tr.running) pos = tr.posAt(e.c.currentTime - ((e.c as AudioContext).outputLatency || 0));
    tr?.stop();
    e?.allOff(false);
    playingRef.current = false; setPlaying(false); setRecording(false);
    if (keepPos && pos !== null && pos >= 0) setCursor(Math.floor(pos / STEP) * STEP);
    else setCursor(playFrom.current);
  }
  const togglePlay = () => { if (playingRef.current) stopPlay(true); else void startPlay(false); };
  const stopBtn = () => {
    if (playingRef.current) { stopPlay(false); return; }
    // deuxième arrêt : retour au début de la boucle (ou du morceau) et silence des queues
    engine.current?.panic();
    const P = projRef.current;
    setCursor(P.loop.on ? P.loop.a * barTicks(P.sig) : 0);
  };
  const home = () => { const P = projRef.current; const t = P.loop.on && cursorRef.current > P.loop.a * barTicks(P.sig) ? P.loop.a * barTicks(P.sig) : 0; if (playingRef.current) { stopPlay(false); setCursor(t); void startPlay(false); } else setCursor(t); };
  const taps = useRef<number[]>([]);
  const tapTempo = () => {
    const now = performance.now(), T = taps.current;
    if (T.length && now - T[T.length - 1]! > 2000) T.length = 0;
    T.push(now); if (T.length > 5) T.shift();
    if (T.length >= 2) { const iv = (T[T.length - 1]! - T[0]!) / (T.length - 1); update((p) => ({ ...p, bpm: Math.round(clamp(60000 / iv, 40, 220)) }), "tap"); }
  };

  // ---------------------------------------------------------------- enregistrement
  const startRecord = async () => {
    if (playingRef.current) stopPlay(false);
    const P = projRef.current, bar = barTicks(P.sig);
    const target = P.tracks.find((t) => t.arm) ?? P.tracks.find((t) => t.id === sel) ?? P.tracks[0];
    if (!target) return;
    let from = cursorRef.current;
    if (P.loop.on && (from < P.loop.a * bar || from >= P.loop.b * bar)) from = P.loop.a * bar;
    const atBar = Math.floor(from / bar);
    let pl = target.arr.find((p) => atBar >= p.at && atBar < p.at + p.len);
    let clipId = pl?.clip ?? "";
    const next: Project = { ...P, demo: null, tracks: P.tracks.map((t) => (t.id === target.id ? { ...t, arm: true } : t)) };
    if (!pl) {
      const bars = P.loop.on ? clamp(P.loop.b - P.loop.a, 1, 8) : 4;
      const at = P.loop.on ? P.loop.a : atBar;
      const c = { id: uid("c"), name: nextClipName(target), bars, notes: [] as NoteEv[] };
      pl = { id: uid("p"), clip: c.id, at, len: bars };
      clipId = c.id;
      const T = next.tracks.find((t) => t.id === target.id)!;
      next.tracks = next.tracks.map((t) => (t.id === target.id ? { ...T, clips: [...T.clips, c], arr: [...T.arr.filter((q) => q.at + q.len <= at || q.at >= at + bars), pl!] } : t));
    }
    const key = `rec${Date.now()}`;
    update(() => next, key);
    rec.current = { on: true, track: target.id, clip: clipId, place: pl.id, pending: new Map(), key, n: 0 };
    setSel(target.id); setOpen({ track: target.id, clip: clipId });
    setRecording(true);
    await startPlay(true);
    toast(`Enregistrement sur « ${target.name} »${countIn ? ` après ${countIn} mesure${countIn > 1 ? "s" : ""} de décompte` : ""}. Jouez au clavier.`);
  };
  /** Position (ticks du morceau) de ce que l'on entend maintenant. */
  const heardPos = () => { const e = engine.current, tr = transport.current; if (!e || !tr || !tr.running) return null; return tr.posAt(e.c.currentTime - ((e.c as AudioContext).outputLatency || 0)); };
  const recNote = (m: number, v: number, t0: number, t1: number) => {
    const R = rec.current, P = projRef.current, bar = barTicks(P.sig);
    const tr = P.tracks.find((t) => t.id === R.track); const pl = tr?.arr.find((p) => p.id === R.place); const c = tr && findClip(tr, R.clip);
    if (!tr || !pl || !c) return;
    const ct = c.bars * bar, loopLen = P.loop.on ? (P.loop.b - P.loop.a) * bar : Infinity;
    let d = t1 - t0; if (d <= 0 && Number.isFinite(loopLen)) d += loopLen;
    d = Math.max(6, Math.min(d, ct));
    let s = t0 - pl.at * bar; s = ((s % ct) + ct) % ct;
    if (quantIn > 0) { s = Math.round(s / quantIn) * quantIn; if (s >= ct) s -= ct; d = Math.max(quantIn / 2, Math.round(d / quantIn) * quantIn || quantIn); }
    const note: NoteEv = { s: Math.round(s), d: Math.round(d), m: tr.inst.kind === "drums" ? clamp(m - 36, 0, 7) : m, v: clamp(v, 0.05, 1) };
    if (tr.inst.kind === "drums") note.d = STEP;
    R.n++;
    update((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === R.track ? { ...t, clips: t.clips.map((x) => (x.id === R.clip ? { ...x, notes: [...x.notes, note] } : x)) } : t)) }), R.key);
  };
  function finishRecord() {
    const R = rec.current; if (!R.on) return;
    const pos = heardPos();
    if (pos !== null) for (const p of R.pending.values()) recNote(p.m, p.v, p.tick, pos);
    R.pending.clear(); R.on = false;
    toast(R.n ? `${R.n} note${R.n > 1 ? "s" : ""} enregistrée${R.n > 1 ? "s" : ""} (une seule étape d'annulation).` : "Aucune note enregistrée.");
  }

  // ---------------------------------------------------------------- jeu en direct
  const liveOn = (m: number, v: number, src: string) => {
    const P = projRef.current;
    const target = rec.current.on ? rec.current.track : sel;
    const tr = P.tracks.find((t) => t.id === target) ?? P.tracks[0]; if (!tr) return;
    const key = `${src}`;
    const prev = live.current.get(key); if (prev) prev.v?.release(engine.current?.c.currentTime ?? 0);
    const go = (e: Engine) => {
      claim();
      // batterie : les touches du clavier jouent les pads à partir du do2 (MIDI 36)
      const mm = tr.inst.kind === "drums" ? clamp(m - 36, 0, 7) : m;
      const voice = e.noteOn(tr.id, mm, v, e.c.currentTime);
      live.current.set(key, { m, v: voice, track: tr.id });
    };
    if (engine.current) go(engine.current); else void ensure().then(go);
    setHeld((h) => { const n = new Set(h); n.add(m); return n; });
    if (rec.current.on) { const pos = heardPos(); if (pos !== null && pos >= transport.current!.prerollEnd) rec.current.pending.set(key, { m, v, tick: pos }); }
  };
  const liveOff = (m: number, src: string) => {
    const key = `${src}`;
    const it = live.current.get(key);
    if (it) {
      if (kbdRef.current.sustain) sustained.current.add(key);
      else { it.v?.release(engine.current?.c.currentTime ?? 0); live.current.delete(key); }
    }
    setHeld((h) => { const n = new Set(h); n.delete(m); return n; });
    const R = rec.current;
    if (R.on) { const p = R.pending.get(key); const pos = heardPos(); if (p && pos !== null) { R.pending.delete(key); recNote(p.m, p.v, p.tick, pos); } }
  };
  const kbdRef = useRef(kbd); kbdRef.current = kbd;
  useEffect(() => {
    if (kbd.sustain) return;
    const t = engine.current?.c.currentTime ?? 0;
    for (const k of sustained.current) { const it = live.current.get(k); if (it && !held.has(it.m)) { it.v?.release(t); live.current.delete(k); } }
    sustained.current.clear();
  }, [kbd.sustain]); // eslint-disable-line react-hooks/exhaustive-deps
  useMidi("S34", {
    noteOn: (m, v) => liveOn(m, v, `midi${m}`),
    noteOff: (m) => liveOff(m, `midi${m}`),
    sustain: (on) => setKbd({ sustain: on }),
  }, { ownKeys: true, hint: "Les touches jouent l'instrument de la piste choisie (ou armée) ; la vélocité fixe le niveau ; la pédale retient les notes ; en enregistrement, les notes s'inscrivent dans le clip." });
  const ms = useMidiState();
  const midi = { on: ms.status === "on", ok: ms.supported ? (ms.status === "denied" ? false : null) : false, n: ms.inputs.length, err: ms.supported ? ms.error || "Accès MIDI refusé." : "Web MIDI n'est pas disponible dans ce navigateur." };
  const toggleMidi = async () => {
    if (!ms.supported) { toast("Web MIDI n'est pas disponible dans ce navigateur."); return; }
    focusMidi("S34");
    const ok = await enableMidi();
    if (!ok) { toast("Accès MIDI refusé par le navigateur."); return; }
    const n = midiState().inputs.length;
    toast(n ? `${n} entrée${n > 1 ? "s" : ""} MIDI branchée${n > 1 ? "s" : ""}.` : "MIDI actif : aucun clavier branché pour l'instant.");
  };

  // ---------------------------------------------------------------- API des panneaux
  const selectTrack = (id: string) => {
    setSel(id); setFxTarget((f) => (f.startsWith("t:") ? `t:${id}` : f));
    const t = projRef.current.tracks.find((x) => x.id === id); if (!t) return;
    if (open?.track !== id) {
      const bar = barTicks(projRef.current.sig), at = cursorRef.current / bar;
      const pl = t.arr.find((p) => at >= p.at && at < p.at + p.len) ?? t.arr[0];
      setOpen({ track: id, clip: pl?.clip ?? t.clips[0]?.id ?? null });
    }
  };
  const apiRef = useRef<StudioApi | null>(null);
  const api: StudioApi = {
    proj: () => projRef.current, update,
    editTrack: (id, fn, key) => update((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === id ? fn(t) : t)) }), key),
    select: selectTrack,
    openClip: (track, clip, show) => { setSel(track); setOpen({ track, clip }); if (show) setTab("edit"); },
    setTab, setFxTarget,
    preview: (trackId, m, v = 0.8, dur = 0.4) => {
      const go = (e: Engine) => { claim(); e.noteOn(trackId, m, v, e.c.currentTime + 0.005, dur); };
      if (engine.current) go(engine.current); else void ensure().then(go);
    },
    liveOn, liveOff, ensure,
    eng: () => engine.current, tr: () => transport.current,
    bank, toast, setCursor, cursor: () => cursorRef.current, bankVer, bumpBank: () => setBankVer((n) => n + 1),
  };
  apiRef.current = api;
  // harnais de test (?force=1) : accès en lecture au moteur et au projet, pour les vérifications automatiques
  if ((window as unknown as { __SV_FORCE?: boolean }).__SV_FORCE) (window as unknown as { __S34?: unknown }).__S34 = {
    api: apiRef, eng: () => engine.current, tr: () => transport.current, proj: () => projRef.current, bank, meas, renderOffline, makeDemo, DEMOS, presetState, replace: (p: Project) => replaceProject(p), hist,
    undo: () => doUndo(), redo: () => doRedo(), liveOn, liveOff, startRecord: () => startRecord(), stop: () => stopPlay(false), fileOf: (p: Project) => fileOf(p), loadFile: (f: ProjectFile) => loadFile(f, "test"),
  };

  // ---------------------------------------------------------------- sauvegarde, chargement, export
  const samplesOf = (P: Project): SampleData[] => {
    const ids = new Set(P.tracks.map((t) => t.inst.sample).filter((s): s is string => !!s && s.startsWith("user:")));
    return [...ids].map((id) => { const s = bank.get(id); return s ? { id, name: s.name, fs: s.buf.sampleRate, pcm: pcmToB64(s.buf.getChannelData(0)) } : null; }).filter((x): x is SampleData => !!x);
  };
  const fileOf = (P: Project, withSamples = true): ProjectFile => ({ app: "eci-studio-S34", v: 2, saved: new Date().toISOString(), project: P, samples: withSamples ? samplesOf(P) : [] });
  const loadFile = async (f: ProjectFile, msgTxt: string) => {
    const P = validateProject(f.project);
    if (!P) { toast("Ce fichier n'est pas un projet du studio (ou il est abîmé)."); return; }
    if (Array.isArray(f.samples) && f.samples.length) {
      const e = await ensure();
      for (const s of f.samples.slice(0, 16)) {
        try { const d = b64ToPcm(s.pcm); const b = e.c.createBuffer(1, d.length, s.fs || e.c.sampleRate); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); bank.put(s.id, s.name, b); } catch { /* échantillon illisible : ignoré */ }
      }
      setBankVer((n) => n + 1);
    }
    replaceProject(P, msgTxt);
  };
  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40) || "projet";
  const saveFile = () => { download(new Blob([JSON.stringify(fileOf(projRef.current))], { type: "application/json" }), `eci-studio-${slug(projRef.current.name)}.json`); toast("Projet enregistré dans un fichier (téléchargé)."); };
  const openFile = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) { toast("Fichier trop gros pour un projet (plus de 30 Mo)."); return; }
    try { await loadFile(JSON.parse(await f.text()) as ProjectFile, `Projet « ${f.name} » ouvert.`); } catch { toast("Ce fichier n'a pas pu être lu."); }
  };
  // sauvegarde automatique dans ce navigateur (une seconde après la dernière modification)
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current) { touched.current = true; return; }
    const id = window.setTimeout(() => {
      try {
        let s = JSON.stringify(fileOf(projRef.current));
        if (s.length > 3_500_000) s = JSON.stringify(fileOf(projRef.current, false));
        localStorage.setItem(STORE, s);
      } catch { /* stockage plein ou interdit : on continue sans */ }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [proj]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try {
      const s = localStorage.getItem(STORE); if (!s) return;
      const f = JSON.parse(s) as ProjectFile;
      if (f?.app === "eci-studio-S34" && validateProject(f.project)) setRestore({ file: f, when: new Date(f.saved).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) });
    } catch { /* rien à restaurer */ }
  }, []);
  const clearStore = () => { try { localStorage.removeItem(STORE); } catch { /* */ } setRestore(null); toast("Sauvegarde locale effacée."); };

  /** Export : rendu hors ligne (OfflineAudioContext) ; repli : capture en temps réel du master. */
  const exportWav = async (mode: "loop" | "song" | "track") => {
    setMenu("");
    const P = projRef.current, bar = barTicks(P.sig);
    const end = Math.max(1, songEnd(P));
    const [a, b] = mode === "loop" && P.loop.on ? [P.loop.a, P.loop.b] : [0, end];
    const only = mode === "track" ? new Set([sel]) : undefined;
    const tname = P.tracks.find((t) => t.id === sel)?.name ?? "piste";
    const label = mode === "track" ? `piste « ${tname} »` : mode === "loop" && P.loop.on ? `boucle ${a + 1}–${b}` : `morceau (${end} mesures)`;
    setExporting({ k: 0, label });
    const fs = (await ensure()).c.sampleRate;
    try { await bank.loadReal(P.tracks.map((t) => t.inst.sample), audioCtx()); } catch { /* le rendu le dira : échantillon muet */ }
    try {
      const r = await renderOffline(P, bank, fs, a, b, only, (k) => setExporting({ k, label }));
      download(encodeWav(r.chs, r.fs), `eci-studio-${slug(P.name)}${mode === "track" ? `-${slug(tname)}` : ""}-${Math.round(P.bpm)}bpm.wav`);
      toast(`Export WAV : ${r.seconds.toFixed(1).replace(".", ",")} s, 16 bits, ${r.fs} Hz · sonie intégrée ${fmtDb(r.I)} LUFS · crête ${fmtDb(dbfs(r.peak))} dBFS.`);
    } catch {
      // repli : lecture en temps réel et capture du master (avant normalisation)
      try {
        const e = await ensure();
        if (!e.tap || only) throw new Error("capture");
        const seconds = ((b - a) * bar * 60) / (P.bpm * TPB);
        const chs = await new Promise<Float32Array[]>((resolve) => {
          exportCap.current = { chunks: [], frames: 0, resolve };
          setCursor(a * bar);
          void startPlay(false).then(() => { e.tap!.port.postMessage({ cap: { start: transport.current!.startTime, frames: Math.round((seconds + 1) * e.c.sampleRate) } }); });
        });
        stopPlay(false);
        download(encodeWav(chs, e.c.sampleRate), `eci-studio-${slug(P.name)}-capture.wav`);
        toast("Export par capture en temps réel (le rendu hors ligne n'est pas disponible ici).");
      } catch { toast("L'export n'a pas pu être fabriqué dans ce navigateur."); }
    } finally { setExporting(null); }
  };

  // ---------------------------------------------------------------- démontage : tout libérer
  useEffect(() => () => {
    transport.current?.stop(); transport.current = null;
    const e = engine.current; engine.current = null;
    if (e) { e.allOff(true); e.dispose(); }
    live.current.clear();
  }, []);

  // ---------------------------------------------------------------- clavier de l'atelier (focus dans le studio seulement)
  const isText = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes((el as HTMLInputElement).type)) || el.isContentEditable);
  const pcDown = useRef(new Set<string>());
  const onRootKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isText(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === " " || e.code === "Space") { e.preventDefault(); if (!e.repeat) togglePlay(); return; }
    if (mod && (e.key === "z" || e.key === "Z")) { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); return; }
    if (mod && (e.key === "y" || e.key === "Y")) { e.preventDefault(); doRedo(); return; }
    if (mod && (e.key === "s" || e.key === "S")) { e.preventDefault(); saveFile(); return; }
    if (mod || e.altKey) return;
    if (e.key === "?" ) { e.preventDefault(); setHelp(true); return; }
    // clavier musical (touches physiques) : actif si choisi et si le focus n'est pas sur un canvas d'édition qui gère ses flèches
    if (kbd.pc && (PC_KEYS[e.code] !== undefined || ["KeyZ", "KeyX", "KeyC", "KeyV"].includes(e.code))) {
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === "KeyZ") { setKbd({ oct: Math.max(-1, kbd.oct - 1) }); return; }
      if (e.code === "KeyX") { setKbd({ oct: Math.min(7, kbd.oct + 1) }); return; }
      if (e.code === "KeyC") { setKbd({ vel: clamp(kbd.vel - 0.1, 0.1, 1) }); return; }
      if (e.code === "KeyV") { setKbd({ vel: clamp(kbd.vel + 0.1, 0.1, 1) }); return; }
      const m = 12 * (kbd.oct + 2) + PC_KEYS[e.code]!;
      pcDown.current.add(e.code);
      liveOn(m, kbd.vel, `k${e.code}`);
      return;
    }
    if (e.key === "Home") { e.preventDefault(); home(); return; }
    if (e.key === "Enter" && e.target === rootRef.current) { e.preventDefault(); stopBtn(); return; }
    if (!kbd.pc) {
      if (e.key === "r" || e.key === "R") { e.preventDefault(); if (recording) stopPlay(true); else void startRecord(); return; }
      if (e.key === "l" || e.key === "L") { e.preventDefault(); update((p) => ({ ...p, loop: { ...p.loop, on: !p.loop.on } }), "loop"); return; }
      if (e.key === "m" || e.key === "M") { e.preventDefault(); setMetro((x) => !x); return; }
    }
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= 6 && e.code.startsWith("Digit")) { const t = (compact ? TABS : TABS.slice(1))[n - 1]; if (t) { e.preventDefault(); setTab(t.id); } }
  };
  const onRootKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === " " || e.code === "Space") && !isText(e.target)) e.preventDefault();
    if (pcDown.current.has(e.code)) { pcDown.current.delete(e.code); const m = 12 * (kbd.oct + 2) + PC_KEYS[e.code]!; liveOff(m, `k${e.code}`); }
  };
  // perte du focus : aucune note ne reste coincée
  const onRootBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (rootRef.current?.contains(e.relatedTarget as Node | null)) return;
    for (const code of pcDown.current) { const m = 12 * (kbd.oct + 2) + (PC_KEYS[code] ?? 0); liveOff(m, `k${code}`); }
    pcDown.current.clear();
  };
  const onRootDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = rootRef.current;
    if (r && !r.contains(document.activeElement) && !(e.target as HTMLElement).closest("input,select,textarea,button,canvas,[tabindex]")) r.focus({ preventScroll: true });
  };

  // ---------------------------------------------------------------- boucle d'animation unique (aucun setState par image)
  const subs = useRef(new Set<(i: TickInfo) => void>());
  const tickApi = useMemo(() => ({ add: (fn: (i: TickInfo) => void) => { subs.current.add(fn); return () => { subs.current.delete(fn); }; } }), []);
  const lvMap = useRef(new Map<string, Lv>());
  const tbuf = useRef(new Float32Array(2048));
  const lvLast = useRef(0);
  const lcd = useRef<Record<string, HTMLElement | null>>({});
  const shown = useRef({ pos: "", time: "", lufs: "" });
  const draw = () => {
    const e = engine.current, tr = transport.current, now = performance.now();
    const running = !!(tr && tr.running && e);
    let pos: number | null = null;
    if (running) pos = tr!.posAt(e!.c.currentTime - ((e!.c as AudioContext).outputLatency || 0));
    // niveaux des tranches (analyseurs), seulement quand ça sert
    const L = lvMap.current;
    if (e && (running || now - lvLast.current < 2500 || live.current.size)) {
      if (running || live.current.size) lvLast.current = now;
      const b = tbuf.current as Float32Array<ArrayBuffer>;
      const rd = (an: AnalyserNode) => { an.getFloatTimeDomainData(b); let p = 0, s = 0; for (let k = 0; k < b.length; k++) { const x = b[k]!; const a = x < 0 ? -x : x; if (a > p) p = a; s += x * x; } return [p, Math.sqrt(s / b.length)] as const; };
      const put = (k: string, m: { anL: AnalyserNode; anR: AnalyserNode } | null | undefined) => { if (!m) return; const [l, rl] = rd(m.anL), [r, rr] = rd(m.anR); L.set(k, { l, r, rl, rr }); };
      for (const [id, s] of e.strips) put(`t:${id}`, s.meter);
      e.rets.forEach((r, i) => put(`r${i}`, r.meter));
      put("m", e.mMeter);
    } else if (L.size) L.clear();
    const info: TickInfo = { now, eng: e, tr, pos, playing: running, lv: L };
    for (const f of subs.current) { try { f(info); } catch { /* un panneau fautif ne bloque pas les autres */ } }
    // afficheur du transport
    const P = projRef.current, bar = barTicks(P.sig), ct = clickTicks(P.sig);
    const R = lcd.current;
    let txt: string, time: string;
    const p = pos ?? cursorRef.current;
    if (pos !== null && pos < 0) { txt = `−${Math.ceil(-pos / ct)}`; time = "décompte"; }
    else {
      const b0 = Math.floor(p / bar), inb = p - b0 * bar;
      txt = `${b0 + 1}.${Math.floor(inb / ct) + 1}.${Math.floor((inb % ct) / STEP) + 1}`;
      const secs = (p * 60) / (P.bpm * TPB);
      time = `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, "0")},${Math.floor((secs * 10) % 10)}`;
    }
    if (txt !== shown.current.pos && R.pos) { shown.current.pos = txt; R.pos.textContent = txt; }
    if (time !== shown.current.time && R.time) { shown.current.time = time; R.time.textContent = time; }
    const H = meas.current.hist, M = meas.current.meter;
    const mm = (el: HTMLElement | null | undefined, v: number) => { if (!el) return; const t = `inset(0 ${((1 - clamp((dbfs(v) + 48) / 48, 0, 1)) * 100).toFixed(1)}% 0 0)`; if (el.style.clipPath !== t) el.style.clipPath = t; };
    mm(R.mmL, H.pkL); mm(R.mmR, H.pkR);
    if (now % 120 < 20 || !shown.current.lufs) {
      const Mo = M.momentary(), t = Number.isFinite(Mo) && Mo > -70 && running ? `${fmtDb(Mo)} LUFS` : "— LUFS";
      if (t !== shown.current.lufs && R.lufs) { shown.current.lufs = t; R.lufs.textContent = t; }
    }
  };
  useAnimation(draw, true, { fps: 60, visRef: rootRef });

  // ---------------------------------------------------------------- rendu
  const P = proj;
  const H = hist.current;
  const selTrack = P.tracks.find((t) => t.id === sel) ?? P.tracks[0];
  useEffect(() => { if (!P.tracks.some((t) => t.id === sel) && P.tracks[0]) selectTrack(P.tracks[0].id); }, [P.tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  const demo = DEMOS.find((d) => d.id === P.demo);
  const arrAuto = clamp(44 + 30 + P.tracks.length * (compact ? 56 : 54) + 40, 200, 420);
  // écran étroit (onglet « Morceau ») : outils + règle + pistes + « + Piste » + barre d'actions, sans dépasser la fenêtre
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const arrCompact = clamp(52 + 34 + P.tracks.length * 56 + 48 + 6 + 54, 300, Math.max(300, Math.min(600, vh - 70)));
  // plein écran : le morceau prend au plus 30 % de la hauteur, l'éditeur le reste
  const isFull = !!rootRef.current?.closest(".atelier.is-full");
  const arrHeight = arrH ?? (isFull && rootBox.h > 0 ? clamp(Math.min(arrAuto, rootBox.h * 0.3), 170, 420) : arrAuto);
  const split = useRef<{ y0: number; h0: number } | null>(null);
  const lowerTabs = compact ? TABS : TABS.slice(1);
  const sigId = SIGS.find((s) => s.sig.n === P.sig.n && s.sig.d === P.sig.d)?.id ?? "4/4";
  const openTrack = P.tracks.find((t) => t.id === open?.track) ?? selTrack;

  const masterMini = (
    <button type="button" className="s34-mm" onClick={() => setTab("master")} aria-label="Ouvrir le master et la mesure de sonie">
                <span className="s34-gk">Master</span>
                <span className="s34-mm-bars" aria-hidden="true"><i ref={(el) => { lcd.current.mmL = el; }} /><i ref={(el) => { lcd.current.mmR = el; }} /></span>
                <span className="s34-mm-v" ref={(el) => { lcd.current.lufs = el; }}>— LUFS</span>
              </button>
  );
  return (
    <Frame id="S34" layout="stack"
    >
      <style>{CSS}</style>
      <TickCtx.Provider value={tickApi}>
        <StudioCtx.Provider value={api}>
          <div className={`s34${compact ? " is-compact" : ""}${compact && tab === "song" ? " is-song" : ""}${playing ? " is-playing" : ""}${recording ? " is-rec" : ""}`} ref={rootRef} tabIndex={-1}
            onKeyDown={onRootKey} onKeyUp={onRootKeyUp} onBlur={onRootBlur} onPointerDownCapture={onRootDown}
            role="region" aria-label="Studio : barre d'espace pour lire ou arrêter, point d'interrogation pour l'aide.">
            {/* ------------------------------------------------ transport */}
            <div className="s34-tp" role="toolbar" aria-label="Transport">
              <div className="s34-tp-g s34-tp-main">
                <IconBtn icon="home" label="Retour au début" kbd="Origine" onClick={home} />
                <button type="button" className={`s34-b s34-play${playing ? " is-on" : ""}`} aria-pressed={playing} onClick={togglePlay} title={playing ? "Pause (barre d'espace)" : "Lecture (barre d'espace)"}>
                  <Icon name={playing ? "pause" : "play"} /><span>{playing ? "Pause" : "Lecture"}</span>
                </button>
                <IconBtn icon="stop" label="Arrêt (deux fois : retour au début et silence)" kbd="Entrée" onClick={stopBtn} />
                <IconBtn icon="rec" className="s34-recb" label={recording ? "Arrêter l'enregistrement" : "Enregistrer dans la piste armée (ou choisie)"} kbd="R" on={recording} onClick={() => { if (recording) stopPlay(true); else void startRecord(); }} />
                <button ref={recBtn} type="button" className="s34-b s34-recopt" aria-haspopup="menu" aria-expanded={menu === "rec"} onClick={() => setMenu(menu === "rec" ? "" : "rec")} title="Réglages de l'enregistrement" aria-label="Réglages de l'enregistrement"><Icon name="down" size={12} /></button>
                <Pop open={menu === "rec"} onClose={() => setMenu("")} label="Enregistrement" className="s34-menu s34-menu-rec" anchorRef={recBtn}>
                  <p className="s34-menu-h">Enregistrement</p>
                  <div className="s34-menu-body">
                    <Seg label="Décompte" value={countIn} onChange={setCountIn} options={[{ v: 0, l: "aucun" }, { v: 1, l: "1 mesure" }, { v: 2, l: "2 mesures" }]} />
                    <Seg label="Quantifier les notes jouées" value={quantIn} onChange={setQuantIn} options={QUANT.map((q) => ({ v: q.v, l: q.l }))} />
                    <p className="s34-menu-note">Le clavier (virtuel, d'ordinateur ou MIDI) enregistre dans la piste armée ●, sinon dans la piste choisie. Le métronome bat pendant l'enregistrement ; les notes s'ajoutent au clip qui passe sous la tête (en boucle : superposition).</p>
                  </div>
                </Pop>
              </div>
              <div className="s34-lcd" aria-live="off">
                <span className="s34-lcd-k">Mesure · temps · pas</span>
                <span className="s34-lcd-pos" ref={(el) => { lcd.current.pos = el; }}>1.1.1</span>
                <span className="s34-lcd-sub"><span ref={(el) => { lcd.current.time = el; }}>0:00,0</span><span>{P.sig.n}/{P.sig.d}</span></span>
              </div>
              <DragValue label="Tempo" value={P.bpm} min={40} max={220} def={demo ? demo.make().bpm : 110} step={1} unit="bpm" onChange={(v) => update((p) => ({ ...p, bpm: Math.round(v) }), "bpm")} format={(v) => String(Math.round(v))}
                post={<button type="button" className="s34-b" onClick={tapTempo} title="Tapez au moins deux fois en rythme">Tap</button>} />
              <div className="s34-tp-g">
                <Sel label="Mesure" value={sigId} options={SIGS.map((s) => ({ v: s.id, l: s.label }))} onChange={(id) => { const s = SIGS.find((x) => x.id === id)!; update((p) => ({ ...p, sig: s.sig })); }} title="Signature rythmique" />
              </div>
              <DragValue label="Swing" value={Math.round(P.swing * 100)} min={50} max={75} def={50} step={1} unit="%" onChange={(v) => update((p) => ({ ...p, swing: v / 100 }), "swing")} format={(v) => String(Math.round(v))} />
              <div className="s34-tp-g">
                <span className="s34-gk">Options</span>
                <div className="s34-row">
                  <IconBtn icon="loop" label={`Boucle ${P.loop.a + 1}–${P.loop.b}`} kbd="L" on={P.loop.on} onClick={() => update((p) => ({ ...p, loop: { ...p.loop, on: !p.loop.on } }), "loop")} />
                  <IconBtn icon="metro" label="Métronome" kbd="M" on={metro} onClick={() => setMetro((m) => !m)} />
                </div>
              </div>
              <div className="s34-tp-g">
                <span className="s34-gk">Annuler</span>
                <div className="s34-row">
                  <IconBtn icon="undo" label="Annuler" kbd="Ctrl/Cmd + Z" onClick={doUndo} disabled={!H.past.length} />
                  <IconBtn icon="redo" label="Rétablir" kbd="Ctrl/Cmd + Maj + Z" onClick={doRedo} disabled={!H.future.length} />
                </div>
              </div>
              <div className="s34-tp-g s34-tp-proj">
                <span className="s34-gk">Projet</span>
                <div className="s34-row">
                  <button ref={projBtn} type="button" className="s34-b s34-projb" aria-haspopup="menu" aria-expanded={menu === "proj"} onClick={() => setMenu(menu === "proj" ? "" : "proj")} title="Démos, nouveau, ouvrir, enregistrer">
                    <Icon name="file" size={16} /><span className="s34-projn">{P.name}</span><Icon name="down" size={12} />
                  </button>
                  <button ref={expBtn} type="button" className="s34-b" aria-haspopup="menu" aria-expanded={menu === "export"} onClick={() => setMenu(menu === "export" ? "" : "export")} disabled={!!exporting} title="Exporter en WAV">
                    <Icon name="export" size={16} />{compact ? null : " WAV"}
                  </button>
                </div>
                <Pop open={menu === "proj"} onClose={() => setMenu("")} label="Projet" className="s34-menu s34-menu-proj" anchorRef={projBtn}>
                  <label className="s34-menu-name"><span className="s34-gk">Nom du projet</span>
                    <input value={P.name} maxLength={60} onChange={(e) => { const v = e.currentTarget.value; update((p) => ({ ...p, name: v }), "pname"); }} onKeyDown={(e) => e.stopPropagation()} /></label>
                  <p className="s34-menu-h">Démonstrations</p>
                  {DEMOS.map((d) => (
                    <button key={d.id} type="button" className={`s34-mi${P.demo === d.id ? " is-on" : ""}`} onClick={() => { setMenu(""); replaceProject(d.make(), `Démo « ${d.label} » : ${d.hint}.`); }}>
                      <b>{d.label}</b><small>{d.hint}</small>
                    </button>
                  ))}
                  <p className="s34-menu-h">Fichier</p>
                  <button type="button" className="s34-mi" onClick={() => { setMenu(""); replaceProject(emptyProject(), "Nouveau projet : deux pistes vides. « + Piste » pour en ajouter."); }}><b>Nouveau projet vide</b></button>
                  <button type="button" className="s34-mi" onClick={() => { setMenu(""); fileIn.current?.click(); }}><b>Ouvrir un projet (.json)…</b></button>
                  <button type="button" className="s34-mi" onClick={() => { setMenu(""); saveFile(); }}><b>Enregistrer le projet (.json)</b><small>Ctrl/Cmd + S · échantillons compris</small></button>
                  {restore ? <button type="button" className="s34-mi" onClick={() => { setMenu(""); void loadFile(restore.file, "Projet restauré depuis ce navigateur."); setRestore(null); }}><b>Restaurer la sauvegarde automatique</b><small>{restore.file.project.name} · {restore.when}</small></button> : null}
                  <button type="button" className="s34-mi" onClick={() => { setMenu(""); clearStore(); }}><b>Effacer la sauvegarde locale</b></button>
                </Pop>
                <Pop open={menu === "export"} onClose={() => setMenu("")} label="Exporter" className="s34-menu" anchorRef={expBtn}>
                  <p className="s34-menu-h">Exporter en WAV (16 bits)</p>
                  <button type="button" className="s34-mi" onClick={() => void exportWav("loop")} disabled={!P.loop.on}><b>La boucle</b><small>{P.loop.on ? `mesures ${P.loop.a + 1} à ${P.loop.b}` : "boucle désactivée"}</small></button>
                  <button type="button" className="s34-mi" onClick={() => void exportWav("song")}><b>Le morceau entier</b><small>{Math.max(1, songEnd(P))} mesures, avec la queue des effets</small></button>
                  <button type="button" className="s34-mi" onClick={() => void exportWav("track")}><b>La piste choisie seule</b><small>{selTrack?.name} · passe par ses effets et le master</small></button>
                  <p className="s34-menu-note">Rendu hors ligne dans le navigateur (plus rapide que le temps réel), master avant normalisation, sans métronome. Rien n'est envoyé.</p>
                </Pop>
                <input ref={fileIn} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void openFile(f); e.currentTarget.value = ""; }} />
              </div>
              {compact ? masterMini : null}
              <div className="s34-tp-g s34-tp-end">
                <IconBtn icon="kbd" label="Afficher ou masquer le clavier" on={kbdOpen} onClick={() => setKbdOpen((k) => !k)} />
                <button ref={helpBtn} type="button" className="s34-b is-ic" aria-label="Aide et raccourcis" title="Aide et raccourcis (?)" aria-expanded={help} onClick={() => setHelp((h) => !h)}><Icon name="help" /></button>
              </div>
            </div>
            {exporting ? <div className="s34-prog" role="status"><span>Export : {exporting.label}…</span><i style={{ transform: `scaleX(${exporting.k.toFixed(3)})` }} /></div> : null}
            {restore && !msg ? (
              <div className="s34-banner" role="status">
                <span>Un projet est enregistré dans ce navigateur : <b>{restore.file.project.name}</b> ({restore.when}).</span>
                <button type="button" className="s34-b is-acc" onClick={() => { void loadFile(restore.file, "Projet restauré depuis ce navigateur."); setRestore(null); }}>Reprendre</button>
                <button type="button" className="s34-b" onClick={() => setRestore(null)}>Ignorer</button>
              </div>
            ) : null}

            {/* ------------------------------------------------ onglets (écran étroit : le morceau est un onglet) */}
            {compact ? (
              <div className="s34-tabs" role="tablist" aria-label="Vues du studio">
                {lowerTabs.map((t) => <TabBtn key={t.id} t={t} on={tab === t.id} set={setTab} list={lowerTabs} />)}
              </div>
            ) : null}
            <div className="s34-main" style={{ "--arrh": `${arrHeight}px` } as CSSProperties}>
              {!compact || tab === "song" ? (
                <Arrangement proj={P} sel={sel} openId={open?.clip ?? null} playing={playing} compact={compact} cursor={cursor} height={compact ? arrCompact : arrHeight} />
              ) : null}
              {!compact ? (
                <div className="s34-split" role="separator" aria-orientation="horizontal" aria-label="Hauteur du morceau" tabIndex={0} aria-valuenow={Math.round(arrHeight)} aria-valuemin={160} aria-valuemax={900}
                  onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ } split.current = { y0: e.clientY, h0: arrHeight }; }}
                  onPointerMove={(e) => { const s = split.current; if (s) setArrH(clamp(s.h0 + e.clientY - s.y0, 160, 900)); }}
                  onPointerUp={() => { split.current = null; }} onPointerCancel={() => { split.current = null; }}
                  onDoubleClick={() => setArrH(null)}
                  onKeyDown={(e) => { if (e.key === "ArrowUp") { e.preventDefault(); setArrH(clamp(arrHeight - 24, 160, 900)); } if (e.key === "ArrowDown") { e.preventDefault(); setArrH(clamp(arrHeight + 24, 160, 900)); } }}>
                  <i />
                </div>
              ) : null}
              {compact && tab === "song" ? null : (
                <div className={`s34-lower is-${tab}`}>
                  {!compact ? (
                    <div className="s34-tabs" role="tablist" aria-label="Panneaux du studio">
                      {lowerTabs.map((t) => <TabBtn key={t.id} t={t} on={tab === t.id} set={setTab} list={lowerTabs} />)}
                      {masterMini}
                      <span className="s34-tabs-ctx" style={{ "--tc": selTrack ? trackColor(selTrack) : C.gold } as CSSProperties}><i />{selTrack?.name} · {selTrack ? INSTS[selTrack.inst.kind].label : ""}</span>
                    </div>
                  ) : null}
                  <div className="s34-panel" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
                    {tab === "edit" && openTrack ? <Editor proj={P} trackId={openTrack.id} clipId={open?.track === openTrack.id ? open.clip : null} compact={compact} playing={playing} /> : null}
                    {tab === "inst" && selTrack ? <InstPanel key={selTrack.id} proj={P} track={selTrack} compact={compact} /> : null}
                    {tab === "fx" ? <FxRack proj={P} target={P.tracks.some((t) => `t:${t.id}` === fxTarget) || !fxTarget.startsWith("t:") ? fxTarget : `t:${sel}`} compact={compact} /> : null}
                    {tab === "mix" ? <Mixer proj={P} sel={sel} normOn={normOn} setNorm={setNormOn} /> : null}
                    {tab === "master" ? <MasterView proj={P} meas={meas} normOn={normOn} setNorm={setNormOn} resetMeasure={resetMeasure} /> : null}
                  </div>
                </div>
              )}
            </div>
            {kbdOpen ? (
              <Keyboard st={kbd} set={setKbd} held={held} onOn={liveOn} onOff={liveOff} compact={compact} width={rootBox.w}
                target={`${(rec.current.on ? P.tracks.find((t) => t.id === rec.current.track) : selTrack)?.name ?? "—"}${selTrack?.inst.kind === "drums" ? " (pads à partir de do1)" : ""}`}
                midi={midi} onMidi={() => void toggleMidi()} />
            ) : null}
            <div className="s34-status" role="status" aria-live="polite">
              <span className="s34-status-t">{msg ? msg.t : demo ? `${demo.label} : ${demo.hint}.` : `${P.name} · ${P.tracks.length} pistes · ${fmtBars(P)} · ${Math.round(P.bpm)} bpm`}</span>
              {!engineReady ? <span className="s34-status-r">Moteur audio : démarre au premier son.</span> : null}
            </div>
            {help ? <Help onClose={() => { setHelp(false); helpBtn.current?.focus(); }} layout={kbd.layout} /> : null}
          </div>
        </StudioCtx.Provider>
      </TickCtx.Provider>
    </Frame>
  );
}

const fmtBars = (P: Project) => { const n = songEnd(P); return `${n} mesure${n > 1 ? "s" : ""}`; };

function TabBtn({ t, on, set, list }: { t: { id: Tab; label: string; icon: string }; on: boolean; set: (t: Tab) => void; list: { id: Tab }[] }) {
  return (
    <button type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} className="s34-tab" onClick={() => set(t.id)}
      onKeyDown={(e) => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return;
        e.preventDefault(); e.stopPropagation();
        const i = list.findIndex((x) => x.id === t.id), nx = list[(i + d + list.length) % list.length]!;
        set(nx.id);
        requestAnimationFrame(() => (e.currentTarget.parentElement?.querySelector<HTMLElement>('[aria-selected="true"]'))?.focus());
      }}>
      <Icon name={t.icon} size={16} /><span>{t.label}</span>
    </button>
  );
}

function Help({ onClose, layout }: { onClose: () => void; layout: "azerty" | "qwerty" }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => { ref.current?.querySelector<HTMLElement>("button")?.focus(); }, []);
  const k = layout === "azerty" ? { lo: "Q S D F G H J K", hi: "Z E T Y U", oct: "W / X", vel: "C / V" } : { lo: "A S D F G H J K", hi: "W E T Y U", oct: "Z / X", vel: "C / V" };
  const rows: [string, string][] = [
    ["Espace", "lecture / pause"], ["Entrée", "arrêt (deux fois : retour au début, silence des queues)"], ["Origine", "retour au début"],
    ["Ctrl/Cmd + Z", "annuler"], ["Ctrl/Cmd + Maj + Z, Ctrl + Y", "rétablir"], ["Ctrl/Cmd + S", "enregistrer le projet (fichier)"], ["?", "cette aide"],
    [`${k.lo}`, "touches blanches (do à do)"], [`${k.hi}`, "touches noires"], [k.oct, "octave − / +"], [k.vel, "vélocité − / +"],
    ["R, L, M", "enregistrer, boucle, métronome (quand le clavier d'ordinateur ne joue pas)"], ["1 à 5", "onglets du panneau"],
    ["Morceau : double-clic", "ouvrir un clip, ou en créer un sur une piste vide"], ["Morceau : glisser", "déplacer un clip (Alt : copier), bord droit : le répéter"], ["Morceau : règle", "clic : point de départ ; bande du haut : boucle"],
    ["Morceau : Suppr, Ctrl/Cmd + D, ← →", "effacer, dupliquer, déplacer les clips choisis"],
    ["Éditeur : clic, glisser", "poser une note et l'allonger ; déplacer (Alt : copier) ; bord droit : longueur"], ["Éditeur : Maj + glisser", "lasso"],
    ["Éditeur : double-clic, clic droit", "effacer une note"], ["Éditeur : Ctrl/Cmd + A, C, X, V, D", "tout choisir, copier, couper, coller (au repère vert), dupliquer"],
    ["Éditeur : ↑ ↓ (Maj : octave), ← → (Alt : longueur), Q", "transposer, déplacer, quantifier"], ["Potards et faders", "glisser vers le haut ou le bas (Maj : fin), double-clic : valeur d'origine, flèches"],
  ];
  return (
    <div className="s34-help-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className="s34-help" role="dialog" aria-modal="true" aria-label="Aide et raccourcis du studio"
        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
        <header><h4>Aide · raccourcis</h4><IconBtn icon="close" label="Fermer l'aide" onClick={onClose} /></header>
        <p className="s34-hint">Les raccourcis ne marchent que lorsque le studio a le focus (cliquez dedans) : ils ne volent jamais les touches de la page.</p>
        <dl className="s34-keys">
          {rows.map(([a, b]) => {
            const m = /^(Morceau|Éditeur) : (.*)$/.exec(a), ctx = m ? m[1] : "", keys = m ? m[2]! : a;
            return <div key={a}><dt>{ctx ? <span className="s34-keys-c">{ctx}</span> : null}{keys.split(", ").map((x, i) => <kbd key={i}>{x}</kbd>)}</dt><dd>{b}</dd></div>;
          })}
        </dl>
        <details className="s34-limits"><summary>Limites du studio</summary><p className="s34-hint">{LIMITS}</p></details>
        <p className="s34-hint">Flux : choisir une démo (menu Projet) ou « + Piste », double-cliquer un clip pour l'éditer, régler l'instrument et les effets de la piste choisie, mixer, puis regarder le master : la sonie intégrée (LUFS) et la crête ne disent pas la même chose.</p>
      </div>
    </div>
  );
}
export type { Track };

/** Ce que le studio ne fait pas : affiché dans l'aide (« ? ») plutôt que sous l'atelier, pour ne pas prendre de place. */
const LIMITS = <>Chaîne du signal : instrument → effets d'insertion de la piste, dans l'ordre affiché → volume → panoramique → largeur → muet / solo → master (départs vers deux bus de retour) ; au master : effets → largeur → « pousser » → limiteur → écrêteur doux → fader → mesures → normalisation → sortie commune du site (−12 dB) → volume de votre appareil. Quatre actions distinctes : un gain multiplie tout le signal ; un égaliseur applique un gain qui dépend de la fréquence ; une saturation est non linéaire et crée des harmoniques ; un compresseur ou un limiteur applique un gain qui dépend du niveau (la dynamique). Les dBFS sont des décibels relatifs à la pleine échelle numérique (0 dBFS = plus grande valeur codable) : un réglage numérique ne garantit aucun niveau de pression (dB SPL) à l'oreille, qui dépend du volume, du casque ou des enceintes et de la distance. La sonie suit la norme ITU-R BS.1770 (pondération K, portes −70 LUFS et −10 LU) calculée sur le signal numérique du studio, avant le volume de votre appareil : c'est une mesure relative, sans étalonnage acoustique, et la crête est une crête d'échantillon, pas une « true peak » suréchantillonnée. La normalisation imite une plateforme qui vise −14 LUFS sans dépasser −1 dBFS de crête ; chaque service a sa cible et ses règles. Les instruments sont des synthèses (aucun échantillon téléchargé) : batterie de type 808/909, piano à partiels, orgue à tirettes, corde de Karplus-Strong, FM à quatre opérateurs sans réinjection ; la voix est le modèle source-filtre de S41, recalculée hors temps réel à l'export (sans sa petite pièce). La réverbération est une réponse impulsionnelle statistique (celle de S24) ; le compresseur du navigateur compense lui-même son gain et son limiteur n'est pas « brickwall » : un écrêteur doux placé après lui arrête ses courts dépassements. L'échantillonneur transpose soit par changement de vitesse, comme un magnétophone, soit en gardant la durée (vocodeur de phase : sur les grands intervalles, le son prend une légère couleur « phasée »). Le micro n'est ouvert qu'au clic ; enregistrements et fichiers importés restent dans le navigateur (et dans le fichier de projet si vous l'enregistrez). Le projet est sauvegardé automatiquement dans le stockage local de ce navigateur, sur cet appareil seulement. Le métronome n'est ni mesuré ni exporté ; l'export WAV (16 bits) est un rendu hors ligne du master avant normalisation. La latence du jeu en direct dépend de l'appareil ; Web MIDI n'existe pas dans tous les navigateurs.</>;
