// S34 — éditeur de clip : piano roll (notes de longueur libre, déplacer, redimensionner, lasso,
// copier / coller / dupliquer, vélocité, quantifier, transposer, grille, zoom, écoute) et, pour la
// batterie, séquenceur pas à pas (un clic pose, un deuxième accentue, un troisième retire).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPE } from "react";
import { C, FONT } from "./colors";
import {
  GRIDS, TPB, STEP, barTicks, stepsPerBar, clipTicks, findClip, trackColor, noteFr, isBlack, clamp, uid, placeEnd,
  type Project, type Track, type Clip, type NoteEv,
} from "./s34-model";
import { INSTS, rowName } from "./s34-inst";
import { NPADS, kitOf } from "./s34-drums";
import { Icon, IconBtn, Seg, Sel, useBox, useTick, fitCanvas } from "./s34-ui-common";
import { useStudio } from "./s34-api";
import { hexA } from "./s34-ui-arrange";

type Drag =
  | { k: "move"; idx: number[]; x0: number; y0: number; dT: number; dM: number; copy: boolean; moved: boolean; t0: number; m0: number; lastM: number }
  | { k: "resize"; idx: number[]; x0: number; dD: number; src: NoteEv[] }
  | { k: "lasso"; x0: number; y0: number; x1: number; y1: number; add: boolean }
  | { k: "vel"; idx: number[]; y0: number; base: number[]; paint: boolean }
  | { k: "key"; m: number }
  | { k: "pan"; x0: number; y0: number; sl: number; st: number; moved: boolean; tick: number; m: number }
  | { k: "cursor" };

let clipboard: { notes: NoteEv[]; drums: boolean } | null = null;

export function Editor({ proj, trackId, clipId, compact, playing }: { proj: Project; trackId: string; clipId: string | null; compact: boolean; playing: boolean }) {
  const api = useStudio();
  const track = proj.tracks.find((t) => t.id === trackId);
  const clip = track ? findClip(track, clipId) : undefined;
  const drums = track?.inst.kind === "drums";
  const [view, setView] = useState<"roll" | "steps">(drums ? "steps" : "roll");
  useEffect(() => { setView(drums ? "steps" : "roll"); }, [drums, trackId]);
  if (!track) return <p className="s34-empty">Aucune piste.</p>;
  if (!clip) {
    const bar = barTicks(proj.sig);
    return (
      <div className="s34-empty">
        <p>Aucun clip ouvert sur la piste « {track.name} ».</p>
        <p className="s34-hint">Double-cliquez sur un clip du morceau, ou créez-en un ici, au curseur.</p>
        <button type="button" className="s34-b is-acc" onClick={() => {
          const c: Clip = { id: uid("c"), name: `${track.name} ${track.clips.length + 1}`, bars: 1, notes: [] };
          const at = Math.floor(api.cursor() / bar);
          api.update((p0) => ({ ...p0, tracks: p0.tracks.map((t) => (t.id === track.id ? { ...t, clips: [...t.clips, c], arr: [...t.arr.filter((q) => q.at + q.len <= at || q.at > at), { id: uid("p"), clip: c.id, at, len: 1 }] } : t)) }));
          api.openClip(track.id, c.id, false);
        }}><Icon name="plus" /> Nouveau clip d'une mesure</button>
      </div>
    );
  }
  return <ClipEditor key={clip.id} proj={proj} track={track} clip={clip} compact={compact} playing={playing} view={drums ? view : "roll"} setView={setView} />;
}

