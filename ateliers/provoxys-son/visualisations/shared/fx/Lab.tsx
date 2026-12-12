// Labo de formule : curseurs sur les grandeurs de la formule, résultats calculés, graphiques vivants,
// formule avec VOS valeurs, phrase de lecture, écoute éventuelle. Tout vient d'une FxSpec (types.ts).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Button, PlayButton, Legend, Note } from "../Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../hooks";
import { voice, type Part, type Voice } from "../s28-voice";
import { nsig } from "./num";
import { drawBars, drawCurve, drawHeat, TONE, type Geo } from "./chart";
import { FX_SPECS } from "./registry";
import type { FxPlot, FxSpec, FxVar, Rec, Tone } from "./types";

const DEFAULT_TONES: Tone[] = ["phos", "gold", "ember", "azur", "rose"];
/** Lettres grecques et µ : épargnées par les majuscules CSS des libellés (σ ne devient pas Σ, µ ne devient pas M). */
const keep = (s: string): ReactNode => {
  const parts = s.split(/([\u0370-\u03FF\u00B5]+)/);
  return parts.length === 1 ? s : parts.map((x, i) => (i % 2 ? <span key={i} className="fx-keep">{x}</span> : x));
};
/** Réglages gardés quand le labo est démonté puis remonté (il se démonte loin de l'écran). */
const saved = new Map<string, Rec>();
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function clampVar(d: FxVar, x: number): number {
  let y = clamp(x, d.min, d.max);
  if (d.step && d.step > 0 && !d.log) y = clamp(Math.round((y - d.min) / d.step) * d.step + d.min, d.min, d.max);
  return +y.toPrecision(12);
}

function PlotView({ plot, v, vars, onSet, label, defAr }: { plot: FxPlot; v: Rec; vars: FxVar[]; onSet: (k: string, x: number) => void; label: string; defAr: number }) {
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const geoRef = useRef<Geo | null>(null);
  const vRef = useRef(v); vRef.current = v;
  const dragging = useRef(false);
  const has = (k?: string) => !!k && vars.some((d) => d.k === k && !d.options);
  const xKey = plot.kind === "curve" || plot.kind === "heat" ? plot.x.key : undefined;
  const yKey = plot.kind === "heat" ? plot.y.key : undefined;
  const interactive = has(xKey) || has(yKey);

  const draw = useCallback((t: number) => {
    const g = ctx(); if (!g || size.w < 2) return;
    const w = size.w, h = size.h;
    g.save();
    try {
      if (plot.kind === "curve") geoRef.current = drawCurve(g, w, h, plot, vRef.current);
      else if (plot.kind === "bars") geoRef.current = drawBars(g, w, h, plot, vRef.current);
      else if (plot.kind === "heat") geoRef.current = drawHeat(g, w, h, plot, vRef.current);
      else { g.clearRect(0, 0, w, h); plot.draw(g, w, h, vRef.current, t); }
    } catch (e) {
      g.clearRect(0, 0, w, h); g.fillStyle = "#ff9a6e"; g.font = "12px ui-monospace, monospace"; g.fillText("Erreur de tracé : " + (e as Error).message, 10, 20);
    }
    g.restore();
  }, [ctx, size.w, size.h, plot]);

  const animated = plot.kind === "draw" && !!plot.animated;
  useEffect(() => { if (!animated) draw(0); }, [draw, v, animated]);
  useAnimation(draw, animated, { fps: 30, visRef: wrapRef });

  const fromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const geo = geoRef.current; if (!geo || !interactive) return;
    const p = pointerPos(e, e.currentTarget);
    if (has(xKey)) onSet(xKey!, geo.invX(clamp(p.x, geo.l, geo.r)));
    if (has(yKey)) onSet(yKey!, geo.invY(clamp(p.y, geo.t, geo.b)));
  };
  const ar = plot.ar ?? defAr;
  return (
    <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={ar} minH={200} label={label} interactive={interactive}
      onPointerDown={interactive ? (e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e); } : undefined}
      onPointerMove={interactive ? (e) => { if (dragging.current) fromPointer(e); } : undefined}
      onPointerUp={interactive ? () => { dragging.current = false; } : undefined} />
  );
}

