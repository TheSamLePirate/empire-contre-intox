// S34 — petites pièces d'interface partagées : icônes, boutons, choix segmentés, potards décrits par
// un descripteur de paramètre (PD), groupes de réglages, « ticker » (une seule boucle d'animation
// pour tout le studio, sans setState par image) et canvas collé à la fenêtre d'un défilement.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Knob } from "./s34-controls";
import type { PD } from "./s34-inst";
import type { Engine, Transport } from "./s34-engine";

// ------------------------------------------------------------------ icônes (traits, 20 × 20)
const PATHS: Record<string, ReactNode> = {
  play: <path d="M6 4l10 6-10 6z" fill="currentColor" stroke="none" />,
  pause: <path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" fill="currentColor" stroke="none" />,
  stop: <rect x="5" y="5" width="10" height="10" fill="currentColor" stroke="none" />,
  rec: <circle cx="10" cy="10" r="5.5" fill="currentColor" stroke="none" />,
  home: <path d="M5 4v12M16 4l-8 6 8 6z" fill="currentColor" />,
  loop: <path d="M4 8a4 4 0 0 1 4-4h7l-2.5-2.5M16 12a4 4 0 0 1-4 4H5l2.5 2.5" />,
  metro: <path d="M7 17h6l-2-13H9zM10 12l5-7" />,
  undo: <path d="M7 5L3 9l4 4M3 9h9a5 5 0 0 1 0 10h-3" />,
  redo: <path d="M13 5l4 4-4 4M17 9H8a5 5 0 0 0 0 10h3" />,
  plus: <path d="M10 4v12M4 10h12" />,
  minus: <path d="M4 10h12" />,
  trash: <path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11" />,
  copy: <path d="M7 7h9v9H7zM4 13V4h9" />,
  dup: <path d="M3 5h8v8H3zM9 9h8v8H9z" />,
  kbd: <path d="M2 6h16v9H2zM5 9h1M8 9h1M11 9h1M14 9h1M6 12h8" />,
  help: <path d="M7.5 7.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5V12M10 15v.5" />,
  save: <path d="M4 3h10l3 3v11H4zM7 3v5h6V3M7 17v-5h7v5" />,
  open: <path d="M3 6h5l2 2h7v8H3zM3 6v10" />,
  export: <path d="M10 3v10M6 9l4 4 4-4M4 15v2h12v-2" />,
  file: <path d="M5 3h7l3 3v11H5zM12 3v3h3" />,
  pencil: <path d="M4 16l1-4 8-8 3 3-8 8zM12 5l3 3" />,
  select: <path d="M4 4l5 12 2-5 5-2z" />,
  zin: <path d="M8.5 3.5a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM12 12l5 5M6.5 8.5h4M8.5 6.5v4" />,
  zout: <path d="M8.5 3.5a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM12 12l5 5M6.5 8.5h4" />,
  follow: <path d="M3 10h9M9 6l4 4-4 4M16 4v12" />,
  fit: <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4M7 10h6" />,
  midi: <path d="M10 3a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM7 8.5h.1M13 8.5h.1M6 11h.1M14 11h.1M10 7h.1" />,
  power: <path d="M10 3v6M6 5.5a6 6 0 1 0 8 0" />,
  menu: <path d="M4 6h12M4 10h12M4 14h12" />,
  dots: <path d="M5 10h.1M10 10h.1M15 10h.1" strokeWidth="2.6" />,
  grip: <path d="M8 5h.1M12 5h.1M8 10h.1M12 10h.1M8 15h.1M12 15h.1" strokeWidth="2.2" />,
  left: <path d="M12 4l-6 6 6 6" />,
  right: <path d="M8 4l6 6-6 6" />,
  up: <path d="M4 12l6-6 6 6" />,
  down: <path d="M4 8l6 6 6-6" />,
  close: <path d="M5 5l10 10M15 5L5 15" />,
  quant: <path d="M3 16h14M5 16V9M10 16V5M15 16v-6M3 5h14" />,
  mic: <path d="M10 2a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3zM5 9a5 5 0 0 0 10 0M10 14v4M7 18h6" />,
  wave: <path d="M2 10h2l2-6 3 12 3-10 2 6 2-2h2" />,
  sliders: <path d="M5 3v14M10 3v14M15 3v14M3 12h4M8 7h4M13 10h4" />,
  mixer: <path d="M4 3v14M10 3v14M16 3v14M2 12h4M8 6h4M14 10h4" />,
  fx: <path d="M3 14c3 0 3-8 7-8s4 8 7 8" />,
  inst: <path d="M3 4h14v12H3zM7 4v7M13 4v7M10 11v5M5.5 11h3M11.5 11h3" />,
  edit: <path d="M3 5h5v3H3zM9 9h6v3H9zM5 13h7v3H5z" />,
  song: <path d="M3 4h6v4H3zM10 4h7v4h-7zM3 12h9v4H3zM13 12h4v4h-4z" />,
  master: <path d="M3 17V11M7 17V6M11 17V9M15 17V3" />,
  new: <path d="M5 3h7l3 3v11H5zM10 8v6M7 11h6" />,
  arm: <circle cx="10" cy="10" r="4.5" />,
  headphones: <path d="M4 13v-2a6 6 0 0 1 12 0v2M4 13h3v4H4zM13 13h3v4h-3z" />,
  split: <path d="M4 4v12M10 4v12M16 4v12" />,
  glue: <path d="M3 10h14M10 4v12" />,
  sustain: <path d="M4 15h12M6 15V8l4-3 4 3v7" />,
};
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg className="s34-ic" viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name] ?? null}
    </svg>
  );
}

