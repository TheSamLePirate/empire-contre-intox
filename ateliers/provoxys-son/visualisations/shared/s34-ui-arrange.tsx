// S34 — vue « morceau » (arrangement) : en-têtes de pistes (nom, couleur, instrument, muet / solo /
// armement, niveau, réordonnancement), timeline des clips dessinée sur un canvas collé à la fenêtre
// d'un défilement natif, règle (position de départ, boucle), tête de lecture animée hors React.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPE } from "react";
import { C, FONT } from "./colors";
import {
  barTicks, clipTicks, findClip, trackColor, PALETTE, uid, nextClipName, songEnd, clamp, emptyTrack,
  type Project, type Track, type Place, type InstKind,
} from "./s34-model";
import { INSTS, INST_ORDER, presetState } from "./s34-inst";
import { Icon, IconBtn, Pop, useBox, useTick, fitCanvas } from "./s34-ui-common";
import { useStudio } from "./s34-api";


/** Supprime ou raccourcit les occurrences recouvertes par `keep` sur la même piste. */
function resolveOverlap(arr: Place[], keep: Set<string>): Place[] {
  const K = arr.filter((p) => keep.has(p.id));
  const out: Place[] = [];
  for (const p of arr) {
    if (keep.has(p.id)) { out.push(p); continue; }
    let q: Place | null = p;
    for (const k of K) {
      if (!q) break;
      const a = k.at, b = k.at + k.len;
      if (q.at + q.len <= a || q.at >= b) continue;
      if (q.at < a) q = { ...q, len: a - q.at };
      else q = null; // son début tombe dans le clip gardé : supprimée
    }
    if (q) out.push(q);
  }
  return out;
}
export const nextColor = (P: Project) => { for (let i = 0; i < PALETTE.length; i++) if (!P.tracks.some((t) => t.color === i)) return i; return P.tracks.length % PALETTE.length; };
/** Nouvelle piste (instrument par défaut) avec un clip vide d'une mesure dans la boucle. */
export function addTrackTo(P: Project, kind: InstKind): { p: Project; track: Track } {
  const def = INSTS[kind];
  let name = def.short, k = 2;
  while (P.tracks.some((t) => t.name === name)) name = `${def.short} ${k++}`;
  const t = emptyTrack(name, nextColor(P), presetState(kind));
  t.vol = kind === "drums" ? -4 : -8;
  const bars = P.loop.on ? clamp(P.loop.b - P.loop.a, 1, 8) : 1;
  const c = { id: uid("c"), name: nextClipName(t), bars, notes: [] };
  t.clips = [c]; t.arr = [{ id: uid("p"), clip: c.id, at: P.loop.on ? P.loop.a : 0, len: bars }];
  return { p: { ...P, tracks: [...P.tracks, t], demo: null }, track: t };
}


type Pt = { t: number; x: number; y: number };
type MoveDrag = { k: "move"; ids: string[]; cx0: number; cy0: number; px: number; py: number; dBar: number; dRow: number; copy: boolean; moved: boolean; touch: boolean };
type ResizeDrag = { k: "resize"; id: string; cx0: number; px: number; py: number; dBar: number };
type Drag =
  | MoveDrag
  | ResizeDrag
  /** doigt posé sur un clip : tap, double tap ou (après LONG_MS) saisie pour le déplacer */
  | { k: "press"; tid: string; pid: string; x0: number; y0: number; timer: number }
  | { k: "loop"; a: number; b: number; anchor: number; edge: "" | "a" | "b" }
  | { k: "seek" }
  | { k: "pan"; x0: number; y0: number; lx: number; ly: number; moved: boolean; tick: number; row: number; touch: boolean; pts: Pt[] }
  | { k: "pinch"; d0: number; z0: number; anchor: number; z: number }
  /** fin de pincement : le doigt restant n'agit plus jusqu'à ce qu'il soit levé */
  | { k: "dead" };
const LONG_MS = 380, DBL_MS = 350, SLOP = 8;

