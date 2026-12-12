// S34 — commandes de console : potentiomètre rotatif, fader vertical, afficheur réglable, vu-mètre.
// Toutes sont des « slider » ARIA : glisser (souris, doigt, stylet), flèches, Page ↑/↓, Origine/Fin,
// double-clic = valeur par défaut. Les styles vivent dans la feuille scopée `.s34` du composant.
import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

type Map01 = { to: (v: number) => number; from: (p: number) => number };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const linMap = (min: number, max: number): Map01 => ({ to: (v) => (v - min) / (max - min), from: (p) => min + p * (max - min) });
const logMap = (min: number, max: number): Map01 => ({ to: (v) => Math.log(v / min) / Math.log(max / min), from: (p) => min * Math.pow(max / min, p) });

/** Échelle de fader « console » : plus de course autour de 0 dB qu'en bas. */
const FT: [number, number][] = [[-48, 0], [-36, 0.1], [-24, 0.24], [-18, 0.34], [-12, 0.46], [-6, 0.62], [0, 0.8], [6, 1]];
function ftPos(db: number) {
  if (db <= FT[0]![0]) return 0;
  for (let i = 1; i < FT.length; i++) {
    const [d1, p1] = FT[i]!, [d0, p0] = FT[i - 1]!;
    if (db <= d1) return p0 + ((db - d0) / (d1 - d0)) * (p1 - p0);
  }
  return 1;
}
function ftDb(p: number) {
  if (p <= 0) return FT[0]![0];
  for (let i = 1; i < FT.length; i++) {
    const [d1, p1] = FT[i]!, [d0, p0] = FT[i - 1]!;
    if (p <= p1) return d0 + ((p - p0) / (p1 - p0)) * (d1 - d0);
  }
  return FT[FT.length - 1]![0];
}
/** Position normalisée (0 en bas, 1 en haut) d'un niveau en dB sur une échelle [min, max]. */
export const dbPos = (db: number, min = -48, max = 6) => {
  if (!Number.isFinite(db)) return 0;
  const a = ftPos(min), b = ftPos(max);
  return clamp((ftPos(clamp(db, min, max)) - a) / (b - a), 0, 1);
};
const faderMap = (min: number, max: number): Map01 => ({
  to: (v) => dbPos(v, min, max),
  from: (p) => ftDb(ftPos(min) + p * (ftPos(max) - ftPos(min))),
});

/** Logique commune de glissement et de clavier. */
function useSlider(opts: {
  value: number; map: Map01; step: number; def: number; onChange: (v: number) => void; onCommit?: () => void;
  vertical?: boolean; px?: number; min: number; max: number;
}) {
  const drag = useRef<{ id: number; x: number; y: number; p: number } | null>(null);
  const o = useRef(opts); o.current = opts;
  const snap = (v: number) => {
    const { step, min, max } = o.current;
    const s = step > 0 ? Math.round(v / step) * step : v;
    return clamp(Number(s.toFixed(6)), min, max);
  };
  const setP = (p: number) => { const { map, onChange, value } = o.current; const v = snap(map.from(clamp(p, 0, 1))); if (v !== value) onChange(v); };
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    e.currentTarget.focus({ preventScroll: true });
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, p: o.current.map.to(o.current.value) };
    e.preventDefault();
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const px = (o.current.px ?? 150) * (e.shiftKey ? 4 : 1);
    const delta = o.current.vertical ? (d.y - e.clientY) / px : (d.y - e.clientY + (e.clientX - d.x)) / px;
    setP(d.p + delta);
  };
  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    if (drag.current?.id === e.pointerId) { drag.current = null; o.current.onCommit?.(); }
  };
  const onDoubleClick = () => { const { def, onChange } = o.current; onChange(def); };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const { value, step, map, min, max, onChange } = o.current;
    const fine = step > 0 ? step : 0.01;
    let v: number | null = null;
    const byPos = (dp: number) => snap(map.from(clamp(map.to(value) + dp, 0, 1)));
    const nudge = (k: number) => {
      const lin = snap(value + k * fine);
      return lin === value ? byPos(k * 0.01) : lin;
    };
    switch (e.key) {
      case "ArrowUp": case "ArrowRight": v = nudge(e.shiftKey ? 5 : 1); break;
      case "ArrowDown": case "ArrowLeft": v = nudge(e.shiftKey ? -5 : -1); break;
      case "PageUp": v = byPos(0.1); break;
      case "PageDown": v = byPos(-0.1); break;
      case "Home": v = min; break;
      case "End": v = max; break;
      default: return;
    }
    e.preventDefault(); e.stopPropagation();
    if (v !== null && v !== value) onChange(v);
  };
  return { props: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick, onKeyDown }, setP };
}