/** Bouton d'icône avec infobulle (et nom accessible). */
export function IconBtn({ icon, label, onClick, on, disabled, kbd, className, size, children, danger }: {
  icon?: string; label: string; onClick: () => void; on?: boolean; disabled?: boolean; kbd?: string; className?: string; size?: number; children?: ReactNode; danger?: boolean;
}) {
  const title = kbd ? `${label} (${kbd})` : label;
  return (
    <button type="button" className={`s34-b${children ? "" : " is-ic"}${className ? ` ${className}` : ""}${danger ? " is-danger" : ""}`}
      aria-label={children ? undefined : label} title={title} aria-pressed={on === undefined ? undefined : on} disabled={disabled} onClick={onClick}>
      {icon ? <Icon name={icon} size={size ?? 18} /> : null}{children}
    </button>
  );
}

/** Choix segmenté compact (boutons radio). */
export function Seg<T extends string | number>({ label, value, options, onChange, hideLabel, className }: {
  label: string; value: T; options: readonly { v: T; l: ReactNode; t?: string }[]; onChange: (v: T) => void; hideLabel?: boolean; className?: string;
}) {
  return (
    <div className={`s34-segw${className ? ` ${className}` : ""}`}>
      {hideLabel ? null : <span className="s34-gk">{label}</span>}
      <div className="s34-seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={String(o.v)} type="button" role="radio" aria-checked={o.v === value} className={`s34-b${o.v === value ? " is-on" : ""}`}
            title={o.t} onClick={() => onChange(o.v)}>{o.l}</button>
        ))}
      </div>
    </div>
  );
}

/** Liste déroulante native, stylée. */
export function Sel<T extends string | number>({ label, value, options, onChange, hideLabel, title }: {
  label: string; value: T; options: readonly { v: T; l: string }[]; onChange: (v: T) => void; hideLabel?: boolean; title?: string;
}) {
  return (
    <label className="s34-sel" title={title}>
      {hideLabel ? <span className="s34-sr">{label}</span> : <span className="s34-gk">{label}</span>}
      <select value={String(value)} onChange={(e) => {
        const o = options.find((x) => String(x.v) === e.currentTarget.value);
        if (o) onChange(o.v);
      }}>
        {options.map((o) => <option key={String(o.v)} value={String(o.v)}>{o.l}</option>)}
      </select>
    </label>
  );
}