export function Arrangement({ proj, sel, openId, playing, compact, cursor, height }: {
  proj: Project; sel: string; openId: string | null; playing: boolean; compact: boolean; cursor: number; height: number;
}) {
  const api = useStudio();
  // écran étroit : en-têtes réduits à une étiquette (réglages dans une feuille), règle plus haute pour le doigt
  const HW = compact ? 68 : 212, TH = compact ? 56 : 54, RH = compact ? 34 : 30;
  const scRef = useRef<HTMLDivElement | null>(null), cvRef = useRef<HTMLCanvasElement | null>(null), inRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null), phRef = useRef<HTMLDivElement | null>(null);
  const box = useBox(scRef);
  const [ppb, setPpb] = useState(compact ? 56 : 72);
  const [selP, setSelP] = useState<Set<string>>(new Set());
  const selPRef = useRef(selP); selPRef.current = selP;
  const [follow, setFollow] = useState(true);
  const [menu, setMenu] = useState<"" | "add" | `t:${string}`>("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const addRef = useRef<HTMLButtonElement | null>(null);
  const optRefs = useRef(new Map<string, HTMLButtonElement | null>());
  const optRef = useRef<HTMLButtonElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const reorder = useRef<{ id: string; y0: number; to: number } | null>(null);
  const [reoTo, setReoTo] = useState<number | null>(null);
  /** zoom en cours de pincement (dessin direct, sans rendu React) */
  const zLive = useRef<number | null>(null);
  /** un doigt a déjà touché la timeline : poignées de redimensionnement visibles */
  const touchSeen = useRef(false);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const raf = useRef({ inertia: 0, auto: 0 });
  const lastPtr = useRef("mouse");
  useEffect(() => () => {
    cancelAnimationFrame(raf.current.inertia); cancelAnimationFrame(raf.current.auto);
    const d = drag.current; if (d?.k === "press") window.clearTimeout(d.timer);
  }, []);
  // premier affichage : le morceau (et quelques mesures de marge) remplit la largeur
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || box.w < 50) return;
    fitted.current = true;
    setPpb(clamp(box.w / Math.max(songEnd(proj) + (compact ? 1 : 4), compact ? 6 : 16), compact ? 36 : 48, 180));
  }, [box.w]); // eslint-disable-line react-hooks/exhaustive-deps
  const bar = barTicks(proj.sig);
  const barsFor = (z: number) => Math.max(proj.len, songEnd(proj) + 8, proj.loop.b + 4, Math.ceil(box.w / z) + 1);
  const bars = barsFor(ppb);
  const W = bars * ppb, H = Math.max(RH + proj.tracks.length * TH + 8, box.h);
  const scroll = useRef({ l: 0, t: 0 });
  const showHandle = () => compact || touchSeen.current;

  // ---------------------------------------------------------------- dessin
  const draw = () => {
    const cv = cvRef.current, w = box.w, h = box.h;
    const g = fitCanvas(cv, w, h); if (!g) return;
    const z = zLive.current ?? ppb, zb = barsFor(z), pt = z / bar;
    const sl = scroll.current.l, st = scroll.current.t;
    g.clearRect(0, 0, w, h);
    const X = (barN: number) => barN * z - sl;
    const b0 = Math.max(0, Math.floor(sl / z)), b1 = Math.min(zb, Math.ceil((sl + w) / z));
    // pistes
    proj.tracks.forEach((t, i) => {
      const y = RH + i * TH - st; if (y > h || y + TH < RH) return;
      g.fillStyle = t.id === sel ? "rgba(214,172,85,.07)" : i % 2 ? "rgba(14,26,46,.35)" : "rgba(7,12,26,.35)";
      g.fillRect(0, y, w, TH);
      g.fillStyle = "rgba(244,236,216,.06)"; g.fillRect(0, y + TH - 1, w, 1);
    });
    // boucle (voile)
    if (proj.loop.on) { g.fillStyle = "rgba(95,227,200,.05)"; g.fillRect(X(proj.loop.a), RH, (proj.loop.b - proj.loop.a) * z, h - RH); }
    // grille
    for (let b = b0; b <= b1; b++) {
      const x = Math.round(X(b)) + 0.5;
      g.fillStyle = b % 4 === 0 ? "rgba(214,172,85,.2)" : "rgba(244,236,216,.07)";
      g.fillRect(x - 0.5, RH, 1, h - RH);
      if (z >= 90) for (let k = 1; k < proj.sig.n; k++) { g.fillStyle = "rgba(244,236,216,.035)"; g.fillRect(Math.round(X(b) + (k * z) / proj.sig.n), RH, 1, h - RH); }
    }
    const dr = drag.current;
    // écran étroit, rien de choisi : case « + » là où « Clip » (ou un double tap) créerait un clip
    if (compact && !selP.size && (!dr || dr.k === "seek")) {
      const i = proj.tracks.findIndex((t) => t.id === sel), t = proj.tracks[i], b = Math.floor(cursor / bar);
      if (t && z >= 24 && !t.arr.some((q) => b >= q.at && b < q.at + q.len)) {
        const x = X(b) + 3, y = RH + i * TH - st + 5, cw = z - 6, ch = TH - 11;
        if (x < w && x + cw > 0 && y + ch > RH && y < h) {
          g.save(); g.beginPath(); g.rect(0, RH, w, h - RH); g.clip();
          g.setLineDash([4, 4]); g.strokeStyle = "rgba(214,172,85,.45)"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1); g.setLineDash([]);
          const mx = Math.round(x + cw / 2), my = Math.round(y + ch / 2);
          g.fillStyle = "rgba(243,217,138,.7)"; g.fillRect(mx - 6, my - 0.75, 12, 1.5); g.fillRect(mx - 0.75, my - 6, 1.5, 12);
          g.restore();
        }
      }
    }
    // clips
    const anySolo = proj.tracks.some((t) => t.solo);
    proj.tracks.forEach((t, i) => {
      const col = trackColor(t), off = t.mute || (anySolo && !t.solo);
      for (const p of t.arr) {
        let at = p.at, len = p.len, row = i, ghost = false;
        if (dr?.k === "move" && dr.ids.includes(p.id) && dr.moved) { at = Math.max(0, p.at + dr.dBar); row = clamp(i + (dr.ids.length === 1 ? dr.dRow : 0), 0, proj.tracks.length - 1); ghost = dr.copy || dr.touch; }
        if (dr?.k === "resize" && dr.id === p.id) len = Math.max(1, p.len + dr.dBar);
        if (ghost) drawClip(g, t, p, p.at, p.len, i, col, off, true);
        drawClip(g, t, p, at, len, row, col, off, false);
      }
    });
    function drawClip(g: CanvasRenderingContext2D, t: Track, p: Place, at: number, len: number, row: number, col: string, off: boolean, faint: boolean) {
      const x = X(at), y = RH + row * TH - st + 3, cw = len * z, ch = TH - 7;
      if (x > w || x + cw < 0 || y > h || y + ch < RH) return;
      const c = findClip(t, p.clip); if (!c) return;
      const isSel = selP.has(p.id), isOpen = c.id === openId;
      const lifted = !faint && dr?.k === "move" && dr.moved && dr.touch && dr.ids.includes(p.id);
      g.save();
      g.beginPath(); g.rect(0, RH, w, h - RH); g.clip();
      g.globalAlpha = faint ? 0.3 : off ? 0.4 : 1;
      if (lifted) { g.shadowColor = "rgba(243,217,138,.55)"; g.shadowBlur = 16; g.fillStyle = "#0b1424"; g.fillRect(x + 1, y, cw - 2, ch); g.shadowBlur = 0; }
      g.fillStyle = hexA(col, isSel ? 0.34 : 0.2); g.fillRect(x + 1, y, cw - 2, ch);
      g.fillStyle = col; g.fillRect(x + 1, y, cw - 2, 3);
      g.strokeStyle = isSel ? C.goldB : isOpen ? hexA(col, 0.95) : hexA(col, 0.55); g.lineWidth = isSel ? 1.6 : 1;
      g.strokeRect(x + 1.5, y + 0.5, cw - 3, ch - 1);
      // répétitions du clip
      const reps = len / c.bars;
      g.setLineDash([3, 3]); g.strokeStyle = hexA(col, 0.5); g.lineWidth = 1;
      for (let k = 1; k < reps; k++) { const xx = Math.round(x + k * c.bars * z) + 0.5; g.beginPath(); g.moveTo(xx, y + 4); g.lineTo(xx, y + ch - 1); g.stroke(); }
      g.setLineDash([]);
      // notes miniatures
      if (c.notes.length) {
        let lo = 127, hi = 0; for (const n of c.notes) { if (n.m < lo) lo = n.m; if (n.m > hi) hi = n.m; }
        const span = Math.max(6, hi - lo + 1), top = y + 16, nh = Math.max(4, ch - 20), ct = clipTicks(c, proj.sig);
        g.fillStyle = hexA(col, 0.9);
        for (let k = 0; k < Math.ceil(reps); k++) {
          const bx = x + k * c.bars * z, lim = Math.min(cw, (k + 1) * c.bars * z) + x;
          for (const n of c.notes) {
            if (n.s >= ct) continue;
            const nx = bx + n.s * pt; if (nx >= lim) continue;
            const ny = top + nh - ((n.m - lo + 1) / span) * nh;
            g.fillRect(nx, ny, Math.max(1.5, Math.min(n.d * pt, lim - nx) - 1), Math.max(1.5, Math.min(3, nh / span)));
          }
        }
      }
      // nom
      if (cw > 30) {
        g.font = `12px ${FONT.serif}`; g.fillStyle = off ? C.soft : C.ink; g.textBaseline = "top"; g.textAlign = "left";
        g.fillText(c.name, x + 6, y + 4, cw - 12);
      }
      g.restore();
    }
    // poignée « répéter / allonger » du clip choisi (écran tactile ou étroit)
    if (showHandle() && selP.size === 1 && !(dr?.k === "move" && dr.moved)) {
      const id = [...selP][0];
      proj.tracks.forEach((t, i) => {
        const p = t.arr.find((q) => q.id === id); if (!p) return;
        const len = dr?.k === "resize" && dr.id === p.id ? Math.max(1, p.len + dr.dBar) : p.len;
        const xe = X(p.at + len), y = RH + i * TH - st + 3, ch = TH - 7, hy = Math.round(y + ch / 2 - 14);
        if (xe < -12 || xe > w + 12 || y + ch < RH || y > h) return;
        g.save(); g.beginPath(); g.rect(0, RH, w, h - RH); g.clip();
        g.fillStyle = C.goldB; g.fillRect(Math.round(xe) - 12, hy, 10, 28);
        g.fillStyle = "#1a1206"; for (let k = 0; k < 3; k++) g.fillRect(Math.round(xe) - 9, hy + 9 + k * 4, 4, 1.5);
        g.restore();
      });
    }
    // règle
    g.fillStyle = "#070d1a"; g.fillRect(0, 0, w, RH);
    g.fillStyle = "rgba(214,172,85,.25)"; g.fillRect(0, RH - 1, w, 1);
    const la = dr?.k === "loop" ? dr.a : proj.loop.a, lb = dr?.k === "loop" ? dr.b : proj.loop.b;
    if (lb > la) {
      g.fillStyle = proj.loop.on || dr?.k === "loop" ? "rgba(95,227,200,.55)" : "rgba(244,236,216,.16)";
      g.fillRect(X(la), 2, (lb - la) * z, compact ? 10 : 8);
    }
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "left";
    const every = z < 28 ? 4 : z < 48 ? 2 : 1;
    for (let b = b0; b <= b1; b++) {
      const x = Math.round(X(b)) + 0.5;
      g.fillStyle = b % 4 === 0 ? C.gold : "rgba(244,236,216,.25)";
      g.fillRect(x - 0.5, b % 4 === 0 ? RH - 18 : RH - 12, 1, b % 4 === 0 ? 18 : 12);
      if (b % every === 0) { g.fillStyle = b % 4 === 0 ? C.goldB : C.soft; g.fillText(String(b + 1), x + 4, RH - 9); }
    }
    // curseur de départ
    const cx = cursor * pt - sl;
    if (cx >= -6 && cx <= w + 6) {
      g.fillStyle = C.goldB; g.beginPath(); g.moveTo(cx - 5, RH - 9); g.lineTo(cx + 5, RH - 9); g.lineTo(cx, RH - 2); g.closePath(); g.fill();
      if (!playing) { g.fillStyle = "rgba(243,217,138,.45)"; g.fillRect(Math.round(cx), RH, 1, h - RH); }
    }
  };
  const drawRef = useRef(draw); drawRef.current = draw;
  useEffect(() => { drawRef.current(); });

  // ---------------------------------------------------------------- tête de lecture (hors React)
  useTick((i) => {
    const el = phRef.current; if (!el) return;
    if (i.pos === null || i.pos < 0) { if (el.style.display !== "none") el.style.display = "none"; return; }
    const x = i.pos * ((zLive.current ?? ppb) / bar);
    el.style.display = "block";
    el.style.transform = `translateX(${x.toFixed(1)}px)`;
    const sc = scRef.current;
    if (follow && sc && i.playing && drag.current === null && !raf.current.inertia) {
      const sl = sc.scrollLeft, vw = sc.clientWidth;
      if (x < sl || x > sl + vw - 30) sc.scrollLeft = Math.max(0, x - Math.min(40, vw * 0.15));
    }
    // niveaux des pistes dans les en-têtes
    const hd = headRef.current; if (!hd) return;
    for (const t of proj.tracks) {
      const bar2 = hd.querySelector<HTMLElement>(`[data-lv="${t.id}"]`); if (!bar2) continue;
      const lv = i.lv.get(`t:${t.id}`), pk = lv ? Math.max(lv.l, lv.r) : 0;
      const db = pk > 0 ? 20 * Math.log10(pk) : -90;
      const p = clamp((db + 48) / 48, 0, 1);
      const v = `scaleX(${p.toFixed(3)})`;
      if (bar2.style.transform !== v) bar2.style.transform = v;
    }
  });

  // ---------------------------------------------------------------- défilement
  const onScroll = () => {
    const sc = scRef.current; if (!sc) return;
    scroll.current = { l: sc.scrollLeft, t: sc.scrollTop };
    if (headRef.current) headRef.current.style.transform = `translateY(${-sc.scrollTop}px)`;
    drawRef.current();
  };
  useEffect(() => { const sc = scRef.current; if (sc && sc.scrollTop > Math.max(0, H - sc.clientHeight)) sc.scrollTop = Math.max(0, H - sc.clientHeight); onScroll(); }, [H]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Défile la timeline ; renvoie le reste vertical qu'elle ne peut pas absorber (butée haute ou basse). */
  const scrollTl = (dx: number, dy: number) => {
    const sc = scRef.current; if (!sc) return 0;
    sc.scrollLeft += dx;
    const maxT = Math.max(0, sc.scrollHeight - sc.clientHeight), want = sc.scrollTop + dy, got = clamp(want, 0, maxT);
    sc.scrollTop = got;
    return want - got;
  };
  /** Le reste vertical fait défiler le premier ancêtre défilant (la page, ou le plein écran). */
  const chainScroll = (dy: number) => {
    if (Math.abs(dy) < 0.5) return;
    let el = scRef.current?.parentElement ?? null;
    while (el && el !== document.body) {
      const s = getComputedStyle(el);
      if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1) { el.scrollTop += dy; return; }
      el = el.parentElement;
    }
    window.scrollBy(0, dy);
  };
  const stopInertia = () => { cancelAnimationFrame(raf.current.inertia); raf.current.inertia = 0; };
  const startInertia = (pts: Pt[]) => {
    const a = pts[0], b = pts[pts.length - 1];
    if (!a || !b || b.t - a.t < 10 || performance.now() - b.t > 80) return;
    let vx = (b.x - a.x) / (b.t - a.t), vy = (b.y - a.y) / (b.t - a.t);
    if (Math.hypot(vx, vy) < 0.25) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(40, now - last); last = now;
      const sc = scRef.current; if (!sc) { raf.current.inertia = 0; return; }
      const l0 = sc.scrollLeft, t0 = sc.scrollTop;
      sc.scrollLeft = l0 - vx * dt; sc.scrollTop = t0 - vy * dt;
      const f = Math.pow(0.9965, dt); vx *= f; vy *= f;
      if (Math.abs(sc.scrollLeft - l0) < 0.1) vx = 0;
      if (Math.abs(sc.scrollTop - t0) < 0.1) vy = 0;
      raf.current.inertia = Math.hypot(vx, vy) > 0.03 ? requestAnimationFrame(step) : 0;
    };
    raf.current.inertia = requestAnimationFrame(step);
  };

  // ---------------------------------------------------------------- modifications
  const P = proj;
  const selectedPlaces = () => {
    const out: { t: Track; p: Place }[] = [];
    for (const t of P.tracks) for (const p of t.arr) if (selP.has(p.id)) out.push({ t, p });
    return out;
  };
  const hit = (x: number, y: number) => {
    const X = x + scroll.current.l, row = Math.floor((y - RH + scroll.current.t) / TH);
    const t = P.tracks[row];
    if (!t || y < RH) return { row, t: undefined, p: undefined, edge: false, barX: X / ppb };
    const p = t.arr.find((q) => X >= q.at * ppb && X < (q.at + q.len) * ppb);
    const edge = !!p && X > (p.at + p.len) * ppb - 8;
    return { row, t, p, edge, barX: X / ppb };
  };
  /** Poignée du clip choisi (seul) sous le point ? Zone large : −26 / +14 px autour de sa fin. */
  const handleAt = (x: number, y: number) => {
    if (!showHandle() || selP.size !== 1) return null;
    const id = [...selP][0]!, X = x + scroll.current.l;
    for (let i = 0; i < P.tracks.length; i++) {
      const p = P.tracks[i]!.arr.find((q) => q.id === id); if (!p) continue;
      const top = RH + i * TH - scroll.current.t, end = (p.at + p.len) * ppb;
      if (y >= top && y < top + TH && X >= end - 26 && X <= end + 14) return id;
    }
    return null;
  };
  // coordonnées « contenu » (indépendantes du défilement, qui peut bouger pendant un glisser)
  const cxOf = (clientX: number) => { const cv = cvRef.current, sc = scRef.current; return cv && sc ? clientX - cv.getBoundingClientRect().left + sc.scrollLeft : 0; };
  const cyOf = (clientY: number) => { const cv = cvRef.current, sc = scRef.current; return cv && sc ? clientY - cv.getBoundingClientRect().top + sc.scrollTop : 0; };
  const updateMove = (d: MoveDrag) => {
    const dBar = Math.round((cxOf(d.px) - d.cx0) / ppb), dRow = Math.round((cyOf(d.py) - d.cy0) / TH);
    if (dBar !== d.dBar || dRow !== d.dRow) { d.dBar = dBar; d.dRow = dRow; drawRef.current(); }
  };
  const updateResize = (d: ResizeDrag) => {
    const dBar = Math.round((cxOf(d.px) - d.cx0) / ppb);
    if (dBar !== d.dBar) { d.dBar = dBar; drawRef.current(); }
  };
  /** Glisser un clip près d'un bord : la timeline défile toute seule. */
  const autoEdge = () => {
    if (raf.current.auto) return;
    const step = () => {
      raf.current.auto = 0;
      const d = drag.current, sc = scRef.current, cv = cvRef.current;
      if (!d || !sc || !cv || (d.k !== "move" && d.k !== "resize") || (d.k === "move" && !d.moved)) return;
      const r = cv.getBoundingClientRect(), x = d.px - r.left, E = 36;
      const v = x < E ? -(E - x) / E : x > r.width - E ? (x - (r.width - E)) / E : 0;
      if (!v) return;
      const l0 = sc.scrollLeft;
      sc.scrollLeft = l0 + clamp(v, -1, 1) * 12;
      if (sc.scrollLeft === l0) return;
      if (d.k === "move") updateMove(d); else updateResize(d);
      raf.current.auto = requestAnimationFrame(step);
    };
    raf.current.auto = requestAnimationFrame(step);
  };
  const stopAuto = () => { cancelAnimationFrame(raf.current.auto); raf.current.auto = 0; };
  const commitMove = (d: MoveDrag) => {
    if (!d.moved || (d.dBar === 0 && d.dRow === 0 && !d.copy)) return;
    api.update((p0) => {
      let tracks = p0.tracks.map((t) => ({ ...t }));
      const moved = new Set<string>();
      if (d.ids.length === 1 && d.dRow !== 0) {
        const srcI = tracks.findIndex((t) => t.arr.some((q) => q.id === d.ids[0]));
        const dstI = clamp(srcI + d.dRow, 0, tracks.length - 1);
        const src = tracks[srcI]!, dst = tracks[dstI]!;
        const pl = src.arr.find((q) => q.id === d.ids[0])!;
        const c = findClip(src, pl.clip)!;
        if ((src.inst.kind === "drums") !== (dst.inst.kind === "drums")) { api.toast("Un clip de batterie ne va que sur une piste de batterie (et inversement)."); return p0; }
        const nc = { ...c, id: uid("c"), name: c.name, notes: c.notes.map((n) => ({ ...n })) };
        const np: Place = { id: uid("p"), clip: nc.id, at: Math.max(0, pl.at + d.dBar), len: pl.len };
        if (!d.copy) tracks[srcI] = { ...src, arr: src.arr.filter((q) => q.id !== pl.id) };
        const d2 = tracks[dstI]!;
        tracks[dstI] = { ...d2, clips: [...d2.clips, nc], arr: resolveOverlap([...d2.arr, np], new Set([np.id])) };
        setSelP(new Set([np.id]));
        return { ...p0, tracks, demo: null };
      }
      tracks = tracks.map((t) => {
        if (!t.arr.some((q) => d.ids.includes(q.id))) return t;
        let arr = t.arr.slice();
        for (const q of t.arr) {
          if (!d.ids.includes(q.id)) continue;
          const nq: Place = { ...q, id: d.copy ? uid("p") : q.id, at: Math.max(0, q.at + d.dBar) };
          if (d.copy) arr.push(nq); else arr = arr.map((x) => (x.id === q.id ? nq : x));
          moved.add(nq.id);
        }
        return { ...t, arr: resolveOverlap(arr, moved) };
      });
      return { ...p0, tracks, demo: null };
    });
  };
  const commitResize = (d: ResizeDrag) => {
    if (d.dBar === 0) return;
    api.update((p0) => ({
      ...p0, demo: null,
      tracks: p0.tracks.map((t) => (t.arr.some((q) => q.id === d.id) ? { ...t, arr: resolveOverlap(t.arr.map((q) => (q.id === d.id ? { ...q, len: Math.max(1, q.len + d.dBar) } : q)), new Set([d.id])) } : t)),
    }));
  };
  const createClipAt = (t: Track, at: number) => {
    const c = { id: uid("c"), name: nextClipName(t), bars: 1, notes: [] };
    const np: Place = { id: uid("p"), clip: c.id, at, len: 1 };
    api.update((p0) => ({ ...p0, demo: null, tracks: p0.tracks.map((x) => (x.id === t.id ? { ...x, clips: [...x.clips, c], arr: resolveOverlap([...x.arr, np], new Set([np.id])) } : x)) }));
    setSelP(new Set([np.id]));
    api.openClip(t.id, c.id, true);
  };
  const deleteSel = () => {
    if (!selP.size) return;
    api.update((p0) => ({ ...p0, demo: null, tracks: p0.tracks.map((t) => (t.arr.some((q) => selP.has(q.id)) ? pruneClips({ ...t, arr: t.arr.filter((q) => !selP.has(q.id)) }) : t)) }));
    setSelP(new Set());
  };
  const duplicateSel = () => {
    const S = selectedPlaces(); if (!S.length) return;
    const end = Math.max(...S.map(({ p }) => p.at + p.len)), start = Math.min(...S.map(({ p }) => p.at));
    const shift = end - start, ids = new Set<string>();
    api.update((p0) => ({
      ...p0, demo: null,
      tracks: p0.tracks.map((t) => {
        const mine = t.arr.filter((q) => selP.has(q.id)); if (!mine.length) return t;
        const add = mine.map((q) => { const n = { ...q, id: uid("p"), at: q.at + shift }; ids.add(n.id); return n; });
        return { ...t, arr: resolveOverlap([...t.arr, ...add], new Set(add.map((a) => a.id))) };
      }),
    }));
    setSelP(ids);
  };
  const makeUnique = () => {
    const S = selectedPlaces(); if (S.length !== 1) return;
    const { t, p } = S[0]!, c = findClip(t, p.clip)!;
    const nc = { ...c, id: uid("c"), name: nextClipName(t), notes: c.notes.map((n) => ({ ...n })) };
    api.update((p0) => ({ ...p0, tracks: p0.tracks.map((x) => (x.id === t.id ? { ...x, clips: [...x.clips, nc], arr: x.arr.map((q) => (q.id === p.id ? { ...q, clip: nc.id } : q)) } : x)) }));
    api.openClip(t.id, nc.id, false);
    api.toast(`« ${nc.name} » : copie indépendante du clip.`);
  };
  const loopToSel = () => {
    const S = selectedPlaces(); if (!S.length) return;
    const a = Math.min(...S.map(({ p }) => p.at)), b = Math.max(...S.map(({ p }) => p.at + p.len));
    api.update((p0) => ({ ...p0, loop: { on: true, a, b } }), "loop");
    api.setCursor(a * bar);
  };
  const editSel = () => {
    const S = selectedPlaces()[0]; if (!S) return;
    const c = findClip(S.t, S.p.clip); if (c) api.openClip(S.t.id, c.id, true);
  };
  const zoomBy = (k: number) => {
    const sc = scRef.current, mid = sc ? (sc.scrollLeft + sc.clientWidth / 2) / ppb : 0;
    const n = clamp(ppb * k, 14, 420);
    setPpb(n);
    requestAnimationFrame(() => { if (scRef.current) scRef.current.scrollLeft = mid * n - scRef.current.clientWidth / 2; });
  };
  const fitAll = () => {
    const n = Math.max(songEnd(P), P.loop.on ? P.loop.b : 0, 4);
    setPpb(clamp((box.w - 8) / (n + 0.5), 14, 420));
    requestAnimationFrame(() => { if (scRef.current) scRef.current.scrollLeft = 0; });
  };

  // ---------------------------------------------------------------- pointeur
  const lastTap = useRef({ t: 0, key: "" });
  const isDbl = (key: string) => {
    const now = performance.now(), dbl = lastTap.current.key === key && now - lastTap.current.t < DBL_MS;
    lastTap.current = dbl ? { t: 0, key: "" } : { t: now, key };
    return dbl;
  };
  const startPinch = () => {
    const d = drag.current; if (d?.k === "press") window.clearTimeout(d.timer);
    stopAuto();
    const [a, b] = [...ptrs.current.values()], cv = cvRef.current, sc = scRef.current;
    if (!a || !b || !cv || !sc) return;
    const mx = (a.x + b.x) / 2 - cv.getBoundingClientRect().left;
    drag.current = { k: "pinch", d0: Math.max(24, Math.abs(a.x - b.x)), z0: ppb, anchor: (mx + sc.scrollLeft) / ppb, z: ppb };
    drawRef.current();
  };
  const movePinch = (d: Extract<Drag, { k: "pinch" }>) => {
    const [a, b] = [...ptrs.current.values()], cv = cvRef.current, sc = scRef.current;
    if (!a || !b || !cv || !sc) return;
    // zoom horizontal seulement : l'écart horizontal des doigts pilote l'échelle
    const z = clamp(d.z0 * Math.max(24, Math.abs(a.x - b.x)) / d.d0, 14, 420);
    d.z = z; zLive.current = z;
    const mx = (a.x + b.x) / 2 - cv.getBoundingClientRect().left;
    if (inRef.current) inRef.current.style.width = `${barsFor(z) * z}px`;
    sc.scrollLeft = d.anchor * z - mx;
    scroll.current = { l: sc.scrollLeft, t: sc.scrollTop };
    drawRef.current();
  };
  const endPinch = (d: Extract<Drag, { k: "pinch" }>) => {
    if (Math.abs(d.z - ppb) < 0.01) zLive.current = null; else setPpb(d.z);
    drag.current = ptrs.current.size ? { k: "dead" } : null;
  };
  // le zoom de pincement devient l'état React : le rendu suivant reprend la main
  useLayoutEffect(() => { zLive.current = null; }, [ppb]);
  const arm = () => {
    const d = drag.current; if (!d || d.k !== "press") return;
    const P0 = api.proj(), t = P0.tracks.find((x) => x.id === d.tid), p = t?.arr.find((q) => q.id === d.pid);
    if (!t || !p) { drag.current = null; return; }
    const cur = selPRef.current, ids = cur.has(p.id) ? [...cur].filter((id) => P0.tracks.some((x) => x.arr.some((q) => q.id === id))) : [p.id];
    if (!cur.has(p.id)) setSelP(new Set([p.id]));
    const c = findClip(t, p.clip); if (c) api.openClip(t.id, c.id, false);
    drag.current = { k: "move", ids, cx0: cxOf(d.x0), cy0: cyOf(d.y0), px: d.x0, py: d.y0, dBar: 0, dRow: 0, copy: false, moved: true, touch: true };
    try { navigator.vibrate?.(12); } catch { /* vibreur absent */ }
    drawRef.current();
  };
  const onDown = (e: RPE<HTMLCanvasElement>) => {
    const touch = e.pointerType === "touch";
    lastPtr.current = e.pointerType;
    if (!touch && e.button !== 0) return;
    stopInertia();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    if (touch) {
      touchSeen.current = true;
      ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.current.size === 2) { startPinch(); return; }
      if (ptrs.current.size > 2 || drag.current) return;
    }
    if (!touch) e.currentTarget.focus({ preventScroll: true });
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (y < RH) {
      const bx = (x + scroll.current.l) / ppb;
      if (y < (touch ? 16 : 12) || e.shiftKey) {
        const la = P.loop.a * ppb - scroll.current.l, lb = P.loop.b * ppb - scroll.current.l, tol = touch ? 16 : 8;
        const edge = Math.abs(x - la) < tol ? "a" : Math.abs(x - lb) < tol ? "b" : "";
        const anchor = Math.round(bx);
        drag.current = { k: "loop", a: edge ? P.loop.a : anchor, b: edge ? P.loop.b : anchor, anchor, edge };
      } else {
        drag.current = { k: "seek" };
        api.setCursor(Math.max(0, Math.round(bx * proj.sig.n) / proj.sig.n) * bar);
      }
      drawRef.current(); return;
    }
    const h = hit(x, y);
    if (h.t && !touch) api.select(h.t.id); // au doigt : au lever (un pincement ne doit rien choisir)
    const hp = handleAt(x, y);
    if (hp) { drag.current = { k: "resize", id: hp, cx0: cxOf(e.clientX), px: e.clientX, py: e.clientY, dBar: 0 }; drawRef.current(); return; }
    if (h.p && h.t) {
      if (touch) {
        // au doigt : rien ne bouge avant l'appui long, un glissement rapide fait défiler
        drag.current = { k: "press", tid: h.t.id, pid: h.p.id, x0: e.clientX, y0: e.clientY, timer: window.setTimeout(arm, LONG_MS) };
        return;
      }
      if (h.edge) { drag.current = { k: "resize", id: h.p.id, cx0: cxOf(e.clientX), px: e.clientX, py: e.clientY, dBar: 0 }; setSelP(new Set([h.p.id])); return; }
      const wasSel = selP.has(h.p.id);
      let ns = selP;
      if (e.shiftKey || e.metaKey || e.ctrlKey) { ns = new Set(selP); if (wasSel) ns.delete(h.p.id); else ns.add(h.p.id); }
      else if (!wasSel) ns = new Set([h.p.id]);
      setSelP(ns);
      const c = findClip(h.t, h.p.clip);
      if (c && !e.shiftKey) api.openClip(h.t.id, c.id, false);
      drag.current = { k: "move", ids: [...ns].filter((id) => P.tracks.some((t) => t.arr.some((q) => q.id === id))), cx0: cxOf(e.clientX), cy0: cyOf(e.clientY), px: e.clientX, py: e.clientY, dBar: 0, dRow: 0, copy: e.altKey, moved: false, touch: false };
    } else {
      if (!e.shiftKey && !touch) setSelP(new Set());
      drag.current = { k: "pan", x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, tick: Math.max(0, Math.floor(h.barX)) * bar, row: h.row, touch, pts: [{ t: performance.now(), x: e.clientX, y: e.clientY }] };
    }
  };
  const onMove = (e: RPE<HTMLCanvasElement>) => {
    if (e.pointerType === "touch" && ptrs.current.has(e.pointerId)) ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    let d = drag.current;
    if (!d) {
      if (e.pointerType === "touch") return;
      // curseur de redimensionnement au survol du bord droit d'un clip
      const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, h = hit(x, y);
      e.currentTarget.style.cursor = y < RH ? "pointer" : h.edge || handleAt(x, y) ? "ew-resize" : h.p ? "grab" : "default";
      return;
    }
    if (d.k === "pinch") { movePinch(d); return; }
    if (d.k === "dead") return;
    if (d.k === "press") {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < SLOP) return;
      window.clearTimeout(d.timer);
      d = drag.current = { k: "pan", x0: d.x0, y0: d.y0, lx: d.x0, ly: d.y0, moved: false, tick: 0, row: -1, touch: true, pts: [{ t: performance.now(), x: d.x0, y: d.y0 }] };
    }
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left;
    if (d.k === "loop") {
      const bx = Math.max(0, Math.round((x + scroll.current.l) / ppb));
      if (d.edge === "a") d.a = Math.min(bx, d.b - 1); else if (d.edge === "b") d.b = Math.max(bx, d.a + 1);
      else { d.a = Math.min(d.anchor, bx); d.b = Math.max(d.anchor, bx); }
      drawRef.current();
    } else if (d.k === "seek") {
      const bx = (x + scroll.current.l) / ppb;
      api.setCursor(Math.max(0, Math.round(bx * proj.sig.n) / proj.sig.n) * bar);
    } else if (d.k === "move") {
      d.px = e.clientX; d.py = e.clientY;
      if (!d.moved && Math.hypot(cxOf(d.px) - d.cx0, cyOf(d.py) - d.cy0) < 5) return;
      d.moved = true; d.copy = e.altKey || d.copy;
      updateMove(d); autoEdge();
    } else if (d.k === "resize") {
      d.px = e.clientX; d.py = e.clientY;
      updateResize(d); autoEdge();
    } else if (d.k === "pan") {
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (d.touch ? SLOP : 6)) return;
      d.moved = true;
      if (d.touch) {
        chainScroll(scrollTl(d.lx - e.clientX, d.ly - e.clientY));
        const now = performance.now();
        d.pts.push({ t: now, x: e.clientX, y: e.clientY });
        while (d.pts.length > 2 && now - d.pts[0]!.t > 100) d.pts.shift();
      }
      d.lx = e.clientX; d.ly = e.clientY;
    }
  };
  const onUp = (e: RPE<HTMLCanvasElement>) => {
    if (e.pointerType === "touch") ptrs.current.delete(e.pointerId);
    const d = drag.current;
    if (d?.k === "pinch") { if (ptrs.current.size < 2) endPinch(d); return; }
    if (d?.k === "dead") { if (!ptrs.current.size) drag.current = null; return; }
    drag.current = null; stopAuto();
    if (!d) return;
    if (d.k === "press") window.clearTimeout(d.timer);
    if (e.type === "pointercancel") { drawRef.current(); return; }
    if (d.k === "loop") {
      if (d.b > d.a) api.update((p0) => ({ ...p0, loop: { on: d.edge ? p0.loop.on : true, a: d.a, b: d.b } }), "loop");
      else api.update((p0) => ({ ...p0, loop: { ...p0.loop, on: !p0.loop.on } }), "loop");
    } else if (d.k === "press") {
      // tap : choisir le clip ; double tap : l'ouvrir dans l'éditeur
      const t = P.tracks.find((x) => x.id === d.tid), p = t?.arr.find((q) => q.id === d.pid), c = t && p ? findClip(t, p.clip) : undefined;
      if (t && p && c) {
        setSelP(new Set([p.id]));
        api.openClip(t.id, c.id, isDbl(`p:${p.id}`));
      }
    } else if (d.k === "move") {
      if (d.moved) commitMove(d);
    } else if (d.k === "resize") commitResize(d);
    else if (d.k === "pan") {
      if (!d.moved) {
        api.setCursor(d.tick);
        if (d.touch) {
          setSelP(new Set());
          const t = P.tracks[d.row];
          if (t) api.select(t.id);
          if (t && isDbl(`e:${d.row}:${d.tick}`)) createClipAt(t, d.tick / bar);
        }
      } else if (d.touch) startInertia(d.pts);
    }
    drawRef.current();
  };
  const onDbl = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (lastPtr.current === "touch") return; // le double tap est géré par onUp
    const r = e.currentTarget.getBoundingClientRect(), h = hit(e.clientX - r.left, e.clientY - r.top);
    if (e.clientY - r.top < RH) return;
    if (h.p && h.t) { const c = findClip(h.t, h.p.clip); if (c) api.openClip(h.t.id, c.id, true); }
    else if (h.t) createClipAt(h.t, Math.max(0, Math.floor(h.barX)));
  };
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const sc = scRef.current; if (!sc) return;
      const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left;
      const at = (x + sc.scrollLeft) / ppb;
      const n = clamp(ppb * Math.pow(1.0018, -e.deltaY), 14, 420);
      setPpb(n);
      requestAnimationFrame(() => { if (scRef.current) scRef.current.scrollLeft = at * n - x; });
    }
  };
  // ctrl + molette : empêcher le zoom de la page (écouteur non passif)
  useEffect(() => {
    const cv = cvRef.current; if (!cv) return;
    const f = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); };
    cv.addEventListener("wheel", f, { passive: false });
    return () => cv.removeEventListener("wheel", f);
  }, []);
  const onKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const mod = e.metaKey || e.ctrlKey;
    if ((e.key === "Delete" || e.key === "Backspace") && selP.size) { e.preventDefault(); e.stopPropagation(); deleteSel(); }
    else if (mod && (e.key === "d" || e.key === "D")) { e.preventDefault(); e.stopPropagation(); duplicateSel(); }
    else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && selP.size) {
      e.preventDefault(); e.stopPropagation();
      commitMove({ k: "move", ids: [...selP], cx0: 0, cy0: 0, px: 0, py: 0, dBar: e.key === "ArrowLeft" ? -1 : 1, dRow: 0, copy: false, moved: true, touch: false });
    } else if (e.key === "Enter" && selP.size) { e.preventDefault(); e.stopPropagation(); editSel(); }
    else if (e.key === "Escape" && selP.size) { e.stopPropagation(); setSelP(new Set()); }
  };

  // ---------------------------------------------------------------- en-têtes : réordonner
  const onGripDown = (e: RPE<HTMLButtonElement>, id: string) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    reorder.current = { id, y0: e.clientY, to: P.tracks.findIndex((t) => t.id === id) };
  };
  const onGripMove = (e: RPE<HTMLButtonElement>) => {
    const r = reorder.current; if (!r) return;
    const from = P.tracks.findIndex((t) => t.id === r.id);
    const to = clamp(from + Math.round((e.clientY - r.y0) / TH), 0, P.tracks.length - 1);
    if (to !== r.to) { r.to = to; setReoTo(to); }
  };
  const onGripUp = () => {
    const r = reorder.current; reorder.current = null; setReoTo(null);
    if (!r) return;
    moveTrack(r.id, r.to);
  };
  const moveTrack = (id: string, to: number) => api.update((p0) => {
    const from = p0.tracks.findIndex((t) => t.id === id); if (from < 0 || from === to) return p0;
    const ts = p0.tracks.slice(); const [t] = ts.splice(from, 1); ts.splice(to, 0, t!);
    return { ...p0, tracks: ts };
  });
  const dupTrack = (t: Track) => api.update((p0) => {
    const map = new Map<string, string>();
    const clips = t.clips.map((c) => { const id = uid("c"); map.set(c.id, id); return { ...c, id, notes: c.notes.map((n) => ({ ...n })) }; });
    const nt: Track = { ...t, id: uid("t"), name: `${t.name} (copie)`.slice(0, 40), color: nextColor(p0), clips, arr: t.arr.map((p) => ({ ...p, id: uid("p"), clip: map.get(p.clip)! })), fx: t.fx.map((f) => ({ ...f, id: uid("f"), p: { ...f.p } })), solo: false, arm: false };
    const i = p0.tracks.findIndex((x) => x.id === t.id);
    const ts = p0.tracks.slice(); ts.splice(i + 1, 0, nt);
    return { ...p0, tracks: ts };
  });
  const delTrack = (t: Track) => {
    if (P.tracks.length <= 1) { api.toast("Le projet garde au moins une piste."); return; }
    api.update((p0) => ({ ...p0, tracks: p0.tracks.filter((x) => x.id !== t.id) }));
    api.toast(`Piste « ${t.name} » supprimée (Ctrl/Cmd + Z pour annuler).`);
  };
  const toggleMute = (t: Track) => api.editTrack(t.id, (x) => ({ ...x, mute: !x.mute }));
  const toggleSolo = (t: Track) => api.editTrack(t.id, (x) => ({ ...x, solo: !x.solo }));
  const toggleArm = (t: Track) => api.update((p0) => ({ ...p0, tracks: p0.tracks.map((x) => (x.id === t.id ? { ...x, arm: !x.arm } : x)) }));
  const openMenu = (t: Track) => { optRef.current = optRefs.current.get(t.id) ?? null; setMenu(menu === `t:${t.id}` ? "" : `t:${t.id}`); };
  const presetLabel = (t: Track) => INSTS[t.inst.kind].presets.find((p) => p.id === t.inst.preset)?.label ?? "réglage libre";

  /** Feuille de réglages d'une piste (menu « … » ; sur écran étroit, tap sur l'en-tête : tout y est). */
  const trackMenu = (t: Track, i: number) => (
    <Pop open={menu === `t:${t.id}`} onClose={() => setMenu("")} label={`Réglages de la piste ${t.name}`} className={`s34-menu s34-menu-t${compact ? " is-c" : ""}`} anchorRef={optRef}>
      {compact ? (
        <>
          <p className="s34-menu-h">{t.name}</p>
          <div className="s34-menu-ms" role="group" aria-label="État de la piste">
            <button type="button" className="s34-ms is-m" aria-pressed={t.mute} onClick={() => toggleMute(t)}><b>M</b><small>Muet</small></button>
            <button type="button" className="s34-ms is-s" aria-pressed={t.solo} onClick={() => toggleSolo(t)}><b>S</b><small>Solo</small></button>
            <button type="button" className="s34-ms is-r" aria-pressed={t.arm} onClick={() => toggleArm(t)}><Icon name="rec" size={12} /><small>Armer</small></button>
          </div>
          <button type="button" className="s34-mi" onClick={() => { setMenu(""); api.select(t.id); api.setTab("inst"); }}><b>Instrument</b><small>{INSTS[t.inst.kind].label} · {presetLabel(t)}</small></button>
          <button type="button" className="s34-mi" onClick={() => { setMenu(""); api.select(t.id); api.setFxTarget(`t:${t.id}`); api.setTab("fx"); }}><b>Effets de la piste</b><small>{t.fx.length ? `${t.fx.length} effet${t.fx.length > 1 ? "s" : ""}` : "aucun effet"}</small></button>
          {/* le champ vient après les boutons : le menu donne le focus au premier contrôle, sans ouvrir le clavier du téléphone */}
          <label className="s34-menu-name"><span className="s34-gk">Nom de la piste</span>
            <input key={t.name} defaultValue={t.name} maxLength={40} aria-label="Nom de la piste"
              onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v && v !== t.name) api.editTrack(t.id, (x) => ({ ...x, name: v })); }}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
        </>
      ) : <p className="s34-menu-h">{t.name}</p>}
      <div className="s34-swatches" role="group" aria-label="Couleur">
        {PALETTE.map((c, k) => <button key={c} type="button" className="s34-sw" style={{ background: c }} aria-label={`Couleur ${k + 1}`} aria-pressed={t.color === k} onClick={() => api.editTrack(t.id, (x) => ({ ...x, color: k }))} />)}
      </div>
      {compact ? null : <button type="button" className="s34-mi" onClick={() => { setMenu(""); setRenaming(t.id); }}><b>Renommer</b></button>}
      <button type="button" className="s34-mi" onClick={() => { setMenu(""); dupTrack(t); }}><b>Dupliquer la piste</b></button>
      <div className={compact ? "s34-menu-row" : "s34-menu-col"}>
        <button type="button" className="s34-mi" disabled={i === 0} onClick={() => { moveTrack(t.id, i - 1); }}><b>{compact ? "↑ Monter" : "Monter"}</b></button>
        <button type="button" className="s34-mi" disabled={i === P.tracks.length - 1} onClick={() => { moveTrack(t.id, i + 1); }}><b>{compact ? "↓ Descendre" : "Descendre"}</b></button>
      </div>
      <button type="button" className="s34-mi is-danger" onClick={() => { setMenu(""); delTrack(t); }}><b>Supprimer la piste</b></button>
    </Pop>
  );

  const selPlaces = selectedPlaces();
  const headers = useMemo(() => P.tracks, [P.tracks]);
  const first = selPlaces[0], firstClip = first ? findClip(first.t, first.p.clip) : undefined;
  return (
    <div className={`s34-arr${compact ? " is-c" : ""}`} style={{ "--hw": `${HW}px`, "--th": `${TH}px`, "--rh": `${RH}px`, height } as CSSProperties}>
      <div className="s34-arr-tools" role="toolbar" aria-label="Outils du morceau">
        <button ref={addRef} type="button" className="s34-b is-acc" aria-haspopup="menu" aria-expanded={menu === "add"} onClick={() => setMenu(menu === "add" ? "" : "add")} title="Ajouter une piste">
          <Icon name="plus" /> Piste
        </button>
        <IconBtn icon="new" label="Nouveau clip d'une mesure sur la piste choisie, au curseur" onClick={() => { const t = P.tracks.find((x) => x.id === sel); if (t) createClipAt(t, Math.floor(cursor / bar)); }}>{compact ? <span className="s34-arr-clipl">Clip</span> : "Clip"}</IconBtn>
        {compact ? <span className="s34-arr-sp" /> : (
          <>
            <IconBtn icon="dup" label="Dupliquer les clips choisis à la suite" kbd="Ctrl/Cmd + D" onClick={duplicateSel} disabled={!selP.size} />
            <IconBtn icon="copy" label="Rendre unique (copie indépendante du clip)" onClick={makeUnique} disabled={selPlaces.length !== 1} />
            <IconBtn icon="trash" label="Supprimer les clips choisis" kbd="Suppr" onClick={deleteSel} disabled={!selP.size} />
            <IconBtn icon="loop" label="Boucler sur les clips choisis" onClick={loopToSel} disabled={!selP.size} />
            <span className="s34-tsep" />
          </>
        )}
        <IconBtn icon="zout" label="Dézoomer" onClick={() => zoomBy(1 / 1.35)} />
        <IconBtn icon="zin" label="Zoomer" onClick={() => zoomBy(1.35)} />
        <IconBtn icon="fit" label="Tout voir (le morceau dans la largeur)" onClick={fitAll} />
        <IconBtn icon="follow" label="Suivre la tête de lecture" on={follow} onClick={() => setFollow((f) => !f)} />
        <span className="s34-arr-hint">{compact ? "" : "Double-clic : ouvrir ou créer un clip · glisser : déplacer (Alt : copier) · bord droit : répéter · règle : départ et boucle"}</span>
        <Pop open={menu === "add"} onClose={() => setMenu("")} label="Ajouter une piste" className="s34-menu" anchorRef={addRef}>
          <p className="s34-menu-h">Ajouter une piste</p>
          {INST_ORDER.map((k) => (
            <button key={k} type="button" className="s34-mi" onClick={() => {
              setMenu("");
              const { p, track } = addTrackTo(api.proj(), k);
              api.update(() => p);
              api.select(track.id); api.openClip(track.id, track.clips[0]!.id, false); api.setTab("inst");
            }}>
              <b>{INSTS[k].label}</b><small>{INSTS[k].desc}</small>
            </button>
          ))}
        </Pop>
      </div>
      <div className="s34-arr-body">
        <div className="s34-arr-side">
          <div className="s34-arr-corner"><span className="s34-gk">{compact ? "Pistes" : `Pistes · ${P.tracks.length}`}</span></div>
          <div className="s34-arr-heads" onWheel={(e) => { if (scRef.current) scRef.current.scrollTop += e.deltaY; }}>
            <div ref={headRef} className="s34-arr-hin">
              {headers.map((t, i) => {
                const col = trackColor(t), isSel = t.id === sel;
                if (compact) return (
                  <div key={t.id} className={`s34-th is-c${isSel ? " is-sel" : ""}${t.mute ? " is-mute" : ""}`} style={{ "--tc": col } as CSSProperties}>
                    <button type="button" ref={(el) => { optRefs.current.set(t.id, el); }} className="s34-thc" aria-haspopup="menu" aria-expanded={menu === `t:${t.id}`}
                      aria-label={`Piste ${t.name}${t.mute ? ", muette" : ""}${t.solo ? ", en solo" : ""}${t.arm ? ", armée" : ""} : réglages`}
                      onClick={() => { api.select(t.id); openMenu(t); }}>
                      <span className="s34-thc-n">{t.name}</span>
                      <span className="s34-thc-st" aria-hidden="true">
                        {t.mute ? <b className="is-m">M</b> : null}{t.solo ? <b className="is-s">S</b> : null}{t.arm ? <b className="is-r">●</b> : null}
                        {!t.mute && !t.solo && !t.arm ? <Icon name="dots" size={14} /> : null}
                      </span>
                      <i className="s34-th-lv" aria-hidden="true"><i data-lv={t.id} /></i>
                    </button>
                    {trackMenu(t, i)}
                  </div>
                );
                return (
                  <div key={t.id} className={`s34-th${isSel ? " is-sel" : ""}${reoTo === i && reorder.current?.id !== t.id ? " is-drop" : ""}${reorder.current?.id === t.id ? " is-drag" : ""}`}
                    style={{ "--tc": col } as CSSProperties} onPointerDown={() => api.select(t.id)}>
                    <button type="button" className="s34-th-grip" aria-label={`Déplacer la piste ${t.name} (glisser)`} title="Glisser pour réordonner"
                      onPointerDown={(e) => onGripDown(e, t.id)} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}
                      onKeyDown={(e) => { if (e.key === "ArrowUp" && i > 0) { e.preventDefault(); moveTrack(t.id, i - 1); } if (e.key === "ArrowDown" && i < P.tracks.length - 1) { e.preventDefault(); moveTrack(t.id, i + 1); } }}>
                      <Icon name="grip" size={14} />
                    </button>
                    <div className="s34-th-main">
                      {renaming === t.id ? (
                        <input className="s34-th-in" autoFocus defaultValue={t.name} aria-label="Nom de la piste" maxLength={40}
                          onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v) api.editTrack(t.id, (x) => ({ ...x, name: v })); setRenaming(null); }}
                          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setRenaming(null); }} />
                      ) : (
                        <button type="button" className="s34-th-name" onDoubleClick={() => setRenaming(t.id)} onClick={() => api.select(t.id)} title="Double-clic : renommer">{t.name}</button>
                      )}
                      <button type="button" className="s34-th-inst" onClick={() => { api.select(t.id); api.setTab("inst"); }} title="Ouvrir l'instrument">
                        {INSTS[t.inst.kind].short} · {presetLabel(t)}
                      </button>
                      <i className="s34-th-lv" aria-hidden="true"><i data-lv={t.id} /></i>
                    </div>
                    <div className="s34-th-btns">
                      <button type="button" className="s34-ms is-m" aria-pressed={t.mute} title="Muet" aria-label={`Muet : ${t.name}`} onClick={() => toggleMute(t)}>M</button>
                      <button type="button" className="s34-ms is-s" aria-pressed={t.solo} title="Solo" aria-label={`Solo : ${t.name}`} onClick={() => toggleSolo(t)}>S</button>
                      <button type="button" className="s34-ms is-r" aria-pressed={t.arm} title="Armer pour l'enregistrement" aria-label={`Armer : ${t.name}`} onClick={() => toggleArm(t)}><Icon name="rec" size={12} /></button>
                      <button type="button" ref={(el) => { optRefs.current.set(t.id, el); }} className="s34-ms is-o" aria-haspopup="menu" aria-expanded={menu === `t:${t.id}`} title="Options de la piste" aria-label={`Options : ${t.name}`}
                        onClick={() => openMenu(t)}><Icon name="dots" size={14} /></button>
                    </div>
                    {trackMenu(t, i)}
                  </div>
                );
              })}
              <button type="button" className="s34-th-add" aria-label="Ajouter une piste" onClick={() => { addRef.current?.focus(); setMenu("add"); }}><Icon name="plus" size={14} /> {compact ? "Piste" : "Ajouter une piste"}</button>
            </div>
          </div>
        </div>
        <div ref={scRef} className="s34-arr-sc" onScroll={onScroll}>
          <div ref={inRef} className="s34-arr-in" style={{ width: W, height: H }}>
            <canvas ref={cvRef} className="s34-arr-cv" tabIndex={0} aria-label={`Morceau : ${P.tracks.length} pistes, ${bars} mesures. Suppr : effacer les clips choisis, Ctrl ou Cmd + D : dupliquer, flèches : déplacer d'une mesure, Entrée : éditer.`}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDbl} onWheel={onWheel} onKeyDown={onKey}
              onContextMenu={(e) => e.preventDefault()} />
            <div ref={phRef} className="s34-ph" aria-hidden="true" />
          </div>
        </div>
      </div>
      {compact ? (
        first ? (
          <div className="s34-arr-act" role="toolbar" aria-label="Clip choisi">
            <span className="s34-arr-act-n" style={{ "--tc": trackColor(first.t) } as CSSProperties}><i />{firstClip?.name ?? ""}{selPlaces.length > 1 ? ` + ${selPlaces.length - 1}` : ""}</span>
            <button type="button" className="s34-b is-acc" onClick={editSel} title="Ouvrir dans l'éditeur (ou double tap sur le clip)"><Icon name="pencil" size={16} />Éditer</button>
            <IconBtn icon="dup" label="Dupliquer à la suite" onClick={duplicateSel} />
            <IconBtn icon="copy" label="Rendre unique (copie indépendante du clip)" onClick={makeUnique} disabled={selPlaces.length !== 1} />
            <IconBtn icon="loop" label="Boucler dessus" onClick={loopToSel} />
            <IconBtn icon="trash" label="Supprimer" onClick={deleteSel} danger />
            <IconBtn icon="close" label="Désélectionner" onClick={() => setSelP(new Set())} />
          </div>
        ) : (
          <p className="s34-arr-tip">Clip : <b>toucher</b> pour choisir · <b>deux fois</b> pour éditer · <b>appui long</b> pour déplacer. <b>Pincer</b> : zoomer.</p>
        )
      ) : null}
    </div>
  );
}


/** Retire les clips qui ne sont plus placés nulle part (sauf le dernier ouvert, gardé par l'appelant). */
export function pruneClips(t: Track): Track {
  const used = new Set(t.arr.map((p) => p.clip));
  return { ...t, clips: t.clips.filter((c) => used.has(c.id) || !c.notes.length ? used.has(c.id) : true) };
}
export function hexA(hex: string, a: number) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}