function ClipEditor({ proj, track, clip, compact, playing, view, setView }: {
  proj: Project; track: Track; clip: Clip; compact: boolean; playing: boolean; view: "roll" | "steps"; setView: (v: "roll" | "steps") => void;
}) {
  const api = useStudio();
  const drums = track.inst.kind === "drums";
  const [grid, setGrid] = useState("1/16");
  const [snap, setSnap] = useState(true);
  const [tool, setTool] = useState<"draw" | "select">("draw");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [audition, setAudition] = useState(true);
  const [vel, setVel] = useState(0.8);
  const gridT = GRIDS.find((g) => g.id === grid)!.t;
  const bar = barTicks(proj.sig);
  const setNotes = (fn: (n: NoteEv[]) => NoteEv[], key?: string) =>
    api.update((p0) => ({ ...p0, demo: null, tracks: p0.tracks.map((t) => (t.id === track.id ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, notes: fn(c.notes) } : c)) } : t)) }), key);
  const setClip = (patch: Partial<Clip>, key?: string) =>
    api.update((p0) => ({ ...p0, tracks: p0.tracks.map((t) => (t.id === track.id ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, ...patch } : c)) } : t)) }), key);
  const targets = () => (sel.size ? [...sel] : clip.notes.map((_, i) => i));
  const quantize = () => {
    const T = new Set(targets());
    setNotes((ns) => ns.map((n, i) => (T.has(i) ? { ...n, s: Math.max(0, Math.round(n.s / gridT) * gridT), d: Math.max(gridT / 2, Math.round(n.d / gridT) * gridT || gridT) } : n)));
    api.toast(`Quantifié à la grille ${GRIDS.find((g) => g.id === grid)!.label} (${T.size} note${T.size > 1 ? "s" : ""}).`);
  };
  const transpose = (k: number) => {
    const T = new Set(targets());
    setNotes((ns) => ns.map((n, i) => (T.has(i) ? { ...n, m: clamp(n.m + k, drums ? 0 : 0, drums ? NPADS - 1 : 127) } : n)), `tr${clip.id}`);
  };
  const delSel = () => { if (!sel.size) return; setNotes((ns) => ns.filter((_, i) => !sel.has(i))); setSel(new Set()); };
  const dupSel = () => {
    if (!sel.size) return;
    const S = [...sel].map((i) => clip.notes[i]!).filter(Boolean);
    const a = Math.min(...S.map((n) => n.s)), b = Math.max(...S.map((n) => n.s + n.d));
    const shift = Math.ceil((b - a) / gridT) * gridT;
    const n0 = clip.notes.length;
    setNotes((ns) => [...ns, ...S.map((n) => ({ ...n, s: n.s + shift }))]);
    setSel(new Set(S.map((_, k) => n0 + k)));
  };
  const placed = track.arr.some((p) => p.clip === clip.id);
  const clipOpts = track.clips.map((c) => ({ v: c.id, l: `${c.name}${track.arr.some((p) => p.clip === c.id) ? "" : " (non placé)"}` }));
  return (
    <div className="s34-ed" style={{ "--tc": trackColor(track) } as CSSProperties}>
      <div className="s34-ed-tools" role="toolbar" aria-label="Outils de l'éditeur">
        <span className="s34-ed-t"><i />{track.name}</span>
        <Sel label="Clip" hideLabel value={clip.id} options={clipOpts} onChange={(id) => api.openClip(track.id, id, false)} title="Clips de la piste" />
        <label className="s34-ed-name"><span className="s34-sr">Nom du clip</span>
          <input value={clip.name} maxLength={40} onChange={(e) => setClip({ name: e.currentTarget.value }, `name${clip.id}`)} onKeyDown={(e) => e.stopPropagation()} />
        </label>
        <div className="s34-ed-bars" role="group" aria-label="Longueur du clip">
          <span className="s34-gk">Mesures</span>
          <IconBtn icon="minus" label="Clip plus court d'une mesure" onClick={() => setClip({ bars: Math.max(1, clip.bars - 1) })} disabled={clip.bars <= 1} />
          <span className="s34-num">{clip.bars}</span>
          <IconBtn icon="plus" label="Clip plus long d'une mesure (la fin reprend le début)" onClick={() => {
            setClip({ bars: Math.min(8, clip.bars + 1) });
          }} disabled={clip.bars >= 8} />
        </div>
        {!placed ? <button type="button" className="s34-b is-acc" onClick={() => {
          const at = Math.floor(api.cursor() / bar);
          api.update((p0) => ({ ...p0, tracks: p0.tracks.map((t) => (t.id === track.id ? { ...t, arr: [...t.arr.filter((q) => placeEnd(q) <= at || q.at >= at + clip.bars), { id: uid("p"), clip: clip.id, at, len: clip.bars }] } : t)) }));
        }}>Placer au curseur</button> : null}
        <span className="s34-tsep" />
        {drums ? <Seg label="Vue" hideLabel value={view} onChange={setView} options={[{ v: "steps", l: "Pas à pas" }, { v: "roll", l: "Piano roll" }]} /> : null}
        {view === "roll" ? <>
          <Seg label="Outil" hideLabel value={tool} onChange={setTool} options={[
            { v: "draw", l: <><Icon name="pencil" size={16} /><span className="s34-lbl">Crayon</span></>, t: "Crayon : un clic pose une note, glisser l'allonge" },
            { v: "select", l: <><Icon name="select" size={16} /><span className="s34-lbl">Sélection</span></>, t: "Sélection : glisser trace un lasso" },
          ]} />
          <Sel label="Grille" value={grid} options={GRIDS.map((g) => ({ v: g.id, l: g.label }))} onChange={setGrid} />
          <IconBtn label="Aimanter à la grille" on={snap} onClick={() => setSnap((s) => !s)}>Aimant</IconBtn>
          <IconBtn icon="quant" label="Quantifier (la sélection, sinon tout le clip)" kbd="Q" onClick={quantize} />
          <div className="s34-row" role="group" aria-label="Transposer">
            <IconBtn label="Transposer d'une octave vers le bas" onClick={() => transpose(drums ? -1 : -12)}>{drums ? "▼" : "−12"}</IconBtn>
            {!drums ? <IconBtn label="Transposer d'un demi-ton vers le bas" onClick={() => transpose(-1)}>−1</IconBtn> : null}
            {!drums ? <IconBtn label="Transposer d'un demi-ton vers le haut" onClick={() => transpose(1)}>+1</IconBtn> : null}
            <IconBtn label="Transposer d'une octave vers le haut" onClick={() => transpose(drums ? 1 : 12)}>{drums ? "▲" : "+12"}</IconBtn>
          </div>
          <IconBtn icon="dup" label="Dupliquer la sélection à la suite" kbd="Ctrl/Cmd + D" onClick={dupSel} disabled={!sel.size} />
          <IconBtn icon="trash" label="Effacer la sélection" kbd="Suppr" onClick={delSel} disabled={!sel.size} />
        </> : null}
        <label className="s34-vel" title="Vélocité des notes posées">
          <span className="s34-gk">Vél.</span>
          <input type="range" min={0.05} max={1} step={0.01} value={vel} onChange={(e) => setVel(Number(e.currentTarget.value))} aria-valuetext={`${Math.round(vel * 100)} %`} />
          <b>{Math.round(vel * 100)}</b>
        </label>
        <IconBtn icon="headphones" label="Écouter les notes posées" on={audition} onClick={() => setAudition((a) => !a)} />
      </div>
      {view === "steps" && drums
        ? <StepSeq proj={proj} track={track} clip={clip} setNotes={setNotes} vel={vel} audition={audition} compact={compact} />
        : <Roll proj={proj} track={track} clip={clip} setNotes={setNotes} sel={sel} setSel={setSel} tool={tool} gridT={snap ? gridT : 1} gridDraw={gridT}
          vel={vel} audition={audition} compact={compact} playing={playing} quantize={quantize} dupSel={dupSel} delSel={delSel} transpose={transpose} />}
    </div>
  );
}