/** Formule avec les valeurs courantes (KaTeX de la page ; absent hors ligne : rien n'est affiché). */
function Sub({ tex }: { tex: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [ok, setOk] = useState(true);
  useEffect(() => {
    const k = (window as unknown as { katex?: { render: (t: string, el: HTMLElement, o: object) => void } }).katex;
    const el = ref.current; if (!el) return;
    if (!k) { setOk(false); return; }
    try { k.render(tex, el, { displayMode: false, throwOnError: false, strict: "ignore" }); setOk(true); } catch { setOk(false); }
  }, [tex]);
  if (!ok) return null;
  return <div className="fx-sub"><span className="fx-sub__k">Avec vos valeurs</span><span className="fx-sub__t" ref={ref} /></div>;
}

function Lab({ fxId, spec }: { fxId: string; spec: FxSpec }) {
  const init = useMemo<Rec>(() => Object.fromEntries(spec.vars.map((d) => [d.k, d.value])), [spec]);
  const [v, setV] = useState<Rec>(() => saved.get(fxId) ?? init);
  useEffect(() => { saved.set(fxId, v); }, [fxId, v]);
  const setVar = useCallback((k: string, x: number) => {
    const d = spec.vars.find((q) => q.k === k); if (!d) return;
    const y = d.options ? x : clampVar(d, x);
    setV((p) => (p[k] === y ? p : { ...p, [k]: y }));
  }, [spec]);
  const plots = Array.isArray(spec.plots) ? spec.plots : [spec.plots];

  // ---- résultats et commentaires (protégés : une erreur de spec ne casse pas la page)
  const safe = <T,>(f: () => T, d: T): T => { try { return f(); } catch { return d; } };
  const outs = safe(() => spec.outs(v), []);
  const insight = spec.insight ? safe(() => spec.insight!(v), "") : "";
  const sub = spec.sub ? safe(() => spec.sub!(v), "") : "";
  const legend = useMemo(() => {
    const seen = new Set<string>(); const items: { color: string; label: string; dash?: boolean }[] = [];
    for (const p of plots) {
      if (p.kind !== "curve") continue;
      let ss: ReturnType<typeof p.series> = []; try { ss = p.series(v); } catch { /* */ }
      ss.forEach((s, i) => { if (!s.name || seen.has(s.name)) return; seen.add(s.name); items.push({ color: TONE[s.color ?? DEFAULT_TONES[i % 5]!], label: s.name, dash: s.dash }); });
    }
    return items;
  }, [plots, v]);

  // ---- écoute
  const L = spec.listen;
  const audio = useAudioOwner(fxId);
  const vo = useRef<Voice | null>(null);
  const slots = L?.slots ?? 12;
  const build = (vv: Rec): { f0: number; parts: Part[]; audible: boolean } => {
    const raw = L ? safe(() => L.parts(vv), []) : [];
    const ok = (f: number) => Number.isFinite(f) && f >= 30 && f <= 12000;
    const list = raw.filter((p) => Number.isFinite(p.f) && p.f > 0 && p.a > 0).slice(0, slots);
    const first = list.find((p) => ok(p.f));
    const f0 = first ? first.f : 220;
    const parts: Part[] = list.map((p) => ({ r: p.f / f0, a: ok(p.f) ? p.a : 0 }));
    while (parts.length < slots) parts.push({ r: 1, a: 0 });
    return { f0, parts, audible: !!first };
  };
  const stopVoice = () => { vo.current?.release(); vo.current = null; };
  const play = () => {
    const b = build(v);
    stopVoice();
    vo.current = voice(b.f0, b.parts, { gain: 0.2, mode: "partials", env: { a: 0.05, d: 0.2, s: 0.9, r: 0.25 } });
    audio.start(stopVoice);
  };
  useEffect(() => {
    if (!L || !audio.playing || !vo.current) return;
    const b = build(v);
    vo.current.setFreq(b.f0, 0.03); vo.current.setParts(b.parts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
  const audibleNow = L ? build(v).audible : true;

  // ---- présets
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  const presetNow = spec.presets?.find((p) => Object.entries(p.set).every(([k, x]) => near(v[k] ?? NaN, x)))?.label ?? "";

  const controls = (
    <>
      {spec.presets?.length ? (
        <Choice label="Situations" value={presetNow} options={spec.presets.map((p) => ({ value: p.label, label: p.label }))}
          onChange={(lab) => { const p = spec.presets!.find((q) => q.label === lab); if (p) setV((cur) => { const nx = { ...cur }; for (const [k, x] of Object.entries(p.set)) { const d = spec.vars.find((q) => q.k === k); if (d) nx[k] = d.options ? x : clampVar(d, x); } return nx; }); }} />
      ) : null}
      {spec.vars.map((d) => d.options ? (
        <Choice key={d.k} label={d.label} value={String(v[d.k])} options={d.options.map((o) => ({ value: String(o.value), label: o.label }))} onChange={(s) => setVar(d.k, Number(s))} />
      ) : (
        <Range key={d.k} label={keep(d.label)} value={v[d.k] ?? d.value} min={d.min} max={d.max} step={d.step} log={d.log} unit={d.unit}
          format={d.fmt ?? ((x) => nsig(x, d.digits ?? 3))} onChange={(x) => setVar(d.k, x)} />
      ))}
      {L ? (
        <div className="fx-listen">
          <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label={L.label ?? "Écouter"} disabled={!audibleNow && !audio.playing} />
          {!audibleNow ? <Note>Cette valeur sort de la plage que le navigateur sait jouer (30 Hz – 12 kHz) : rien ne sera émis.</Note> : L.note ? <Note>{L.note}</Note> : null}
        </div>
      ) : null}
      <Button onClick={() => setV(init)} title="Remettre toutes les grandeurs à leur valeur de départ">↺ Valeurs de départ</Button>
    </>
  );
  const readouts = outs.map((o, i) => <Metric key={i} label={keep(o.label)} value={typeof o.value === "number" ? nsig(o.value, o.digits ?? 3) : o.value} unit={o.unit} tone={o.tone} />);
  const below = (
    <div className="fx-below">
      {legend.length ? <Legend items={legend} /> : null}
      {sub ? <Sub tex={sub} /> : null}
      {insight ? <p className="fx-insight" aria-live="polite">{insight}</p> : null}
      {spec.lecture ? <Note><b>À faire.</b> {spec.lecture}</Note> : null}
    </div>
  );
  return (
    <Frame id={fxId} controls={controls} readouts={readouts} below={below} limits={spec.limits}>
      <div className="fx-plots">
        {plots.map((p, i) => <PlotView key={i} plot={p} v={v} vars={spec.vars} onSet={setVar} defAr={plots.length > 1 ? 2.5 : 1.9} label={`${p.title ?? "Graphique"} — ${plots.length > 1 ? `vue ${i + 1}` : "labo de la formule"}`} />)}
      </div>
    </Frame>
  );
}

export default function FormulaLab({ fxId }: { fxId: string }) {
  const spec = FX_SPECS[fxId];
  if (!spec) return <p className="sv-note">Labo introuvable : {fxId}</p>;
  return <Lab key={fxId} fxId={fxId} spec={spec} />;
}
export const hasFx = (id: string) => !!FX_SPECS[id];