const arcPt = (cx: number, cy: number, r: number, p: number) => {
  const a = (-135 + 270 * p) * (Math.PI / 180);
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
};
const arc = (cx: number, cy: number, r: number, p0: number, p1: number) => {
  if (p1 < p0) [p0, p1] = [p1, p0];
  const [x0, y0] = arcPt(cx, cy, r, p0), [x1, y1] = arcPt(cx, cy, r, p1);
  const large = (p1 - p0) * 270 > 180 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

/** Potentiomètre rotatif (270°). `bipolar` : l'arc part du centre (panoramique, filtre). */
export function Knob({ label, value, min, max, def, step = 0, onChange, onCommit, format, color, bipolar, log, title }: {
  label: string; value: number; min: number; max: number; def: number; step?: number;
  onChange: (v: number) => void; onCommit?: () => void; format: (v: number) => string;
  color?: string; bipolar?: boolean; log?: boolean; title?: string;
}) {
  const map = log ? logMap(min, max) : linMap(min, max);
  const h = useSlider({ value, map, step, def, onChange, onCommit, min, max, px: 140 });
  const p = clamp(map.to(value), 0, 1), p0 = bipolar ? 0.5 : 0;
  const shown = format(value);
  const [px, py] = arcPt(22, 22, 12.5, p);
  const [qx, qy] = arcPt(22, 22, 6, p);
  return (
    <div className="s34k" style={color ? ({ "--kc": color } as CSSProperties) : undefined} title={title}>
      <div className="s34k-dial" role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(3))} aria-valuetext={shown} {...h.props}>
        <svg viewBox="0 0 44 44" aria-hidden="true">
          <circle cx="22" cy="22" r="13.5" className="s34k-cap" />
          <path d={arc(22, 22, 18, 0, 1)} className="s34k-track" />
          {Math.abs(p - p0) > 0.004 ? <path d={arc(22, 22, 18, p0, p)} className="s34k-val" /> : null}
          <line x1={qx} y1={qy} x2={px} y2={py} className="s34k-ptr" />
        </svg>
      </div>
      <span className="s34k-l">{label}</span>
      <span className="s34k-v">{shown}</span>
    </div>
  );
}

/** Afficheur réglable (tempo, swing) : on glisse verticalement ou on utilise les flèches. */
export function DragValue({ label, value, min, max, def, step = 1, onChange, format, unit, pre, post }: {
  label: string; value: number; min: number; max: number; def: number; step?: number;
  onChange: (v: number) => void; format: (v: number) => string; unit?: string; pre?: ReactNode; post?: ReactNode;
}) {
  const h = useSlider({ value, map: linMap(min, max), step, def, onChange, min, max, vertical: true, px: 260 });
  const shown = format(value);
  return (
    <div className="s34-dv">
      <span className="s34-dv-k" aria-hidden="true">{label}</span>
      <div className="s34-dv-row">
        {pre}
        <div className="s34-dv-val" role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max}
          aria-valuenow={value} aria-valuetext={`${shown}${unit ? ` ${unit}` : ""}`} title="Glisser vers le haut ou le bas, ou flèches du clavier ; double-clic : valeur d'origine" {...h.props}>
          <b>{shown}</b>{unit ? <small>{unit}</small> : null}
        </div>
        {post}
      </div>
    </div>
  );
}

/** Fader vertical en dB, échelle de console. */
export function Fader({ label, value, min = -48, max = 6, def = 0, onChange, onCommit, color, children }: {
  label: string; value: number; min?: number; max?: number; def?: number;
  onChange: (v: number) => void; onCommit?: () => void; color?: string; children?: ReactNode;
}) {
  const map = faderMap(min, max);
  const h = useSlider({ value, map, step: 0.5, def, onChange, onCommit, min, max, vertical: true, px: 150 });
  const trackRef = useRef<HTMLDivElement | null>(null);
  const p = map.to(value);
  const shown = value <= min + 0.01 ? "−∞" : `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1).replace(".", ",")}`;
  const ticks = [6, 0, -6, -12, -24, -48].filter((d) => d <= max && d >= min);
  const onDown = (e: PointerEvent<HTMLElement>) => {
    // clic sur le rail hors du bouton : le fader saute à la position visée, puis suit le glissement
    const cap = (e.target as HTMLElement).closest(".s34f-cap");
    if (!cap && trackRef.current) {
      const r = trackRef.current.getBoundingClientRect();
      h.setP(1 - (e.clientY - r.top) / r.height);
    }
    h.props.onPointerDown(e);
  };
  return (
    <div className="s34f" style={color ? ({ "--kc": color } as CSSProperties) : undefined}>
      <div className="s34f-body">
        <div className="s34f-scale" aria-hidden="true">
          {ticks.map((d) => <span key={d} style={{ bottom: `${dbPos(d, min, max) * 100}%` }}>{d > 0 ? `+${d}` : d === 0 ? "0" : `−${-d}`}</span>)}
        </div>
        <div className="s34f-rail" ref={trackRef} role="slider" tabIndex={0} aria-label={label} aria-orientation="vertical"
          aria-valuemin={min} aria-valuemax={max} aria-valuenow={Number(value.toFixed(1))} aria-valuetext={`${shown} dB`}
          {...h.props} onPointerDown={onDown}>
          <i className="s34f-groove" />
          <i className="s34f-cap" style={{ bottom: `calc(${p} * (100% - 22px))` }} />
        </div>
        {children}
      </div>
      <span className="s34f-v">{shown}<small> dB</small></span>
    </div>
  );
}

/** Vu-mètre vertical piloté hors React : le parent écrit dans les refs (clip-path, transform). */
export function MeterBar({ refs, k, gr }: { refs: React.MutableRefObject<Record<string, HTMLElement | null>>; k: string; gr?: boolean }) {
  return (
    <div className="s34m" aria-hidden="true">
      <i className="s34m-bar" ref={(el) => { refs.current[`${k}b`] = el; }} />
      <i className="s34m-pk" ref={(el) => { refs.current[`${k}p`] = el; }} />
      {gr ? <i className="s34m-gr" ref={(el) => { refs.current[`${k}g`] = el; }} /> : null}
    </div>
  );
}