// ------------------------------------------------------------------ piano roll
function Roll({ proj, track, clip, setNotes, sel, setSel, tool, gridT, gridDraw, vel, audition, compact, playing, quantize, dupSel, delSel, transpose }: {
  proj: Project; track: Track; clip: Clip; setNotes: (fn: (n: NoteEv[]) => NoteEv[], key?: string) => void;
  sel: Set<number>; setSel: (s: Set<number>) => void; tool: "draw" | "select"; gridT: number; gridDraw: number; vel: number; audition: boolean; compact: boolean; playing: boolean;
  quantize: () => void; dupSel: () => void; delSel: () => void; transpose: (k: number) => void;
}) {
  const api = useStudio();
  const drums = track.inst.kind === "drums";
  const scRef = useRef<HTMLDivElement | null>(null), cvRef = useRef<HTMLCanvasElement | null>(null), phRef = useRef<HTMLDivElement | null>(null);
  const box = useBox(scRef);
  const KW = drums ? (compact ? 112 : 150) : compact ? 46 : 60, RH = 24, VH = compact ? 50 : 64;
  const lo = drums ? 0 : 21, hi = drums ? NPADS - 1 : 108;
  const rowH = drums ? (compact ? 34 : 30) : compact ? 16 : 15;
  const rows = hi - lo + 1;
  const ct = clipTicks(clip, proj.sig), bar = barTicks(proj.sig);
  const fitPpt = box.w > KW + 40 ? (box.w - KW - 12) / ct : 0.5;
  const [zoom, setZoom] = useState(1);
  const ppt = Math.max(0.05, fitPpt * zoom);
  const W = KW + ct * ppt + 8, H = RH + rows * rowH + VH;
  const scroll = useRef({ l: 0, t: 0 });
  const drag = useRef<Drag | null>(null);
  const draft = useRef<NoteEv[] | null>(null);
  const lastLen = useRef(gridDraw);
  const editCur = useRef(0);
  const col = trackColor(track);
  const kit = drums ? kitOf((track.inst.p.kit as number | undefined) ?? 0) : null;
  const notes = () => draft.current ?? clip.notes;

  // premier affichage : centrer verticalement sur les notes (ou do4)
  useEffect(() => {
    const sc = scRef.current; if (!sc || drums) return;
    const ns = clip.notes, mid = ns.length ? ns.reduce((a, n) => a + n.m, 0) / ns.length : 60;
    sc.scrollTop = Math.max(0, (hi - mid) * rowH - (sc.clientHeight - RH - VH) / 2);
  }, [clip.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const X = (t: number) => KW + t * ppt - scroll.current.l;
  const Y = (m: number) => RH + (hi - m) * rowH - scroll.current.t;
  const toT = (x: number) => (x - KW + scroll.current.l) / ppt;
  const toM = (y: number) => hi - Math.floor((y - RH + scroll.current.t) / rowH);
  const snapT = (t: number, mode: "floor" | "round" = "floor") => (gridT <= 1 ? Math.round(t) : mode === "floor" ? Math.floor(t / gridT + 1e-6) * gridT : Math.round(t / gridT) * gridT);
  const label = (m: number) => (drums ? kit!.pads[m]?.name ?? `Pad ${m + 1}` : noteFr(m));

  // ---------------------------------------------------------------- dessin
  const draw = () => {
    const w = box.w, h = box.h;
    const g = fitCanvas(cvRef.current, w, h); if (!g) return;
    g.clearRect(0, 0, w, h);
    const gy0 = RH, gy1 = h - VH;
    const sl = scroll.current.l;
    g.save(); g.beginPath(); g.rect(KW, gy0, w - KW, gy1 - gy0); g.clip();
    // rangées
    for (let m = hi; m >= lo; m--) {
      const y = Y(m); if (y > gy1 || y + rowH < gy0) continue;
      g.fillStyle = drums ? (m % 2 ? "rgba(14,26,46,.55)" : "rgba(8,14,28,.55)") : isBlack(m) ? "rgba(3,6,14,.72)" : "rgba(14,26,46,.5)";
      g.fillRect(KW, y, w - KW, rowH);
      if (!drums && m % 12 === 0) { g.fillStyle = "rgba(214,172,85,.16)"; g.fillRect(KW, y + rowH - 1, w - KW, 1); }
      else { g.fillStyle = "rgba(244,236,216,.04)"; g.fillRect(KW, y + rowH - 1, w - KW, 1); }
    }
    // hors clip
    const endX = X(ct);
    if (endX < w) { g.fillStyle = "rgba(2,4,10,.6)"; g.fillRect(endX, gy0, w - endX, gy1 - gy0); }
    // lignes verticales
    const t0 = Math.max(0, Math.floor(toT(KW) / gridDraw) * gridDraw), t1 = Math.min(ct, toT(w));
    const beat = (TPB * 4) / proj.sig.d;
    for (let t = t0; t <= t1 + 0.1; t += gridDraw) {
      const x = Math.round(X(t)) + 0.5;
      const isBar = Math.abs(t % bar) < 0.01 || Math.abs((t % bar) - bar) < 0.01, isBeat = Math.abs(t % beat) < 0.01;
      g.fillStyle = isBar ? "rgba(214,172,85,.38)" : isBeat ? "rgba(244,236,216,.12)" : "rgba(244,236,216,.045)";
      if (gridDraw * ppt >= 4 || isBeat || isBar) g.fillRect(x - 0.5, gy0, 1, gy1 - gy0);
    }
    // notes
    const ns = notes(), fsz = Math.min(11, rowH - 3);
    g.font = `${Math.max(10, fsz)}px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "left";
    ns.forEach((n, i) => {
      if (n.m < lo || n.m > hi) return;
      const x = X(n.s), y = Y(n.m), nw = Math.max(3, n.d * ppt);
      if (x > w || x + nw < KW || y > gy1 || y + rowH < gy0) return;
      const isSel = sel.has(i), beyond = n.s >= ct;
      g.globalAlpha = beyond ? 0.3 : 1;
      g.fillStyle = hexA(col, 0.35 + 0.6 * n.v);
      g.fillRect(x + 0.5, y + 1, nw - 1, rowH - 2);
      g.fillStyle = hexA("#ffffff", 0.18); g.fillRect(x + 0.5, y + 1, nw - 1, 2);
      g.strokeStyle = isSel ? C.goldB : hexA(col, 1); g.lineWidth = isSel ? 1.8 : 1;
      g.strokeRect(x + 1, y + 1.5, nw - 2, rowH - 3);
      if (nw > 34 && rowH >= 14 && !drums) { g.fillStyle = "#050811"; g.fillText(noteFr(n.m), x + 4, y + rowH / 2 + 0.5, nw - 8); }
      g.globalAlpha = 1;
    });
    // lasso
    const d = drag.current;
    if (d?.k === "lasso") {
      g.fillStyle = "rgba(243,217,138,.1)"; g.strokeStyle = C.goldB; g.lineWidth = 1; g.setLineDash([4, 3]);
      const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1);
      g.fillRect(x, y, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0)); g.strokeRect(x + 0.5, y + 0.5, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      g.setLineDash([]);
    }
    g.restore();
    // clavier (colonne de gauche)
    g.save(); g.beginPath(); g.rect(0, gy0, KW, gy1 - gy0); g.clip();
    for (let m = hi; m >= lo; m--) {
      const y = Y(m); if (y > gy1 || y + rowH < gy0) continue;
      if (drums) {
        g.fillStyle = m % 2 ? "#0e1a2e" : "#0b1424"; g.fillRect(0, y, KW, rowH);
        g.fillStyle = col; g.fillRect(0, y + 2, 3, rowH - 4);
        g.fillStyle = C.parch; g.font = `12px ${FONT.serif}`; g.textBaseline = "middle"; g.textAlign = "left";
        g.fillText(label(m), 9, y + rowH / 2, KW - 14);
      } else {
        const blk = isBlack(m);
        g.fillStyle = blk ? "#10131c" : "#d9d0b8"; g.fillRect(0, y, KW - (blk ? 18 : 0), rowH);
        if (blk) { g.fillStyle = "#d9d0b8"; g.fillRect(KW - 18, y, 18, rowH); }
        g.fillStyle = "rgba(5,8,17,.35)"; g.fillRect(0, y + rowH - 1, KW, 1);
        if (m % 12 === 0 && rowH >= 11) { g.fillStyle = "#1a1206"; g.font = `10px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right"; g.fillText(noteFr(m), KW - 4, y + rowH / 2); }
      }
    }
    g.restore();
    g.fillStyle = "rgba(214,172,85,.3)"; g.fillRect(KW - 1, gy0, 1, gy1 - gy0);
    // règle
    g.fillStyle = "#070d1a"; g.fillRect(0, 0, w, RH);
    g.fillStyle = "rgba(214,172,85,.28)"; g.fillRect(0, RH - 1, w, 1);
    g.save(); g.beginPath(); g.rect(KW, 0, w - KW, RH); g.clip();
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "left";
    for (let t = Math.floor(toT(KW) / beat) * beat; t <= Math.min(ct, toT(w)); t += beat) {
      if (t < 0) continue;
      const x = Math.round(X(t)) + 0.5, isBar = Math.abs(t % bar) < 0.01;
      g.fillStyle = isBar ? C.gold : "rgba(244,236,216,.25)"; g.fillRect(x - 0.5, isBar ? 6 : 14, 1, RH - (isBar ? 6 : 14));
      const lab = isBar ? `${Math.round(t / bar) + 1}` : `${Math.round(t / bar - 0.5) + 1}.${Math.round((t % bar) / beat) + 1}`;
      if (isBar || beat * ppt > 44) { g.fillStyle = isBar ? C.goldB : C.soft; g.fillText(lab, x + 4, RH / 2 + 1); }
    }
    const cx = X(editCur.current);
    g.fillStyle = C.phos; g.beginPath(); g.moveTo(cx - 4, 0); g.lineTo(cx + 4, 0); g.lineTo(cx, 6); g.closePath(); g.fill();
    g.restore();
    g.fillStyle = "#070d1a"; g.fillRect(0, 0, KW, RH);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "middle"; g.textAlign = "left";
    g.fillText(drums ? "PADS" : "NOTES", 8, RH / 2 + 1);
    // vélocités
    const vy = h - VH;
    g.fillStyle = "#060b17"; g.fillRect(0, vy, w, VH);
    g.fillStyle = "rgba(214,172,85,.3)"; g.fillRect(0, vy, w, 1);
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.fillText("VÉLOCITÉ", 8, vy + 6);
    g.save(); g.beginPath(); g.rect(KW, vy, w - KW, VH); g.clip();
    for (const f of [0.25, 0.5, 0.75]) { g.fillStyle = "rgba(244,236,216,.05)"; g.fillRect(KW, vy + 4 + (1 - f) * (VH - 8), w - KW, 1); }
    ns.forEach((n, i) => {
      const x = X(n.s); if (x < KW - 4 || x > w) return;
      const top = vy + 4 + (1 - n.v) * (VH - 8);
      g.fillStyle = sel.has(i) ? C.goldB : hexA(col, 0.85);
      g.fillRect(Math.round(x), top, 2, vy + VH - 4 - top);
      g.beginPath(); g.arc(Math.round(x) + 1, top, 3, 0, Math.PI * 2); g.fill();
    });
    g.restore();
    void sl;
  };
  const drawRef = useRef(draw); drawRef.current = draw;
  useEffect(() => { drawRef.current(); });
  const onScroll = () => { const sc = scRef.current; if (!sc) return; scroll.current = { l: sc.scrollLeft, t: sc.scrollTop }; drawRef.current(); };

  // tête de lecture dans le clip (si une occurrence de ce clip joue)
  useTick((i) => {
    const el = phRef.current; if (!el) return;
    let local = -1;
    if (i.pos !== null && i.pos >= 0) {
      const pb = i.pos / bar;
      const pl = track.arr.find((p) => p.clip === clip.id && pb >= p.at && pb < p.at + p.len);
      if (pl) local = (i.pos - pl.at * bar) % ct;
    }
    if (local < 0) { if (el.style.display !== "none") el.style.display = "none"; return; }
    el.style.display = "block";
    el.style.transform = `translateX(${(KW + local * ppt).toFixed(1)}px)`;
  });

  // ---------------------------------------------------------------- édition
  const commit = (next: NoteEv[], key?: string) => { draft.current = null; setNotes(() => next, key); };
  const hitNote = (x: number, y: number) => {
    const t = toT(x), m = toM(y), ns = notes();
    for (let i = ns.length - 1; i >= 0; i--) {
      const n = ns[i]!;
      if (n.m === m && t >= n.s && t < n.s + Math.max(n.d, 3 / ppt)) return { i, edge: X(n.s + n.d) - x < Math.min(8, n.d * ppt * 0.35) };
    }
    return null;
  };
  const hear = (m: number, v = vel) => { if (audition) api.preview(track.id, m, v, drums ? 0.3 : 0.35); };
  const onDown = (e: RPE<HTMLCanvasElement>) => {
    if (e.button === 2) return;
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ } e.currentTarget.focus({ preventScroll: true });
    const touch = e.pointerType === "touch";
    const h = box.h;
    if (y < RH) { drag.current = { k: "cursor" }; editCur.current = clamp(snapT(toT(x), "round"), 0, ct); drawRef.current(); return; }
    if (y >= h - VH) {
      // vélocité : glisser sur une tige (ou plusieurs sélectionnées)
      const ns = notes();
      let best = -1, bd = 9;
      ns.forEach((n, i) => { const d = Math.abs(X(n.s) - x); if (d < bd) { bd = d; best = i; } });
      const idx = best >= 0 ? (sel.has(best) ? [...sel] : [best]) : [];
      drag.current = { k: "vel", idx, y0: y, base: idx.map((i) => ns[i]!.v), paint: best < 0 };
      if (best >= 0 && !sel.has(best)) setSel(new Set([best]));
      velAt(x, y);
      return;
    }
    if (x < KW) { const m = toM(y); if (m >= lo && m <= hi) { drag.current = { k: "key", m }; api.preview(track.id, m, 0.8, 0.5); } return; }
    const hN = hitNote(x, y), t = toT(x), m = clamp(toM(y), lo, hi);
    if (hN) {
      const inSel = sel.has(hN.i);
      let ns2 = sel;
      if (e.shiftKey || e.metaKey || e.ctrlKey) { ns2 = new Set(sel); if (inSel) ns2.delete(hN.i); else ns2.add(hN.i); }
      else if (!inSel) ns2 = new Set([hN.i]);
      setSel(ns2);
      const n = notes()[hN.i]!;
      if (hN.edge) drag.current = { k: "resize", idx: [...ns2], x0: e.clientX, dD: 0, src: notes() };
      else { drag.current = { k: "move", idx: [...ns2], x0: e.clientX, y0: e.clientY, dT: 0, dM: 0, copy: e.altKey, moved: false, t0: n.s, m0: n.m, lastM: n.m }; hear(n.m, n.v); }
      return;
    }
    if (touch && tool === "draw") { drag.current = { k: "pan", x0: e.clientX, y0: e.clientY, sl: scroll.current.l, st: scroll.current.t, moved: false, tick: t, m }; return; }
    if (tool === "select" || e.shiftKey) { drag.current = { k: "lasso", x0: x, y0: y, x1: x, y1: y, add: e.shiftKey }; if (!e.shiftKey) setSel(new Set()); return; }
    // crayon : nouvelle note, glisser l'allonge
    if (t >= ct || t < 0) return;
    const nn: NoteEv = { s: Math.max(0, snapT(t)), d: drums ? STEP : Math.max(gridT > 1 ? gridT : 12, lastLen.current), m, v: vel };
    const base = notes();
    draft.current = [...base, nn];
    setSel(new Set([base.length]));
    drag.current = { k: "resize", idx: [base.length], x0: e.clientX, dD: 0, src: draft.current };
    hear(m);
    drawRef.current();
  };
  const velAt = (x: number, y: number) => {
    const d = drag.current; if (!d || d.k !== "vel") return;
    const h = box.h, vy = h - VH;
    const v = clamp(1 - (y - vy - 4) / (VH - 8), 0.02, 1);
    const ns = (draft.current ?? clip.notes).slice();
    if (d.paint || !d.idx.length) {
      // peinture : toutes les tiges sous le pointeur
      ns.forEach((n, i) => { if (Math.abs(X(n.s) - x) < 5) ns[i] = { ...n, v }; });
    } else if (d.idx.length === 1) { const i = d.idx[0]!; ns[i] = { ...ns[i]!, v }; }
    else {
      const dv = -(y - d.y0) / (VH - 8);
      d.idx.forEach((i, k) => { ns[i] = { ...ns[i]!, v: clamp(d.base[k]! + dv, 0.02, 1) }; });
    }
    draft.current = ns; drawRef.current();
  };
  const onMove = (e: RPE<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const d = drag.current;
    if (!d) {
      const hN = y > RH && y < box.h - VH && x > KW ? hitNote(x, y) : null;
      e.currentTarget.style.cursor = hN ? (hN.edge ? "ew-resize" : "grab") : x < KW ? "pointer" : y >= box.h - VH ? "ns-resize" : tool === "draw" ? "crosshair" : "default";
      return;
    }
    if (d.k === "cursor") { editCur.current = clamp(snapT(toT(x), "round"), 0, ct); drawRef.current(); return; }
    if (d.k === "vel") { velAt(x, y); return; }
    if (d.k === "key") { const m = clamp(toM(y), lo, hi); if (m !== d.m) { d.m = m; api.preview(track.id, m, 0.8, 0.4); } return; }
    if (d.k === "pan") {
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(dx, dy) < 7) return;
      d.moved = true;
      if (scRef.current) { scRef.current.scrollLeft = d.sl - dx; scRef.current.scrollTop = d.st - dy; }
      return;
    }
    if (d.k === "lasso") { d.x1 = x; d.y1 = y; drawRef.current(); return; }
    const base = clip.notes;
    if (d.k === "move") {
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
      d.moved = true;
      const rawT = (e.clientX - d.x0) / ppt;
      // on aimante la note saisie (pas le déplacement) : les notes hors grille s'y alignent
      const dT = gridT > 1 ? snapT(d.t0 + rawT, "round") - d.t0 : Math.round(rawT);
      const dM = -Math.round((e.clientY - d.y0) / rowH);
      d.dT = dT; d.dM = dM; d.copy = d.copy || e.altKey;
      const next = base.slice();
      const moved = d.idx.map((i) => { const n = base[i]!; return { ...n, s: Math.max(0, n.s + dT), m: clamp(n.m + dM, lo, hi) }; });
      if (d.copy) next.push(...moved); else d.idx.forEach((i, k) => { next[i] = moved[k]!; });
      draft.current = next;
      const nm = clamp(d.m0 + dM, lo, hi);
      if (nm !== d.lastM) { d.lastM = nm; hear(nm); }
      drawRef.current();
    } else if (d.k === "resize") {
      const dD = (e.clientX - d.x0) / ppt;
      const next = d.src.slice(), minLen = gridT > 1 ? gridT : 3;
      d.idx.forEach((i) => {
        const n = d.src[i]!; if (!n) return;
        const end = gridT > 1 ? snapT(n.s + n.d + dD, "round") : Math.round(n.s + n.d + dD);
        next[i] = { ...n, d: Math.max(minLen, end - n.s) };
      });
      d.dD = dD;
      draft.current = next; drawRef.current();
    }
  };
  const onUp = (e: RPE<HTMLCanvasElement>) => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    if (e.type === "pointercancel") { draft.current = null; drawRef.current(); return; }
    if (d.k === "vel") { if (draft.current) commit(draft.current, `vel${clip.id}`); return; }
    if (d.k === "lasso") {
      const t0 = toT(Math.min(d.x0, d.x1)), t1 = toT(Math.max(d.x0, d.x1)), m0 = toM(Math.max(d.y0, d.y1)), m1 = toM(Math.min(d.y0, d.y1));
      const S = new Set(d.add ? sel : []);
      notes().forEach((n, i) => { if (n.m >= m0 && n.m <= m1 && n.s + n.d > t0 && n.s < t1) S.add(i); });
      setSel(S); drawRef.current(); return;
    }
    if (d.k === "pan") {
      if (!d.moved && d.tick >= 0 && d.tick < ct) {
        // appui court au doigt : pose une note
        const nn: NoteEv = { s: Math.max(0, snapT(d.tick)), d: drums ? STEP : Math.max(gridT > 1 ? gridT : 12, lastLen.current), m: d.m, v: vel };
        commit([...clip.notes, nn]); setSel(new Set([clip.notes.length])); hear(d.m);
      }
      return;
    }
    if (d.k === "move") {
      if (!d.moved) {
        // double appui sur une note déjà choisie : l'effacer (au doigt)
        return;
      }
      if (draft.current) {
        const n0 = clip.notes.length;
        commit(draft.current);
        if (d.copy) setSel(new Set(d.idx.map((_, k) => n0 + k)));
      }
      return;
    }
    if (d.k === "resize" && draft.current) {
      const n = draft.current[d.idx[0]!]; if (n) lastLen.current = n.d;
      commit(draft.current);
    }
  };
  const onDbl = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), hN = hitNote(e.clientX - r.left, e.clientY - r.top);
    if (hN) { setNotes((ns) => ns.filter((_, i) => i !== hN.i)); setSel(new Set()); }
  };
  const onCtx = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect(), hN = hitNote(e.clientX - r.left, e.clientY - r.top);
    if (hN) { setNotes((ns) => ns.filter((_, i) => i !== hN.i)); setSel(new Set()); }
  };
  const onKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const mod = e.metaKey || e.ctrlKey, k = e.key;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    const S = [...sel];
    if ((k === "Delete" || k === "Backspace") && S.length) { stop(); delSel(); }
    else if (mod && (k === "a" || k === "A")) { stop(); setSel(new Set(clip.notes.map((_, i) => i))); }
    else if (mod && (k === "c" || k === "C" || k === "x" || k === "X") && S.length) {
      stop();
      const ns = S.map((i) => clip.notes[i]!); const a = Math.min(...ns.map((n) => n.s));
      clipboard = { notes: ns.map((n) => ({ ...n, s: n.s - a })), drums };
      if (k === "x" || k === "X") delSel();
      api.toast(`${ns.length} note${ns.length > 1 ? "s" : ""} copiée${ns.length > 1 ? "s" : ""}.`);
    } else if (mod && (k === "v" || k === "V")) {
      stop();
      if (!clipboard) return;
      const at = editCur.current, n0 = clip.notes.length;
      const add = clipboard.notes.map((n) => ({ ...n, s: n.s + at, m: drums ? clamp(n.m, 0, NPADS - 1) : n.m }));
      setNotes((ns) => [...ns, ...add]); setSel(new Set(add.map((_, j) => n0 + j)));
      const end = Math.max(...add.map((n) => n.s + n.d)); editCur.current = Math.min(ct, Math.ceil(end / gridDraw) * gridDraw);
    } else if (mod && (k === "d" || k === "D")) { stop(); dupSel(); }
    else if ((k === "q" || k === "Q") && !mod) { stop(); quantize(); }
    else if ((k === "ArrowUp" || k === "ArrowDown") && S.length) { stop(); transpose((k === "ArrowUp" ? 1 : -1) * (e.shiftKey && !drums ? 12 : 1)); }
    else if ((k === "ArrowLeft" || k === "ArrowRight") && S.length) {
      stop();
      const dir = k === "ArrowLeft" ? -1 : 1, T = new Set(S), g = gridT > 1 ? gridT : gridDraw;
      if (e.altKey) setNotes((ns) => ns.map((n, i) => (T.has(i) ? { ...n, d: Math.max(g, n.d + dir * g) } : n)), `len${clip.id}`);
      else setNotes((ns) => ns.map((n, i) => (T.has(i) ? { ...n, s: Math.max(0, n.s + dir * g) } : n)), `mv${clip.id}`);
    } else if (k === "Escape" && S.length) { e.stopPropagation(); setSel(new Set()); }
  };
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (e.ctrlKey || e.metaKey) {
      const sc = scRef.current; if (!sc) return;
      const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, at = toT(x);
      const z = clamp(zoom * Math.pow(1.0018, -e.deltaY), 1, 16);
      setZoom(z);
      requestAnimationFrame(() => { if (scRef.current) scRef.current.scrollLeft = Math.max(0, KW + at * fitPpt * z - x); });
    }
  };
  useEffect(() => {
    const cv = cvRef.current; if (!cv) return;
    const f = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); };
    cv.addEventListener("wheel", f, { passive: false });
    return () => cv.removeEventListener("wheel", f);
  }, []);
  const nSel = sel.size;
  const info = useMemo(() => {
    if (nSel !== 1) return nSel ? `${nSel} notes choisies` : `${clip.notes.length} note${clip.notes.length > 1 ? "s" : ""}`;
    const n = clip.notes[[...sel][0]!]; if (!n) return "";
    const spb = 60 / proj.bpm / TPB;
    return `${label(n.m)} · début ${Math.floor(n.s / bar) + 1}.${Math.floor((n.s % bar) / ((TPB * 4) / proj.sig.d)) + 1} · durée ${Math.round(n.d * spb * 1000)} ms · vélocité ${Math.round(n.v * 100)} %`;
  }, [nSel, sel, clip.notes, proj.bpm, proj.sig]); // eslint-disable-line react-hooks/exhaustive-deps
  void playing;
  return (
    <div className="s34-roll">
      <div ref={scRef} className="s34-roll-sc" onScroll={onScroll}>
        <div className="s34-roll-in" style={{ width: Math.max(W, box.w), height: Math.max(H, box.h) }}>
          <canvas ref={cvRef} className="s34-roll-cv" tabIndex={0}
            aria-label={`Piano roll du clip ${clip.name} : ${clip.notes.length} notes. Crayon : clic pour poser, glisser pour allonger ; double-clic ou clic droit : effacer. Clavier : Suppr, Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+D, Q quantifier, flèches pour déplacer ou transposer.`}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDbl} onContextMenu={onCtx} onKeyDown={onKey} onWheel={onWheel} />
          <div ref={phRef} className="s34-ph is-roll" aria-hidden="true" style={{ top: 0, height: Math.max(H, box.h) }} />
        </div>
      </div>
      <div className="s34-roll-foot">
        <span className="s34-roll-info" aria-live="polite">{info}</span>
        <span className="s34-roll-z">
          <IconBtn icon="zout" label="Dézoomer" onClick={() => setZoom((z) => Math.max(1, z / 1.4))} disabled={zoom <= 1} />
          <IconBtn icon="zin" label="Zoomer" onClick={() => setZoom((z) => Math.min(16, z * 1.4))} />
        </span>
        <span className="s34-hint">{compact ? "Appui : poser · glisser une note : déplacer · glisser le fond : défiler" : "Clic : poser · glisser : allonger ou déplacer (Alt : copier) · Maj + glisser : lasso · double-clic : effacer · Ctrl/Cmd + molette : zoom"}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ séquenceur pas à pas (batterie)