const defFmt = (d: PD) => (v: number) => (d.step && d.step >= 1 ? String(Math.round(v)) : v.toFixed(2).replace(".", ","));
/** Réglage décrit par un PD : potentiomètre, ou choix segmenté/liste pour une énumération. */
export function PCtl({ d, value, onChange, color }: { d: PD; value: number; onChange: (v: number) => void; color?: string }) {
  if (d.opts) {
    const opts = d.opts.map((l, i) => ({ v: d.min + i, l }));
    const long = d.opts.length > 5 || d.opts.some((o) => o.length > 9);
    return long
      ? <div className="s34-pc"><Sel label={d.label} hideLabel={d.label === d.g} value={Math.round(value)} options={opts} onChange={onChange} title={d.hint} /></div>
      : <div className="s34-pc" title={d.hint}><Seg label={d.label} hideLabel={d.label === d.g} value={Math.round(value)} options={opts} onChange={onChange} /></div>;
  }
  const fmt = d.fmt ?? defFmt(d);
  return <Knob label={d.label} value={value} min={d.min} max={d.max} def={d.def} step={d.step ?? 0} log={d.log} bipolar={d.bipolar}
    format={fmt} onChange={onChange} color={color} title={d.hint ? `${d.hint}. Double-clic : valeur d'origine.` : undefined} />;
}

/** Réglages groupés (un cadre par groupe « g »), dans l'ordre des descripteurs. */
export function ParamGroups({ params, values, onChange, color, only, className }: {
  params: PD[]; values: Record<string, number>; onChange: (id: string, v: number) => void; color?: string; only?: (g: string) => boolean; className?: string;
}) {
  const groups: { g: string; ps: PD[] }[] = [];
  for (const d of params) {
    if (only && !only(d.g)) continue;
    let gr = groups.find((x) => x.g === d.g);
    if (!gr) { gr = { g: d.g, ps: [] }; groups.push(gr); }
    gr.ps.push(d);
  }
  return (
    <div className={`s34-pgs${className ? ` ${className}` : ""}`}>
      {groups.map((gr) => (
        <fieldset key={gr.g} className="s34-pg">
          <legend>{gr.g}</legend>
          <div className="s34-pg-b">
            {gr.ps.map((d) => <PCtl key={d.id} d={d} value={values[d.id] ?? d.def} color={color} onChange={(v) => onChange(d.id, v)} />)}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ ticker : une boucle d'animation pour tout le studio
export type TickInfo = {
  now: number; eng: Engine | null; tr: Transport | null;
  /** Position entendue (ticks du morceau) ; null à l'arrêt. Négative pendant le décompte. */
  pos: number | null;
  playing: boolean;
  /** Niveaux par tranche (crête et RMS linéaires, gauche/droite) : « t:<id> », « r0 », « r1 », « m ». */
  lv: Map<string, Lv>;
};
export type Lv = { l: number; r: number; rl: number; rr: number };
type TickFn = (i: TickInfo) => void;
export const TickCtx = createContext<{ add: (fn: TickFn) => () => void } | null>(null);
export function useTick(fn: TickFn) {
  const ref = useRef(fn); ref.current = fn;
  const ctx = useContext(TickCtx);
  useEffect(() => ctx?.add((i) => ref.current(i)), [ctx]);
}

/** Taille (pixels CSS) de la zone visible d'un élément défilant, suivie par ResizeObserver. */
export function useBox(ref: React.RefObject<HTMLElement | null>) {
  const [b, setB] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const apply = () => { const w = el.clientWidth, h = el.clientHeight; setB((o) => (o.w === w && o.h === h ? o : { w, h })); };
    apply();
    const ro = new ResizeObserver(apply); ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return b;
}
/** Prépare un canvas à une taille CSS donnée (DPR plafonné à 2) et renvoie son contexte mis à l'échelle. */
export function fitCanvas(cv: HTMLCanvasElement | null, w: number, h: number): CanvasRenderingContext2D | null {
  if (!cv || w < 2 || h < 2) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  const sw = `${w}px`, sh = `${h}px`;
  if (cv.style.width !== sw) cv.style.width = sw;
  if (cv.style.height !== sh) cv.style.height = sh;
  const g = cv.getContext("2d");
  g?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return g;
}
/** Canvas qui remplit son conteneur (redessiné sur changement de taille ou de dépendances). */
export function AutoCanvas({ draw, deps, className, label, style, onPointerDown, onPointerMove, onPointerUp, onWheel, tabIndex, onKeyDown, canvasRef }: {
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void; deps: unknown[]; className?: string; label: string; style?: CSSProperties;
  onPointerDown?: React.PointerEventHandler<HTMLCanvasElement>; onPointerMove?: React.PointerEventHandler<HTMLCanvasElement>; onPointerUp?: React.PointerEventHandler<HTMLCanvasElement>;
  onWheel?: React.WheelEventHandler<HTMLCanvasElement>; tabIndex?: number; onKeyDown?: React.KeyboardEventHandler<HTMLCanvasElement>;
  canvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
}) {
  const wrap = useRef<HTMLDivElement | null>(null), cv = useRef<HTMLCanvasElement | null>(null);
  const box = useBox(wrap);
  const drawRef = useRef(draw); drawRef.current = draw;
  useEffect(() => {
    const g = fitCanvas(cv.current, box.w, box.h);
    if (g) { g.clearRect(0, 0, box.w, box.h); drawRef.current(g, box.w, box.h); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box, ...deps]);
  return (
    <div ref={wrap} className={`s34-cv${className ? ` ${className}` : ""}`} style={style}>
      <canvas ref={(el) => { cv.current = el; if (canvasRef) canvasRef.current = el; }} role="img" aria-label={label} tabIndex={tabIndex}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel} onKeyDown={onKeyDown} />
    </div>
  );
}

/**
 * Fenêtre flottante (menu) : rendue dans la racine du studio (portail), placée sous son ancre,
 * gardée dans la largeur du studio ; se ferme par Échap, clic en dehors ou défilement de la page.
 */
export function Pop({ open, onClose, children, className, label, anchorRef }: {
  open: boolean; onClose: () => void; children: ReactNode; className?: string; label: string; anchorRef: React.RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ root: HTMLElement; top: number; left: number; maxH: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const a = anchorRef.current, root = a?.closest(".s34") as HTMLElement | null;
    if (!a || !root) return;
    const ra = a.getBoundingClientRect(), rr = root.getBoundingClientRect();
    const below = window.innerHeight - ra.bottom - 12;
    setPos({ root, top: ra.bottom - rr.top + 6, left: ra.left - rr.left, maxH: Math.max(220, below) });
  }, [open, anchorRef]);
  useLayoutEffect(() => {
    const el = ref.current; if (!el || !pos) return;
    const rw = pos.root.clientWidth, w = el.offsetWidth;
    const left = Math.max(6, Math.min(pos.left, rw - w - 6));
    if (Math.abs(left - pos.left) > 0.5) el.style.left = `${left}px`;
  });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchorRef.current?.contains(t)) return;
      onClose();
    };
    const id = window.setTimeout(() => window.addEventListener("pointerdown", onDown, true), 0);
    return () => { window.clearTimeout(id); window.removeEventListener("pointerdown", onDown, true); };
  }, [open, onClose, anchorRef]);
  useEffect(() => {
    if (!open || !pos) return;
    const first = ref.current?.querySelector<HTMLElement>("button:not(:disabled), [href], input, select");
    first?.focus({ preventScroll: true });
  }, [open, pos]);
  if (!open || !pos) return null;
  return createPortal(
    <div ref={ref} className={`s34-pop${className ? ` ${className}` : ""}`} role="dialog" aria-label={label} style={{ top: pos.top, left: pos.left, maxHeight: pos.maxH }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); onClose(); anchorRef.current?.focus(); } }}>
      {children}
    </div>, pos.root);
}

export const fmtDb = (v: number, d = 1) => (Number.isFinite(v) ? `${v > 0.049 ? "+" : v < -0.049 ? "−" : ""}${Math.abs(v).toFixed(d).replace(".", ",")}` : "−∞");