function StepSeq({ proj, track, clip, setNotes, vel, audition, compact }: {
  proj: Project; track: Track; clip: Clip; setNotes: (fn: (n: NoteEv[]) => NoteEv[], key?: string) => void; vel: number; audition: boolean; compact: boolean;
}) {
  const api = useStudio();
  const kit = kitOf((track.inst.p.kit as number | undefined) ?? 0);
  const spb = stepsPerBar(proj.sig), bar = barTicks(proj.sig);
  const [page, setPage] = useState(0);
  const [row, setRow] = useState(0);
  const pg = Math.min(page, clip.bars - 1);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const shown = useRef(-2);
  const cellNote = (ns: NoteEv[], m: number, s: number) => ns.findIndex((n) => n.m === m && n.s >= pg * bar + s * STEP && n.s < pg * bar + (s + 1) * STEP);
  const hear = (m: number, v: number) => { if (audition) api.preview(track.id, m, v, 0.3); };
  const gesture = useRef<{ id: number; mode: "add" | "erase" | ""; key: string; last: string; startIdx: number; m: number; s: number; touch: boolean; moved: boolean } | null>(null);
  const gid = useRef(0);
  const cycle = (m: number, s: number, key: string) => {
    const i = cellNote(clip.notes, m, s);
    if (i < 0) { setNotes((ns) => [...ns, { s: pg * bar + s * STEP, d: STEP, m, v: Math.min(vel, 0.8) }], key); hear(m, Math.min(vel, 0.8)); }
    else if (clip.notes[i]!.v < 0.95) { setNotes((ns) => ns.map((n, k) => (k === i ? { ...n, v: 1 } : n)), key); hear(m, 1); }
    else setNotes((ns) => ns.filter((_, k) => k !== i), key);
  };
  const cellOf = (el: EventTarget | null) => {
    const c = (el as HTMLElement | null)?.closest?.("[data-st]") as HTMLElement | null;
    if (!c || !gridRef.current?.contains(c)) return null;
    return { m: Number(c.dataset.m), s: Number(c.dataset.st), id: `${c.dataset.m}:${c.dataset.st}` };
  };
  const onDown = (e: RPE<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const c = cellOf(e.target); if (!c) return;
    const touch = e.pointerType === "touch";
    const key = `st${++gid.current}`;
    const i = cellNote(clip.notes, c.m, c.s);
    gesture.current = { id: e.pointerId, mode: "", key, last: c.id, startIdx: i, m: c.m, s: c.s, touch, moved: false };
    setRow(c.m);
    if (!touch) {
      e.preventDefault();
      if (i < 0) { gesture.current.mode = "add"; cycle(c.m, c.s, key); }
    }
    const up = () => {
      window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      const g = gesture.current; gesture.current = null;
      if (!g || g.moved) return;
      if (g.touch || g.startIdx >= 0) cycle(g.m, g.s, g.key);
    };
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  const onMove = (e: RPE<HTMLDivElement>) => {
    const g = gesture.current; if (!g || g.touch || g.id !== e.pointerId) return;
    const c = cellOf(document.elementFromPoint(e.clientX, e.clientY));
    if (!c || c.id === g.last || c.m !== g.m) return;
    g.last = c.id; g.moved = true;
    if (!g.mode) { g.mode = "erase"; const i0 = cellNote(clip.notes, g.m, g.s); if (i0 >= 0) setNotes((ns) => ns.filter((_, k) => k !== i0), g.key); }
    const i = cellNote(clip.notes, c.m, c.s);
    if (g.mode === "add" && i < 0) { setNotes((ns) => [...ns, { s: pg * bar + c.s * STEP, d: STEP, m: c.m, v: Math.min(vel, 0.8) }], g.key); hear(c.m, 0.7); }
    if (g.mode === "erase" && i >= 0) setNotes((ns) => ns.filter((_, k) => k !== i), g.key);
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const c = cellOf(e.currentTarget); if (!c) return;
    const go = (m: number, s: number) => gridRef.current?.querySelector<HTMLElement>(`[data-m="${m}"][data-st="${s}"]`)?.focus();
    switch (e.key) {
      case "ArrowLeft": go(c.m, (c.s - 1 + spb) % spb); break;
      case "ArrowRight": go(c.m, (c.s + 1) % spb); break;
      case "ArrowUp": go(Math.max(0, c.m - 1), c.s); break;
      case "ArrowDown": go(Math.min(NPADS - 1, c.m + 1), c.s); break;
      case "Enter": case " ": cycle(c.m, c.s, ""); break;
      case "Delete": case "Backspace": { const i = cellNote(clip.notes, c.m, c.s); if (i >= 0) setNotes((ns) => ns.filter((_, k) => k !== i)); break; }
      default: return;
    }
    e.preventDefault(); e.stopPropagation();
  };
  // outils de rangée : euclide, décaler, hasard, effacer
  const rowSteps = (m: number) => { const on: number[] = []; for (let s = 0; s < spb; s++) if (cellNote(clip.notes, m, s) >= 0) on.push(s); return on; };
  const setRowSteps = (m: number, steps: { s: number; v: number }[], key?: string) =>
    setNotes((ns) => [...ns.filter((n) => !(n.m === m && n.s >= pg * bar && n.s < (pg + 1) * bar)), ...steps.map(({ s, v }) => ({ s: pg * bar + s * STEP, d: STEP, m, v }))], key);
  const hits = rowSteps(row).length;
  const euclid = (k: number) => {
    const out: { s: number; v: number }[] = [];
    for (let i = 0; i < spb; i++) if (k > 0 && (Math.floor((i * k) / spb) !== Math.floor(((i - 1) * k) / spb) || i === 0)) out.push({ s: i, v: i % 4 === 0 ? 1 : 0.72 });
    setRowSteps(row, out.slice(0, k), `eu${row}`);
  };
  const rotateRow = (d: number) => {
    const cur = clip.notes.filter((n) => n.m === row && n.s >= pg * bar && n.s < (pg + 1) * bar);
    setRowSteps(row, cur.map((n) => ({ s: (((Math.round((n.s - pg * bar) / STEP) + d) % spb) + spb) % spb, v: n.v })), `rot${row}`);
  };
  const randomRow = () => {
    const W = [0.9, 0.2, 0.5, 0.3, 0.8, 0.2, 0.5, 0.3];
    const out: { s: number; v: number }[] = [];
    for (let s = 0; s < spb; s++) if (Math.random() < (W[s % 8]! * (row === 3 ? 1.1 : row === 0 ? 0.7 : 0.45))) out.push({ s, v: s % 4 === 0 ? 1 : 0.72 });
    setRowSteps(row, out);
  };
  const copyToAll = () => {
    const src = clip.notes.filter((n) => n.s >= pg * bar && n.s < (pg + 1) * bar).map((n) => ({ ...n, s: n.s - pg * bar }));
    const all: NoteEv[] = [];
    for (let b = 0; b < clip.bars; b++) all.push(...src.map((n) => ({ ...n, s: n.s + b * bar })));
    setNotes(() => all);
    api.toast(`Mesure ${pg + 1} recopiée dans les ${clip.bars} mesures du clip.`);
  };
  useTick((i) => {
    const el = gridRef.current; if (!el) return;
    let step = -1;
    if (i.pos !== null && i.pos >= 0) {
      const pb = i.pos / bar;
      const pl = track.arr.find((p) => p.clip === clip.id && pb >= p.at && pb < p.at + p.len);
      if (pl) { const local = (i.pos - pl.at * bar) % (clip.bars * bar); if (Math.floor(local / bar) === pg) step = Math.floor((local % bar) / STEP); }
    }
    if (step !== shown.current) { shown.current = step; el.dataset.step = String(step); }
  });
  const phCss = useMemo(() => Array.from({ length: spb }, (_, s) => `.s34-steps[data-step="${s}"] [data-st="${s}"]{--ph:1}`).join(""), [spb]);
  const beatSteps = proj.sig.d === 8 ? 2 : 4;
  return (
    <div className="s34-stepw">
      <style>{phCss}</style>
      {clip.bars > 1 ? (
        <div className="s34-pages" role="tablist" aria-label="Mesure affichée">
          {Array.from({ length: clip.bars }, (_, b) => (
            <button key={b} type="button" role="tab" aria-selected={pg === b} className={`s34-b${pg === b ? " is-on" : ""}`} onClick={() => setPage(b)}>Mesure {b + 1}</button>
          ))}
          <button type="button" className="s34-b" onClick={copyToAll} title="Recopier cette mesure dans toutes les mesures du clip">Recopier partout</button>
        </div>
      ) : null}
      <div className="s34-stsc">
        <div className="s34-steps" ref={gridRef} data-step="-1" style={{ "--n": spb } as CSSProperties} role="grid" aria-label={`Pas à pas : ${NPADS} pads, ${spb} pas`}
          onPointerDown={onDown} onPointerMove={onMove}>
          <div className="s34-st-h" />
          {Array.from({ length: spb }, (_, s) => <div key={s} className={`s34-st-r${s % beatSteps === 0 ? " is-b" : ""}`} data-st={s} aria-hidden="true"><i />{s + 1}</div>)}
          {kit.pads.map((pad, m) => {
            const on = rowSteps(m);
            return [
              <button key={`h${m}`} type="button" className={`s34-st-name${row === m ? " is-sel" : ""}`} onClick={() => { setRow(m); api.preview(track.id, m, 0.9, 0.3); }} title={`${pad.name} : écouter, choisir la rangée`}>
                <span>{compact ? pad.short : pad.name}</span><small>{on.length || ""}</small>
              </button>,
              ...Array.from({ length: spb }, (_, s) => {
                const i = cellNote(clip.notes, m, s), n = i >= 0 ? clip.notes[i]! : null;
                return (
                  <button key={`${m}-${s}`} type="button" data-m={m} data-st={s} tabIndex={s === 0 && m === 0 ? 0 : -1} onKeyDown={onKey}
                    className={`s34-st-c${n ? (n.v >= 0.95 ? " on acc" : " on") : ""}${Math.floor(s / beatSteps) % 2 ? " g2" : ""}${s % beatSteps === 0 && s ? " q" : ""}`}
                    aria-pressed={!!n} aria-label={`${pad.name}, pas ${s + 1}${n ? (n.v >= 0.95 ? ", accent" : ", posé") : ", vide"}`}
                    style={n ? ({ "--v": n.v } as CSSProperties) : undefined} />
                );
              }),
            ];
          })}
        </div>
      </div>
      <div className="s34-st-tools" role="toolbar" aria-label={`Outils de la rangée ${kit.pads[row]?.name}`}>
        <span className="s34-ed-t"><i />{kit.pads[row]?.name}</span>
        <div className="s34-row">
          <span className="s34-gk">Euclide</span>
          <IconBtn icon="minus" label="Un coup de moins, répartis régulièrement" onClick={() => euclid(hits - 1)} disabled={hits === 0} />
          <span className="s34-num" aria-live="polite">{hits}</span>
          <IconBtn icon="plus" label="Un coup de plus, répartis régulièrement" onClick={() => euclid(hits + 1)} disabled={hits >= spb} />
        </div>
        <div className="s34-row">
          <span className="s34-gk">Décaler</span>
          <IconBtn icon="left" label="Décaler la rangée d'un pas vers la gauche" onClick={() => rotateRow(-1)} />
          <IconBtn icon="right" label="Décaler la rangée d'un pas vers la droite" onClick={() => rotateRow(1)} />
        </div>
        <IconBtn label="Rangée tirée au hasard, pondérée par les temps forts" onClick={randomRow}>Hasard</IconBtn>
        <IconBtn label="Effacer la rangée" onClick={() => setRowSteps(row, [])} disabled={!hits}>Effacer</IconBtn>
        <span className="s34-hint">Un clic pose un coup, un deuxième l'<b>accentue</b>, un troisième le retire ; à la souris, glisser peint ou efface. Flèches + Entrée au clavier.</span>
      </div>
    </div>
  );
}
export const rowLabel = (t: Track, m: number) => rowName(t.inst, m, noteFr);
export const instLabel = (t: Track) => INSTS[t.inst.kind].label;
