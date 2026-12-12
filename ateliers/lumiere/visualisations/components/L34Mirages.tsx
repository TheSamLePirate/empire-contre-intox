import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { fmt, fmtExp, toRad, toDeg, clamp } from "../shared/math";
import { loadSprites, spriteHit, drawRefractedSprite, type Sprites } from "../shared/mirage-renderer";
import {
  buildLayers, trace, thermalField, layerHeight, straightAltitude, resolvedImages, tempAt, airIndex, indexGradientAt, regime, ducts, profileNodes,
  PRESETS, MIRAGE_STAGES, NODE_H, R_EARTH, Y_TOP, LAMBDA_REF,
  type Profile, type ParamProfile, type PresetId, type Layers, type Hit, type AirMotion,
} from "../shared/mirage";
import {
  sceneRGB, sideProfile, PROBE, SUN_R, SUN_LAT, sunMask, trueElevation, rowElevation,
  type SceneId, type SolId, type RowSet, type FanRay, type PaintParams,
} from "../../../../src/lib/mirage-paint";
import type { WorkerRequest, FrameReply, DoneReply } from "../../../../src/lib/mirage-worker";

/* ============================================================================
   L34 — Les mirages. Trois panneaux couplés :
     · le PROFIL d'air : paramétrique (air, sol, inversion, pression) ou dessiné à
       la main → indice de l'air par couche, conduits détectés ;
     · la VUE DE CÔTÉ : les couches, l'œil, l'objet, l'éventail des rayons
       remontés depuis l'œil — en repère « Terre courbe » (celui du monde) ou
       « sol déroulé » (celui du calcul) — avec leurs points de rebroussement, et
       la ligne droite que le cerveau leur substitue ;
     · la VUE DE L'OBSERVATEUR : l'image reconstruite ligne par ligne, une trace
       par ligne, trois longueurs d'onde quand le Soleil est allumé (dispersion de
       l'air → rayon vert), réfraction astronomique de Bennett au-delà du domaine.
   Survoler l'image allume le rayon correspondant dans la vue de côté.

   Tout le calcul lourd (tracé des rayons, peinture de l'image, éventail de la
   coupe) tourne dans un worker persistant (assets/mirage-worker.js) : le fil
   principal ne fait que composer les rasters reçus et dessiner les repères. La
   résolution du raster suit la taille affichée (× densité de pixels), plafonnée
   à 1 080 lignes.
   ============================================================================ */

type Mode = "c" | "3" | "6" | "12" | "24";
type Panel = "atm" | "scene" | "soleil" | "vue";
type PresetOr = PresetId | "perso";
type Seg = { t: string; b?: boolean; em?: boolean };

const NBSP = " ";
const SCENES: readonly { value: SceneId; label: string }[] = [
  { value: "bateau", label: "Cargo" }, { value: "phare", label: "Phare" }, { value: "palmiers", label: "Palmiers" }, { value: "camion", label: "Camion" },
];
const SOLS: readonly { value: SolId; label: string }[] = [{ value: "mer", label: "Mer" }, { value: "route", label: "Route" }, { value: "sable", label: "Sable" }];
const MODES: readonly { value: Mode; label: string }[] = [
  { value: "3", label: "3 couches" }, { value: "6", label: "6" }, { value: "12", label: "12" }, { value: "24", label: "24" }, { value: "c", label: "∞ · continu" },
];
const PANELS: readonly { value: Panel; label: string }[] = [
  { value: "atm", label: "Atmosphère" }, { value: "scene", label: "Scène" }, { value: "soleil", label: "Soleil & couleur" }, { value: "vue", label: "Vues" },
];
const PRESET_CAPTIONS: Record<PresetId, string> = { route: "Le ciel sur l’asphalte", desert: "L’oasis qui n’existe pas", mer: "Le navire qui s’élève", fata: "Des images empilées", calme: "La scène de référence" };
function PresetArt({ id }: { id: PresetId }) {
  const land = id === "route" || id === "desert";
  return <svg viewBox="0 0 180 72" aria-hidden="true" className={`mirage-art mirage-art--${id}`}>
    <path d="M0 53 H180" stroke="currentColor" opacity=".24" />
    {land ? <><circle cx="143" cy="21" r="11" fill="currentColor" opacity=".7" />
      <path d={id === "route" ? "M45 72 L83 43 H97 L137 72 M90 49V53 M90 57V64" : "M0 62 Q32 26 70 56 Q124 26 180 55 M0 71 Q83 37 180 69"} fill="none" stroke="currentColor" opacity=".6" />
      {id === "route" ? <path d="M80 35 H98 V45 H79 V39 H74 V44 H80 M78 46H98" fill="currentColor" /> : <path d="M77 53 Q75 37 80 26 M80 26 Q65 14 59 30 Q72 22 80 26 Q88 10 99 28 Q87 19 80 26 Q71 27 67 36 M104 54V38 M104 38Q94 26 88 40 M104 38Q114 25 123 40" fill="none" stroke="currentColor" strokeWidth="2" />}</> : <>
      <path d="M40 44H144L132 52H53Z M57 36H102V44H57Z M108 27H127V44H108Z M117 21V27 M69 30V36" fill="currentColor" opacity=".85" />
      <path d="M4 61 Q28 57 52 61 T100 61 T148 61 T190 61" fill="none" stroke="currentColor" opacity=".4" />
      {id === "fata" && <path d="M40 20H144L132 12H53Z M58 22H103V26H58Z" fill="currentColor" opacity=".35" />}
      {id === "mer" && <path d="M41 57H142" stroke="currentColor" strokeDasharray="3 3" opacity=".6" />}</>}
  </svg>;
}
const STAGE = MIRAGE_STAGES;

/** Couleur d'une couche selon sa température, sur l'étendue du profil (quantifiée : les couches voisines de même teinte fusionnent). */
function tempRGBA(T: number, lo: number, hi: number, a: number): string {
  const u = Math.round(clamp((T - lo) / Math.max(1e-6, hi - lo), 0, 1) * 40) / 40;
  const c = u < 0.5 ? mixRGB([64, 132, 204], [143, 140, 120], u / 0.5) : mixRGB([143, 140, 120], [255, 122, 61], (u - 0.5) / 0.5);
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}
const mixRGB = (a: number[], b: number[], t: number) => [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, a[2]! + (b[2]! - a[2]!) * t];
const rayColor = (k: string, sol: SolId) => k === "unresolved" ? "#b5a3d8" : k === "obj" ? "#f3d98a" : k === "sky" ? "#7fd3ff" : sol === "mer" ? "#6fa0c8" : "#c9a96e";
const rayOpacity = (k: string) => k === "obj" ? 0.9 : k === "unresolved" ? 0.6 : 0.42;

const AIR_FRAMES = 16;
const ASPECT = 2.2;                                          // largeur / hauteur de la vue de l'observateur
const MAX_ROWS = 1080, MIN_ROWS = 270, ROW_STEP = 90;
const SUNSET_RATE = 0.05;                                    // °/s : douze fois la vitesse maximale du vrai coucher (0,25°/min à l'équateur)
const X_FAR = 120000;                                        // m, portée du domaine local
const SV = { w: 500, h: 300, l: 40, r: 472, t: 24, b: 258 } as const;   // viewBox de la coupe
const PV = { w: 200, h: 300, l: 38, r: 176, t: 30, b: 262 } as const;   // viewBox du profil

/* ---------- petits utilitaires d'affichage ---------- */
/** Échelle « unités du viewBox par pixel CSS » d'un SVG rendu, pour garder des textes ≥ 11 px. */
function useSvgScale(ref: RefObject<SVGSVGElement | null>, vbWidth: number) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => { const w = e?.contentRect.width ?? 0; if (w > 0) setScale(w / vbWidth); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, vbWidth]);
  return scale;
}
const Segs = ({ segs }: { segs: Seg[] }) => <>{segs.map((s, i) => s.b ? <b key={i}>{s.t}</b> : s.em ? <em key={i}>{s.t}</em> : <span key={i}>{s.t}</span>)}</>;
const plain = (segs: Seg[]) => segs.map((s) => s.t).join("");
const Glyph = ({ g }: { g: string }) => <span aria-hidden="true">{g} </span>;

function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="lv__choice mirage-tabs" role="tablist" aria-label={label}>
      <span className="lv__choice-l" aria-hidden="true">{label}</span>
      <div className="lv__choice-b">
        {options.map((o) => (
          <button key={o.value} type="button" role="tab" aria-selected={o.value === value} tabIndex={o.value === value ? 0 : -1}
            className={o.value === value ? "is-on" : ""} onClick={() => onChange(o.value)}
            onKeyDown={(e) => { const i = options.findIndex((x) => x.value === value); if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const n = options[(i + (e.key === "ArrowRight" ? 1 : options.length - 1)) % options.length]!; onChange(n.value); (e.currentTarget.parentElement?.children[options.indexOf(n)] as HTMLElement | undefined)?.focus(); } }}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   Vue de côté — composant mémoïsé : ne se recalcule que si la géométrie change.
   ============================================================================ */
type SideProps = {
  layersG: Layers; motion: AirMotion | undefined; sol: SolId; scene: SceneId; D: number; H: number; eye: number;
  Xmax: number; Ymax: number; view: { x: number; y: number; zoom: number }; sideRound: boolean; mode: Mode; N: number;
  ductList: { z1: number; z2: number }[]; fan: FanRay[] | null; Tlo: number; Thi: number; T0: number;
  objectMask: Float32Array;                                    // colonne centrale de l’objet, 0 → H : la matière que les rayons rencontrent
  hover: { hit: Hit; eps: number; onObject: boolean } | null;
  scale: number; onPick: (e: number) => void;
};
const SideStatic = memo(function SideStatic(p: Omit<SideProps, "hover" | "onPick" | "scale">) {
  const { layersG, motion, sol, D, H, eye, Xmax, Ymax, view, sideRound, mode, N, ductList, fan, Tlo, Thi, scene, objectMask } = p;
  const drop = (x: number) => sideRound ? R_EARTH * 2 * Math.sin(x / R_EARTH / 2) ** 2 : 0;
  const yLo = -drop(Xmax);
  const sx = (x: number) => SV.l + ((x / Xmax - view.x) * view.zoom) * (SV.r - SV.l);
  const syRaw = (v: number) => SV.b - (((v - yLo) / (Ymax - yLo) - view.y) * view.zoom) * (SV.b - SV.t);
  const sy = (x: number, y: number) => syRaw((sideRound ? y * Math.cos(x / R_EARTH) : y) - drop(x));
  const nPts = motion ? 97 : sideRound ? 33 : 2;
  const xs = Array.from({ length: nPts }, (_, i) => Xmax * (view.x + i / (nPts - 1) / view.zoom));
  const bandPath = (y1: number, y2: number) =>
    xs.map((x, i) => `${i ? "L" : "M"}${sx(x).toFixed(1)} ${sy(x, layerHeight(x, y2, motion)).toFixed(1)}`).join(" ") + " " +
    xs.slice().reverse().map((x) => `L${sx(x).toFixed(1)} ${sy(x, layerHeight(x, y1, motion)).toFixed(1)}`).join(" ") + " Z";
  const linePath = (y: number) => xs.map((x, i) => `${i ? "L" : "M"}${sx(x).toFixed(1)} ${sy(x, y).toFixed(1)}`).join(" ");
  // couches fusionnées par teinte : 240 couches deviennent quelques dizaines de bandes
  const bands: { d: string; fill: string }[] = [];
  let start = -1, fill = "";
  for (let k = 0; k < layersG.T.length; k++) {
    const visible = layersG.yb[k]! < Ymax + 2;
    const f = visible ? tempRGBA(layersG.T[k]!, Tlo - 0.5, Thi + 0.5, 0.30) : "";
    if (start >= 0 && (f !== fill || !visible)) { bands.push({ d: bandPath(layersG.yb[start]!, layersG.yb[k]!), fill }); start = -1; }
    if (visible && start < 0) { start = k; fill = f; }
  }
  if (start >= 0) bands.push({ d: bandPath(layersG.yb[start]!, layersG.yb[Math.min(layersG.T.length, start + 1)]!), fill });
  const thermalImage = useMemo(() => {
    if (!motion?.thermal || typeof document === "undefined") return null;
    const cw = 96, ch = 48, cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
    const ctx = cv.getContext("2d"); if (!ctx) return null;
    const img = ctx.createImageData(cw, ch), zTop = Math.min(Ymax + 2, 60);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const x = Xmax * (view.x + (i + .5) / cw / view.zoom), z = zTop * (1 - (j + .5) / ch);
      const dT = thermalField(x, z, motion).value, k = (j * cw + i) * 4;
      const warm = dT > 0; img.data[k] = warm ? 255 : 105; img.data[k + 1] = warm ? 156 : 200; img.data[k + 2] = warm ? 100 : 255; img.data[k + 3] = Math.round(255 * Math.min(.4, Math.abs(dT) * .6));
    }
    ctx.putImageData(img, 0, 0);
    return { href: cv.toDataURL(), zTop };
  }, [motion, Xmax, Ymax, view]);
  const solFill = sol === "mer" ? "#16304a" : sol === "route" ? "#2c2d33" : "#7a6242";
  // Le sol suit la fenêtre visible (mêmes abscisses que les couches) : à fort zoom sur la Terre courbe,
  // une corde de 5 km aurait une flèche de 0,5 m, visible sur une coupe de quelques mètres.
  const gxs = xs.length >= 33 ? xs : Array.from({ length: 33 }, (_, i) => Xmax * (view.x + i / 32 / view.zoom));
  const groundPath = `M${sx(gxs[0]!).toFixed(1)} ${SV.h - 14} ` + gxs.map((x) => `L${sx(x).toFixed(1)} ${sy(x, 0).toFixed(1)}`).join(" ") + ` L${sx(gxs[gxs.length - 1]!).toFixed(1)} ${SV.h - 14} Z`;
  const fanPaths = (fan ?? []).map((f) => ({ ...f, d: f.pts.map((q, j) => `${j ? "L" : "M"}${sx(q.x).toFixed(2)} ${sy(q.x, q.y).toFixed(2)}`).join(" ") }));
  // L’objet est un plan opaque à x = D : sa face avant est à sx(D), là où s’arrêtent les rayons « obj ».
  // La barre claire est la matière réellement rencontrée (colonne centrale de la texture, même masque
  // que l’éventail) ; la silhouette symbolique se dessine derrière, vers les x croissants.
  const prof = sideProfile(scene), wpx = 18, x0 = sx(D);
  const maskRuns: [number, number][] = [];
  for (let i = 0, on = -1; i <= objectMask.length; i++) {
    const hit = i < objectMask.length && (objectMask[i] ?? 0) > 0;
    if (hit && on < 0) on = i; else if (!hit && on >= 0) { maskRuns.push([on / (objectMask.length - 1) * H, (i - 1) / (objectMask.length - 1) * H]); on = -1; }
  }
  return (<>
    {bands.map((b, i) => <path key={i} d={b.d} fill={b.fill} />)}
    {thermalImage && <image href={thermalImage.href} x={sx(Xmax * view.x)} y={sy(Xmax * view.x, thermalImage.zTop)} width={(SV.r - SV.l)} height={syRaw(0 - drop(0)) - sy(0, thermalImage.zTop)} preserveAspectRatio="none" style={{ imageRendering: "auto" }} opacity=".9" />}
    {!motion && ductList.map((d, i) => d.z1 < Ymax ? <path key={"d" + i} d={bandPath(d.z1, Math.min(Ymax, d.z2))} fill="url(#l34hatch)" opacity=".45" /> : null)}
    {mode !== "c" && Array.from(layersG.yb).slice(1, N + 1).map((y, k) => y < Ymax ? <path key={k} d={linePath(y)} fill="none" stroke="rgba(244,236,216,.18)" /> : null)}
    <path d={groundPath} fill={solFill} />
    {fanPaths.map((f, i) => <g key={i}>
      <path d={f.d} fill="none" stroke={rayColor(f.kind, sol)} strokeWidth={f.kind === "obj" ? 1.2 : 0.8} opacity={rayOpacity(f.kind)} />
      <path d={f.d} fill="none" stroke="transparent" strokeWidth="12" style={{ pointerEvents: "stroke", cursor: "pointer" }} data-ray={i} />
    </g>)}
    {fanPaths.map((f, i) => { const q = f.pts.at(-1); return q ? <circle key={`end${i}`} cx={sx(q.x)} cy={sy(q.x, q.y)} r="2.7" fill="#050811" stroke={rayColor(f.kind, sol)} strokeWidth="1.4"><title>{f.kind === "obj" ? "Objet opaque" : f.kind === "ground" ? "Impact au sol" : f.kind === "sky" ? "Sortie vers le ciel (400 m)" : "Limite de calcul"} · {fmt(q.x / 1000, 3)}{NBSP}km</title></circle> : null; })}
    {fanPaths.map((f, i) => f.turns.map((q, j) => <circle key={`${i}-${j}`} cx={sx(q.x)} cy={sy(q.x, q.y)} r="1.6" fill={rayColor(f.kind, sol)} opacity=".9" />))}
    <path d={prof.map(([u, v], j) => `${j ? "L" : "M"}${(x0 + u * wpx).toFixed(1)} ${sy(D, v * H).toFixed(1)}`).join(" ") + " Z"} fill="#e7dcc1" opacity=".55" />
    {maskRuns.map(([y1, y2], j) => <rect key={`m${j}`} x={x0 - 1.2} y={sy(D, y2)} width="2.4" height={Math.max(1, sy(D, y1) - sy(D, y2))} fill="#f4ecd8" />)}
    <circle cx={sx(0)} cy={sy(0, eye)} r="5" fill="none" stroke="#f4ecd8" strokeWidth="1.3" /><circle cx={sx(0)} cy={sy(0, eye)} r="1.8" fill="#f4ecd8" />
  </>);
});

function SideView(p: SideProps & { svgRef: RefObject<SVGSVGElement | null>; touchPan: boolean; onView: (f: (v: { x: number; y: number; zoom: number }) => { x: number; y: number; zoom: number }) => void; profileT0: number; motionLabel: boolean }) {
  const { view, Xmax, Ymax, sideRound, hover, scale, D, H, eye, sol, fan, onPick, svgRef, touchPan, onView } = p;
  const drop = (x: number) => sideRound ? R_EARTH * 2 * Math.sin(x / R_EARTH / 2) ** 2 : 0;
  const yLo = -drop(Xmax);
  const sx = (x: number) => SV.l + ((x / Xmax - view.x) * view.zoom) * (SV.r - SV.l);
  const syRaw = (v: number) => SV.b - (((v - yLo) / (Ymax - yLo) - view.y) * view.zoom) * (SV.b - SV.t);
  const sy = (x: number, y: number) => syRaw((sideRound ? y * Math.cos(x / R_EARTH) : y) - drop(x));
  const fs = (px: number) => Math.max(11, px) / scale;                    // ≥ 11 px CSS quelle que soit la largeur rendue
  const compact = scale < 0.9;                                             // coupe étroite : étiquettes raccourcies
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  useEffect(() => {
    const el = svgRef.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      // la molette ne zoome que si la coupe est active (cliquée) ou avec Ctrl/⌘ : sinon la page défile normalement
      if (!(e.ctrlKey || e.metaKey || document.activeElement === el)) return;
      e.preventDefault(); const matrix = el.getScreenCTM(); if (!matrix) return;
      const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      const u = (q.x - SV.l) / (SV.r - SV.l), w = (SV.b - q.y) / (SV.b - SV.t);
      onView((v) => { const zoom = clamp(v.zoom * Math.exp(-e.deltaY * .002), .5, 64); return { zoom, x: v.x + u / v.zoom - u / zoom, y: v.y + w / v.zoom - w / zoom }; });
    };
    el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel);
  }, [svgRef, onView]);
  const hoverGroup = hover ? (() => {
    const h = hover.hit, rayEnd = hover.onObject ? D : h.end?.x ?? X_FAR;
    const pts = (h.pts ?? []).filter((q) => q.x <= rayEnd); if (hover.onObject) pts.push({ x: D, y: h.yD });
    const d = pts.map((q, j) => `${j ? "L" : "M"}${sx(q.x).toFixed(1)} ${sy(q.x, q.y).toFixed(1)}`).join(" ");
    const straight = Array.from({ length: 13 }, (_, i) => (D * i) / 12).map((x, i) => `${i ? "L" : "M"}${sx(x).toFixed(1)} ${sy(x, straightAltitude(eye, toRad(hover.eps), x)).toFixed(1)}`).join(" ");
    const appY = straightAltitude(eye, toRad(hover.eps), D);
    const endX = hover.onObject ? D : h.end?.x ?? X_FAR, endY = hover.onObject ? h.yD : h.end?.y ?? 0;
    return (<g>
      <path d={d} fill="none" stroke="#ffffff" strokeWidth="5" opacity=".18" />
      <path d={d} fill="none" stroke="#ffffff" strokeWidth="1.8" />
      {(h.turns ?? []).filter((q) => q.x <= rayEnd).map((q, j) => <circle key={j} cx={sx(q.x)} cy={sy(q.x, q.y)} r="3.4" fill="#fff" stroke="#050811" strokeWidth="1" />)}
      <path d={straight} fill="none" stroke="#f4ecd8" strokeWidth="1.2" strokeDasharray="5 4" opacity=".85" />
      <circle cx={sx(D)} cy={sy(D, appY)} r="4" fill="none" stroke="#f4ecd8" strokeWidth="1.4" />
      {hover.onObject && <circle cx={sx(D)} cy={sy(D, h.yD)} r="3.2" fill="#fff" />}
      <circle cx={sx(endX)} cy={sy(endX, endY)} r="4" stroke="#fff" fill="#050811" />
    </g>);
  })() : null;
  return (
    <svg ref={svgRef} tabIndex={0} preserveAspectRatio="xMidYMin meet" style={{ touchAction: touchPan ? "none" : "pan-y", cursor: grabbing ? "grabbing" : "grab" }}
      onPointerDown={(e) => { if (e.pointerType === "touch" && !touchPan) return; if ((e.target as Element).getAttribute?.("data-ray")) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; setGrabbing(true); }}
      onPointerMove={(e) => { const d = drag.current; if (!d) return; const box = e.currentTarget.getBoundingClientRect(); onView((v) => ({ ...v, x: d.vx - (e.clientX - d.x) / box.width * SV.w / (SV.r - SV.l) / v.zoom, y: d.vy + (e.clientY - d.y) / box.height * SV.h / (SV.b - SV.t) / v.zoom })); }}
      onPointerUp={() => { drag.current = null; setGrabbing(false); }} onPointerCancel={() => { drag.current = null; setGrabbing(false); }}
      onClick={(e) => { const i = (e.target as Element).getAttribute?.("data-ray"); if (i !== null && i !== undefined && fan) { const f = fan[Number(i)]; if (f) onPick(f.e); } }}
      onKeyDown={(e) => { if (!["+", "=", "-", "Home", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return; e.preventDefault(); onView((v) => e.key === "Home" ? { x: 0, y: 0, zoom: 1 } : e.key === "+" || e.key === "=" ? { ...v, zoom: Math.min(64, v.zoom * 1.5) } : e.key === "-" ? { ...v, zoom: Math.max(.5, v.zoom / 1.5) } : { ...v, x: v.x + (e.key === "ArrowRight" ? .1 : e.key === "ArrowLeft" ? -.1 : 0) / v.zoom, y: v.y + (e.key === "ArrowUp" ? .1 : e.key === "ArrowDown" ? -.1 : 0) / v.zoom }); }}
      viewBox={`0 0 ${SV.w} ${SV.h}`} role="group" aria-describedby="mirage-side-help" aria-label="Coupe verticale : couches d’air colorées par température, œil à gauche, objet à droite, éventail de rayons courbés avec leurs points de rebroussement ; le rayon survolé dans l’image est mis en évidence avec la ligne droite que le cerveau lui substitue.">
      <rect width={SV.w} height={SV.h} fill="#050811" />
      <defs><clipPath id="l34clip"><rect x={SV.l} y={SV.t} width={SV.r - SV.l} height={SV.b - SV.t} /></clipPath>
        <pattern id="l34hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="rgba(127,211,255,.55)" strokeWidth="1.2" /></pattern></defs>
      <g clipPath="url(#l34clip)">
        <SideStatic layersG={p.layersG} motion={p.motion} sol={sol} scene={p.scene} D={D} H={H} eye={eye} Xmax={Xmax} Ymax={Ymax} view={view} sideRound={sideRound} mode={p.mode} N={p.N} ductList={p.ductList} fan={fan} Tlo={p.Tlo} Thi={p.Thi} T0={p.T0} objectMask={p.objectMask} />
        {hoverGroup}
        <text x={sx(D)} y={sy(D, Math.min(H, Ymax)) - 6} textAnchor="end" fill="#e7dcc1" fontSize={fs(11)}>{fmt(H, 0)}{NBSP}m · {D >= 1000 ? `${fmt(D / 1000, 1)}${NBSP}km` : `${D}${NBSP}m`}</text>
        <text x={sx(0) + 8} y={sy(0, eye) + (sy(0, eye) + 18 > sy(0, 0) - 6 ? -8 : 14)} fill="#e7dcc1" fontSize={fs(11)}>œil · {fmt(eye, 1)}{NBSP}m</text>
      </g>
      <rect x={SV.l} y={SV.h - 14} width={SV.r - SV.l} height="14" fill="#050811" />
      <text x={SV.l + 6} y={SV.b + 12} fill="#b6b3a5" fontSize={fs(10)} letterSpacing="1">{sol === "mer" ? "MER" : sol === "route" ? "ROUTE" : "SABLE"} · {fmt(p.profileT0, 1)}{NBSP}°C{compact ? "" : ` AU RAS DU SOL${sideRound ? " · TERRE COURBE" : " · SOL DÉROULÉ"}`}</text>
      <line x1={SV.l} x2={SV.r} y1={SV.b} y2={SV.b} stroke="rgba(214,172,85,.45)" /><line x1={SV.l} x2={SV.l} y1={SV.t} y2={SV.b} stroke="rgba(214,172,85,.45)" />
      {(compact ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((u) => <text key={u} x={SV.l + u * (SV.r - SV.l)} y={SV.h - 3} textAnchor={u === 0 ? "start" : u === 1 ? "end" : "middle"} fill="#b6b3a5" fontSize={fs(11)}>{fmt((view.x + u / view.zoom) * Xmax / 1000, Xmax < 5000 ? 2 : 1)}{NBSP}km</text>)}
      {(compact ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((u) => { const v = yLo + (view.y + u / view.zoom) * (Ymax - yLo); return <text key={u} x={SV.l - 5} y={syRaw(v) + 3} textAnchor="end" fill="#b6b3a5" fontSize={fs(11)}>{fmt(v, Ymax - yLo < 10 ? 1 : 0)}</text>; })}
      <text x={SV.l - 5} y={SV.t - 10} textAnchor="end" fill="#b6b3a5" fontSize={fs(11)} letterSpacing="1">m</text>
    </svg>
  );
}

/* ============================================================================
   Éditeur de profil — mémoïsé lui aussi.
   ============================================================================ */
type ProfProps = {
  profile: Profile; nodes: boolean; layersG: Layers; mode: Mode; ductList: { z1: number; z2: number }[]; eye: number; Ps: number;
  Tmin: number; Tmax: number; Tlo: number; Thi: number; drag: number | null; scale: number; strongest: { z: number; g: number };
  svgRef: RefObject<SVGSVGElement | null>;
  onMove: (e: React.PointerEvent<SVGSVGElement>) => void; onUp: () => void; onDown: (i: number, e: React.PointerEvent<SVGGElement>) => void; onNudge: (i: number, dT: number) => void;
};
const ProfileEditor = memo(function ProfileEditor(p: ProfProps) {
  const { profile, nodes, layersG, mode, ductList, eye, Ps, Tmin, Tmax, Tlo, Thi, drag, scale, strongest, svgRef } = p;
  const nodeT = profileNodes(profile);
  const pz = (h: number) => PV.b - Math.sqrt((h + 0.06) / (Y_TOP + 0.06)) * (PV.b - PV.t);
  const pT = (T: number) => PV.l + ((T - Tmin) / (Tmax - Tmin)) * (PV.r - PV.l);
  const fs = (px: number) => Math.max(11, px) / scale;
  const rects: { y: number; h: number; fill: string }[] = [];
  let start = -1, fill = "";
  for (let k = 0; k < layersG.T.length; k++) {
    const visible = layersG.yb[k]! < Y_TOP;
    const f = visible ? tempRGBA(layersG.T[k]!, Tlo - 0.5, Thi + 0.5, 0.35) : "";
    if (start >= 0 && (f !== fill || !visible)) { const top = pz(Math.min(Y_TOP, layersG.yb[k]!)); rects.push({ y: top, h: Math.max(0.4, pz(layersG.yb[start]!) - top), fill }); start = -1; }
    if (visible && start < 0) { start = k; fill = f; }
  }
  if (start >= 0) { const top = pz(Y_TOP); rects.push({ y: top, h: Math.max(0.4, pz(layersG.yb[start]!) - top), fill }); }
  const profCurve = (() => { const pts: string[] = []; for (let i = 0; i <= 80; i++) { const h = Y_TOP * (i / 80) * (i / 80); pts.push(`${i ? "L" : "M"}${pT(tempAt(profile, h)).toFixed(1)} ${pz(h).toFixed(1)}`); } return pts.join(" "); })();
  const steps = (() => { const pts: string[] = []; const kmax = layersG.yb.findIndex((y) => y > Y_TOP) - 1;
    for (let k = 0; k <= kmax && k < layersG.n.length; k++) { pts.push(`${k ? "L" : "M"}${pT(layersG.T[k]!)} ${pz(layersG.yb[k]!)}`); pts.push(`L${pT(layersG.T[k]!)} ${pz(layersG.yb[k + 1]!)}`); } return pts.join(" "); })();
  const nAxis = [Tmin, (Tmin + Tmax) / 2, Tmax].map((T) => ({ T, v: (airIndex(T, 0, LAMBDA_REF, Ps) - 1) * 1e4 }));
  return (
    <svg ref={svgRef} viewBox={`0 0 ${PV.w} ${PV.h}`} preserveAspectRatio="xMidYMin meet" role="group" aria-label="Profil de température en fonction de la hauteur, avec l’indice de réfraction correspondant et les conduits. Les nœuds se déplacent au pointeur ou aux flèches du clavier."
      onPointerMove={p.onMove} onPointerUp={p.onUp} onPointerCancel={p.onUp} style={{ touchAction: "pan-y" }}>
      <rect width={PV.w} height={PV.h} fill="#050811" />
      <defs><pattern id="l34hatchp" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="rgba(127,211,255,.55)" strokeWidth="1.2" /></pattern></defs>
      {rects.map((r, k) => <rect key={k} x={PV.l} y={r.y} width={PV.r - PV.l} height={r.h} fill={r.fill} />)}
      {ductList.map((d, i) => <rect key={"d" + i} x={PV.l} y={pz(d.z2)} width={PV.r - PV.l} height={Math.max(1, pz(d.z1) - pz(d.z2))} fill="url(#l34hatchp)" opacity=".7" />)}
      {[Tmin, Tmin + (Tmax - Tmin) / 4, (Tmin + Tmax) / 2, Tmin + 3 * (Tmax - Tmin) / 4, Tmax].map((T) => (
        <g key={T}><line x1={pT(T)} x2={pT(T)} y1={PV.t} y2={PV.b} stroke="rgba(244,236,216,.06)" /><text x={pT(T)} y={PV.b + 13} textAnchor="middle" fill="#b6b3a5" fontSize={fs(11)}>{fmt(T, 0)}°</text></g>
      ))}
      {NODE_H.map((h) => <g key={h}><line x1={PV.l - 3} x2={PV.l} y1={pz(h)} y2={pz(h)} stroke="rgba(214,172,85,.45)" />{h !== 0.15 && h !== 0.4 && <text x={PV.l - 6} y={pz(h) + 3} textAnchor="end" fill="#b6b3a5" fontSize={fs(11)}>{h < 1 ? fmt(h, 2) : fmt(h, 0)}</text>}</g>)}
      <text x={PV.l - 6} y={PV.t - 14} textAnchor="end" fill="#b6b3a5" fontSize={fs(11)} letterSpacing="1">m</text>
      <text x={(PV.l + PV.r) / 2} y={PV.h - 4} textAnchor="middle" fill="#b6b3a5" fontSize={fs(11)} letterSpacing="1.5">TEMPÉRATURE (°C)</text>
      {nAxis.map(({ T, v }, i) => <text key={T} x={pT(T)} y={PV.t - 4} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} fill="#7fd3ff" fontSize={fs(11)}>{fmt(v, 2)}</text>)}
      <text x={(PV.l + PV.r) / 2} y={PV.t - 14} textAnchor="middle" fill="#7fd3ff" fontSize={fs(11)} letterSpacing="1">INDICE n − 1 (×10⁻⁴)</text>
      <line x1={PV.l} x2={PV.r} y1={PV.b} y2={PV.b} stroke="rgba(214,172,85,.45)" /><line x1={PV.l} x2={PV.l} y1={PV.t} y2={PV.b} stroke="rgba(214,172,85,.45)" />
      {mode !== "c" && <path d={steps} fill="none" stroke="rgba(244,236,216,.55)" strokeWidth="1" />}
      <path d={profCurve} fill="none" stroke="#f3d98a" strokeWidth="1.8" strokeLinejoin="round" />
      {Math.abs(strongest.g) > 3e-7 && (() => { const y = pz(strongest.z), up = strongest.g > 0; const x = PV.r - 10;
        return (<g>
          <line x1={x} x2={x} y1={y + (up ? 7 : -7)} y2={y - (up ? 7 : -7)} stroke="#7fd3ff" strokeWidth="1.4" />
          <path d={up ? `M${x - 3} ${y - 3} L${x} ${y - 8} L${x + 3} ${y - 3}` : `M${x - 3} ${y + 3} L${x} ${y + 8} L${x + 3} ${y + 3}`} fill="none" stroke="#7fd3ff" strokeWidth="1.4" />
          <text x={x - 6} y={y + 3} textAnchor="end" fill="#7fd3ff" fontSize={fs(11)}>{up ? "rayons redressés" : "rayons rabattus"}</text>
        </g>); })()}
      {ductList.length > 0 && <text x={PV.l + 4} y={pz(ductList[0]!.z2) - 3} fill="#7fd3ff" fontSize={fs(11)}>conduit</text>}
      {NODE_H.map((h, i) => (
        <g key={h} className="lv-mir__handle" tabIndex={0} role="slider" aria-label={`Température à ${fmt(h, 2)} m`} aria-valuenow={nodeT[i]} aria-valuemin={-15} aria-valuemax={75} aria-valuetext={`${fmt(nodeT[i]!, 1)} °C`}
          style={{ touchAction: "none" }}
          onPointerDown={(e) => p.onDown(i, e)}
          onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowDown") { p.onNudge(i, -0.5); e.preventDefault(); } if (e.key === "ArrowRight" || e.key === "ArrowUp") { p.onNudge(i, 0.5); e.preventDefault(); } }}>
          <circle cx={pT(nodeT[i]!)} cy={pz(h)} r={Math.max(9, 22 / scale)} fill="transparent" />
          <circle cx={pT(nodeT[i]!)} cy={pz(h)} r={drag === i ? 5.5 : 3.8} fill={drag === i ? "#fff" : nodes ? "#f3d98a" : "#0d1a2c"} stroke={nodes ? "#050811" : "#f3d98a"} strokeWidth="1.4" />
        </g>
      ))}
      <line x1={PV.l} x2={PV.r} y1={pz(eye)} y2={pz(eye)} stroke="rgba(244,236,216,.35)" strokeDasharray="2 3" />
      <text x={PV.r - 2} y={pz(eye) - 3} textAnchor="end" fill="#e7dcc1" fontSize={fs(11)}>œil · {fmt(eye, 1)}{NBSP}m</text>
      {drag !== null && <><rect x={PV.l + 4} y={PV.t + 4} width="104" height="16" rx="2" fill="rgba(5,8,17,.9)" /><text x={PV.l + 10} y={PV.t + 15} fill="#f3d98a" fontSize={fs(11)}>{fmt(nodeT[drag]!, 1)}{NBSP}°C à {fmt(NODE_H[drag]!, 2)}{NBSP}m</text></>}
    </svg>
  );
});

/* ============================================================================
   L'atelier
   ============================================================================ */
type Frame = { rows: RowSet; fan: FanRay[] | null; raster: HTMLCanvasElement; width: number; height: number };
type Lane = "main" | "ref";
type Pending = { id: number; lane: Lane; msg: WorkerRequest; frames: number; draw: { D: number; H: number; fov: number; scene: SceneId } };

export function L34Mirages() {
  const [preset, setPreset] = useState<PresetOr>("route");
  const lastPreset = useRef<PresetId>("route");
  const [param, setParam] = useState<ParamProfile>(PRESETS.route.p);
  const [nodes, setNodes] = useState<number[] | null>(null);           // profil dessiné à la main, sinon paramétrique
  const [PsHpa, setPsHpa] = useState(1013.25);
  const [mode, setMode] = useState<Mode>("c");
  const [scene, setScene] = useState<SceneId>("camion");
  const [sol, setSol] = useState<SolId>("route");
  const [D, setD] = useState<number>(STAGE.route.D);
  const [H, setH] = useState(4);
  const [eye, setEye] = useState(1.6);
  const [fov, setFov] = useState<number>(STAGE.route.fov);
  const [center, setCenter] = useState<number>(STAGE.route.center);
  const [sun, setSun] = useState(false);
  const [sunEl0, setSunEl0] = useState(-0.45);                          // hauteur VRAIE du centre du Soleil, en degrés
  const [sunset, setSunset] = useState(false);
  const [colour, setColour] = useState(true);
  const [shimmer, setShimmer] = useState(false);
  const [airFrame, setAirFrame] = useState(0);
  const [surfaceBlend, setSurfaceBlend] = useState(.65);
  const [airPlay, setAirPlay] = useState(false);
  const [workerError, setWorkerError] = useState(false);
  const [airAmplitude, setAirAmplitude] = useState(.3);
  const [airThermal, setAirThermal] = useState(1);
  const [airWavelength, setAirWavelength] = useState(1200);
  const [airFrequency, setAirFrequency] = useState(.4);
  const airTime = airFrame / (AIR_FRAMES * airFrequency);
  const [wholePath, setWholePath] = useState(false);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [touchPan, setTouchPan] = useState(false);
  const [reperes, setReperes] = useState(false);
  const [sideRound, setSideRound] = useState(true);
  const [cut, setCut] = useState(5);
  const [nRays, setNRays] = useState(20);
  const [panel, setPanel] = useState<Panel>("atm");
  const [hoverX, setHoverX] = useState(0.5);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [sprites, setSprites] = useState<Sprites>({});
  const [textureError, setTextureError] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const [annotations, setAnnotations] = useState(true);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(50);
  const [pinned, setPinned] = useState(false);
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [res, setRes] = useState({ cssW: 528, cssH: 240, dpr: 1, W: 1188, H: 540 });

  const canvas = useRef<HTMLCanvasElement | null>(null);
  const overlay = useRef<HTMLCanvasElement | null>(null);
  const fadeCanvas = useRef<HTMLCanvasElement | null>(null);
  const viewport = useRef<HTMLDivElement | null>(null);
  const profSvg = useRef<SVGSVGElement | null>(null);
  const sideSvg = useRef<SVGSVGElement | null>(null);
  const root = useRef<HTMLDialogElement | null>(null);
  const dragScale = useRef<{ min: number; max: number } | null>(null);
  const savedFraming = useRef<{ fov: number; center: number } | null>(null);
  const profScale = useSvgScale(profSvg, PV.w);
  const sideScale = useSvgScale(sideSvg, SV.w);

  /* ---- environnement : textures, visibilité, mouvement réduit, résolution ---- */
  useEffect(() => { let alive = true; loadSprites().then((s) => { if (alive) setSprites(s); }).catch(() => { if (alive) setTextureError(true); }); return () => { alive = false; }; }, []);
  useEffect(() => {
    const el = root.current; if (!el) return;
    const obs = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting));
    obs.observe(el);
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => { setReduced(mq.matches); if (mq.matches) { setSunset(false); setAirPlay(false); } };
    mq.addEventListener("change", onMotion);
    return () => { obs.disconnect(); mq.removeEventListener("change", onMotion); };
  }, []);
  useLayoutEffect(() => {
    const el = viewport.current; if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect(); if (r.width < 10) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const rows = clamp(Math.round((r.height * dpr) / ROW_STEP) * ROW_STEP, MIN_ROWS, MAX_ROWS);
      setRes((v) => (v.H === rows && Math.abs(v.cssW - r.width) < 1 && v.dpr === dpr) ? v : { cssW: r.width, cssH: r.height, dpr, W: Math.round(rows * ASPECT), H: rows });
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!expanded) return;
    const dialog = root.current; if (!dialog) return;
    dialog.close(); dialog.showModal();
    const overflow = document.body.style.overflow, gutter = document.documentElement.style.scrollbarGutter;
    document.body.style.overflow = "hidden"; document.documentElement.style.scrollbarGutter = "stable";
    return () => { dialog.close(); dialog.show(); document.body.style.overflow = overflow; document.documentElement.style.scrollbarGutter = gutter; };
  }, [expanded]);

  /* ---- actions cohérentes (une seule fonction par intention) ---- */
  const Ps = PsHpa * 100;
  const profile: Profile = useMemo(() => nodes ? { kind: "nodes", temps: nodes } : param, [nodes, param]);
  const setP = (patch: Partial<ParamProfile>) => { setParam((p) => ({ ...p, ...patch })); setNodes(null); setPreset("perso"); };
  const setCompareMode = (on: boolean) => { setCompare(on); setShowReference(false); setPinned(false); setHover(null); if (on) setAirPlay(false); };
  const setReferenceMode = (on: boolean) => { setShowReference(on); setCompare(false); setPinned(false); setHover(null); if (on) setAirPlay(false); };
  const playAir = (on: boolean) => { setAirPlay(on && !reduced); if (on) { setCompare(false); setShowReference(false); } };
  const toggleSun = (on: boolean) => {
    setSun(on); setSunset(false);
    if (on) { savedFraming.current = { fov, center }; if (fov < 1.1) { setFov(1.2); setCenter(0.2); } }
    else if (savedFraming.current) { setFov(savedFraming.current.fov); setCenter(savedFraming.current.center); savedFraming.current = null; }
  };
  const applyPreset = (id: PresetId) => {
    lastPreset.current = id; setPreset(id); setShowReference(false); setAnnotations(true); setParam(PRESETS[id].p); setNodes(null);
    setPsHpa(1013.25); setMode("c"); setSun(false); setSunset(false); setSunEl0(-0.45); savedFraming.current = null;
    setHover(null); setPinned(false); setShimmer(false); setAirPlay(false); setAirFrame(0); setView({ x: 0, y: 0, zoom: 1 }); setWholePath(false); setCompare(false); setSplit(50); setReperes(false); setColour(true); setSideRound(true); setNRays(20);
    const st = STAGE[id]; setScene(st.scene); setSol(st.sol); setD(st.D); setH(st.H); setEye(st.eye); setFov(st.fov); setCenter(st.center); setCut(st.cut);
  };

  /* ---- couches d'air (stables d'un instantané à l'autre : le temps est ajouté à part) ---- */
  const N = mode === "c" ? 240 : Number(mode);
  const useRGB = sun && colour;
  const motionBase: AirMotion | undefined = useMemo(() => shimmer ? { amplitude: airAmplitude, wavelength: airWavelength, frequency: airFrequency, time: 0, thermal: airThermal } : undefined, [shimmer, airAmplitude, airWavelength, airFrequency, airThermal]);
  const motionNow: AirMotion | undefined = useMemo(() => motionBase ? { ...motionBase, time: airTime } : undefined, [motionBase, airTime]);
  const layersG: Layers = useMemo(() => ({ ...buildLayers(profile, N, mode === "c", LAMBDA_REF, Ps), motion: motionBase }), [profile, N, mode, Ps, motionBase]);
  const layersR: Layers | null = useMemo(() => useRGB ? ({ ...buildLayers(profile, N, mode === "c", 0.62, Ps), motion: motionBase }) : null, [profile, N, mode, Ps, useRGB, motionBase]);
  const layersB: Layers | null = useMemo(() => useRGB ? ({ ...buildLayers(profile, N, mode === "c", 0.46, Ps), motion: motionBase }) : null, [profile, N, mode, Ps, useRGB, motionBase]);
  const layersNow: Layers = useMemo(() => motionNow ? { ...layersG, motion: motionNow } : layersG, [layersG, motionNow]);
  const layersDrawn = useDeferredValue(layersG);                        // les deux SVG suivent avec un temps de retard : la glissière reste réactive
  const profileDrawn = useDeferredValue(profile);
  const eps = (r: number) => rowElevation({ center, fov, height: res.H }, r);
  const objectAt = useCallback((x: number, y: number) => sprites[scene] ? spriteHit(sprites[scene]!, x, y, H) : !!sceneRGB(scene, x, y, H), [sprites, scene, H]);
  const objectMask = useMemo(() => Float32Array.from({ length: 256 }, (_, i) => objectAt(0, (i / 255) * H) ? 1 : 0), [objectAt, H]);

  /* ---- le worker : une requête en vol, la dernière demandée en attente ---- */
  const worker = useRef<Worker | null>(null);
  const idSeq = useRef(0);
  const inflight = useRef<Pending | null>(null);
  const queued = useRef<Partial<Record<Lane, Pending>>>({});
  const frames = useRef<{ id: number; map: Map<number, Frame> }>({ id: 0, map: new Map() });
  const refFrame = useRef<Frame | null>(null);
  const lastShown = useRef<Frame | null>(null);
  const pool = useRef<HTMLCanvasElement[]>([]);
  const [ready, setReady] = useState(0);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const spritesRef = useRef(sprites); spritesRef.current = sprites;

  const takeCanvas = (w: number, h: number) => { const cv = pool.current.pop() ?? document.createElement("canvas"); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } return cv; };
  const buildFrame = (data: FrameReply, draw: Pending["draw"]): Frame | null => {
    const cv = takeCanvas(data.width, data.height); const ctx = cv.getContext("2d"); if (!ctx) return null;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(data.pixels), data.width, data.height), 0, 0);
    const sprite = spritesRef.current[draw.scene];
    if (sprite) drawRefractedSprite(ctx, sprite, data.rows.G, draw.D, draw.H, toRad(draw.fov));
    return { rows: data.rows, fan: data.fan, raster: cv, width: data.width, height: data.height };
  };
  const pump = () => {
    if (inflight.current || !worker.current) return;
    const next = queued.current.main ?? queued.current.ref; if (!next) { setBusy(false); return; }
    delete queued.current[next.lane]; inflight.current = next; setBusy(true);
    worker.current.postMessage(next.msg);
  };
  const request = (lane: Lane, frames: number, draw: Pending["draw"], build: (id: number) => WorkerRequest) => {
    const id = ++idSeq.current;
    queued.current[lane] = { id, lane, msg: build(id), frames, draw };
    if (inflight.current && inflight.current.frames > 1) worker.current?.postMessage({ type: "cancel" } satisfies WorkerRequest);
    pump();
  };
  useEffect(() => {
    let w: Worker;
    try { w = new Worker(new URL("assets/mirage-worker.js?v=876428e35942", location.href)); }
    catch { setWorkerError(true); return; }
    worker.current = w;
    w.onerror = () => { setWorkerError(true); inflight.current = null; setBusy(false); };
    w.onmessage = ({ data }: MessageEvent<FrameReply | DoneReply>) => {
      const cur = inflight.current; if (!cur || data.id !== cur.id) return;
      if (data.type === "frame") {
        const fr = buildFrame(data, cur.draw); if (!fr) return;
        if (cur.lane === "ref") { if (refFrame.current) pool.current.push(refFrame.current.raster); refFrame.current = fr; }
        else {
          if (frames.current.id !== cur.id) { for (const f of frames.current.map.values()) pool.current.push(f.raster); frames.current = { id: cur.id, map: new Map() }; }
          frames.current.map.set(data.frame, fr);
          setReady(frames.current.map.size);
          if (cur.frames > 1 && !reducedRef.current) setAirFrame(data.frame);
        }
        setTick((t) => t + 1);
      } else if (data.type === "done") { inflight.current = null; pump(); }
    };
    pump();
    return () => { w.terminate(); worker.current = null; inflight.current = null; };
  }, []);
  const reducedRef = useRef(reduced); reducedRef.current = reduced;

  const paintParams = (reference: boolean): PaintParams => ({ width: res.W, height: res.H, fov, center, eye, D, H, xFar: X_FAR, scene, sol, sun, sunEl: sunEl0, useRGB, surfaceBlend, hasSprite: !!sprites[scene], reference, profile, Ps });
  const traceKey = JSON.stringify({ profile, N, mode, Ps, eye, D, fov, center, useRGB, shimmer, airAmplitude, airWavelength, airThermal, W: res.W, H: res.H, nRays, Hobj: H, scene, mask: sprites[scene] ? 1 : 0 });
  const paintKey = JSON.stringify({ sol, sun, sunEl0, surfaceBlend });
  const sentTrace = useRef("");
  useEffect(() => {
    const draw = { D, H, fov, scene };
    if (sentTrace.current !== traceKey) {
      sentTrace.current = traceKey;
      request("main", shimmer ? AIR_FRAMES : 1, draw, (id) => ({ type: "trace", id, G: layersG, R: layersR, B: layersB, frames: shimmer ? AIR_FRAMES : 1, paint: paintParams(false), fan: { n: nRays, segLen: Math.max(50, D / 110), H, objectMask: Array.from(objectMask) } }));
    } else request("main", shimmer ? AIR_FRAMES : 1, draw, (id) => ({ type: "paint", id, paint: paintParams(false) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traceKey, paintKey]);
  const wantRef = compare || showReference;
  const refKey = JSON.stringify({ eye, D, fov, center, W: res.W, H: res.H, sol, sun, sunEl0, scene, Hobj: H, mask: sprites[scene] ? 1 : 0 });
  useEffect(() => {
    if (!wantRef) return;
    const vacuum: Layers = { ...layersG, motion: undefined, n: layersG.n.map(() => 1), nb: layersG.nb.map(() => 1), continuous: true };
    request("ref", 1, { D, H, fov, scene }, (id) => ({ type: "trace", id, G: vacuum, R: null, B: null, frames: 1, paint: paintParams(true) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantRef, refKey]);
  useEffect(() => { if (!shimmer) { setAirFrame(0); setAirPlay(false); } }, [shimmer]);

  /* ---- l'instantané affiché et ses rayons ---- */
  const frameSet = frames.current.map;
  const current: Frame | null = frameSet.get(airFrame) ?? (frameSet.size ? [...frameSet.values()].at(-1)! : null) ?? lastShown.current;
  if (current) lastShown.current = current;
  const rows: RowSet | null = current?.rows ?? null;
  const fan = current?.fan ?? null;
  const allFramesReady = shimmer && frameSet.size === AIR_FRAMES && frames.current.id === (inflight.current?.id ?? frames.current.id);

  /* ---- animation des ondulations ---- */
  useEffect(() => {
    if (!shimmer || !airPlay || !visible || reduced || ready < AIR_FRAMES) return;
    let frame = 0, last = performance.now(), elapsed = 0;
    const step = (now: number) => {
      if (!document.hidden) { elapsed += Math.min(.25, (now - last) / 1000); const period = 1 / (airFrequency * AIR_FRAMES); if (elapsed >= period) { const advance = Math.floor(elapsed / period); elapsed -= advance * period; setAirFrame((i) => (i + advance) % AIR_FRAMES); } }
      last = now; frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step); return () => cancelAnimationFrame(frame);
  }, [shimmer, airPlay, visible, reduced, ready, airFrequency]);

  /* ---- Soleil : hauteur vraie, éventuellement animée ---- */
  const sunEl = sunEl0;
  useEffect(() => {
    if (!sun || !sunset || !visible || reduced) return;
    let frame = 0, last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.08, (now - last) / 1000);
      if (now - last >= 65) { if (!document.hidden) setSunEl0((v) => Math.max(-1.4, v - SUNSET_RATE * dt)); last = now; }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step); return () => cancelAnimationFrame(frame);
  }, [sun, sunset, visible, reduced]);
  useEffect(() => { if (sunEl0 <= -1.4) setSunset(false); }, [sunEl0]);

  /* ---- métriques ---- */
  const audit = useMemo(() => rows ? ({
    unresolved: rows.G.filter((h) => h.kind === "unresolved").length,
    failed: rows.G.filter((h) => h.termination === "limit").length,
    error: rows.G.reduce((m, h) => Math.max(m, h.errorEstimate ?? 0), 0),
    drift: rows.G.reduce((m, h) => Math.max(m, h.invariantDrift ?? 0), 0),
  }) : null, [rows]);
  const g0 = indexGradientAt(profile, 0.05, 0.1, Ps);
  const curvR = 1 / Math.max(1e-12, Math.abs(g0));
  const n0 = airIndex(tempAt(profile, 0), 0, LAMBDA_REF, Ps);
  const geometricElevation = (z: number) => toDeg(Math.atan2(z - eye - 2 * (R_EARTH + z) * Math.sin(D / (2 * R_EARTH)) ** 2, (R_EARTH + z) * Math.sin(D / R_EARTH)));
  const geoTop = geometricElevation(H);
  const geoBot = geometricElevation(0);
  const dip = -toDeg(Math.acos(R_EARTH / (R_EARTH + eye)));
  const horizonGeo = R_EARTH * Math.acos(R_EARTH / (R_EARTH + eye));
  const ductList = useMemo(() => ducts(profileDrawn, Ps), [profileDrawn, Ps]);
  const images = useMemo(() => {
    if (!rows) return null;
    const measured = resolvedImages(rows.G, H);
    return { ...measured, top: measured.topRow === null ? -Infinity : eps(measured.topRow) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, H, fov, center, res.H]);
  const liftRaw = images && Number.isFinite(images.top) ? (images.top - geoTop) * 60 : NaN;
  const lift = Math.abs(liftRaw) < 0.05 ? 0 : liftRaw;
  const reg = regime(profile);
  const skyBelow = useMemo(() => !!rows && rows.G.some((h, r) => h.kind === "sky" && eps(r) < dip && h.yMin < eye - .05), [rows, eye, dip, center, fov, res.H]);
  const sunStats = useMemo(() => {                 // diamètre vertical apparent du Soleil (colonne de son centre)
    if (!sun || !rows) return null;
    let first = -1, last = -1, elTop = NaN;
    for (let r = 0; r < rows.G.length; r++) {
      const h = rows.G[r]!; if (h.kind !== "sky") continue;
      const m = sunMask(trueElevation(h, LAMBDA_REF, profile, Ps, eye, X_FAR), SUN_LAT, sunEl);
      if (m > 0) { if (first < 0) { first = r; elTop = eps(r); } last = r; }
    }
    if (first < 0) return { visible: false, diam: 0, flat: 0, elTop: NaN };
    const diam = (last - first + 1) * (fov / (rows.G.length - 1));
    return { visible: true, diam, flat: diam / (2 * SUN_R), elTop };
  }, [rows, sun, sunEl, fov, center, profile, Ps, eye]);
  const displayImages = useMemo(() => showReference && refFrame.current ? resolvedImages(refFrame.current.rows.G, H) : images, [showReference, H, images, tick]);

  /* ---- composition sur le canvas visible ---- */
  useEffect(() => {
    const cv = canvas.current; if (!cv) return;
    if (cv.width !== res.W || cv.height !== res.H) { cv.width = res.W; cv.height = res.H; }
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const source = showReference && refFrame.current ? refFrame.current : current; if (!source) return;
    const fc = fadeCanvas.current;
    if (fc) {
      if (fc.width !== res.W || fc.height !== res.H) { fc.width = res.W; fc.height = res.H; }
      const fctx = fc.getContext("2d"); fctx?.clearRect(0, 0, res.W, res.H);
      if (shimmer && airPlay && allFramesReady && !compare && !showReference) { fctx?.drawImage(cv, 0, 0); fc.style.transition = "none"; fc.style.opacity = "1"; requestAnimationFrame(() => { fc.style.transition = `opacity ${Math.min(220, 1000 / (AIR_FRAMES * airFrequency))}ms linear`; fc.style.opacity = "0"; }); }
      else fc.style.opacity = "0";
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(source.raster, 0, 0, source.width, source.height, 0, 0, res.W, res.H);
    if (compare && refFrame.current) {
      const edge = Math.round(res.W * split / 100);
      if (edge > 0) ctx.drawImage(refFrame.current.raster, 0, 0, Math.round(refFrame.current.width * split / 100), refFrame.current.height, 0, 0, edge, res.H);
    }
  }, [tick, airFrame, compare, split, showReference, res, shimmer, airPlay, allFramesReady, airFrequency, current]);

  /* ---- repères et curseur : sur un calque à la résolution de l'écran, textes ≥ 11 px ---- */
  useEffect(() => {
    const ov = overlay.current; if (!ov) return;
    const { cssW: CW, cssH: CH, dpr } = res;
    const pw = Math.round(CW * dpr), ph = Math.round(CH * dpr);
    if (ov.width !== pw || ov.height !== ph) { ov.width = pw; ov.height = ph; }
    const ctx = ov.getContext("2d"); if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, CW, CH);
    const vg = ctx.createRadialGradient(CW / 2, CH / 2, CH * 0.55, CW / 2, CH / 2, CW * 0.72);
    vg.addColorStop(0, "rgba(5,8,17,0)"); vg.addColorStop(1, "rgba(5,8,17,.10)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, CW, CH);
    const band = 42, font = "11px JetBrains Mono, ui-monospace, monospace";
    const yOf = (e: number) => (0.5 - (e - center) / fov) * (CH - 1);
    const pill = (text: string, x: number, y: number, color: string, align: CanvasTextAlign = "left") => {
      ctx.font = font; ctx.textBaseline = "middle";
      const w = ctx.measureText(text).width + 10, h = 17;
      let x0 = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
      x0 = clamp(x0, band + 4, CW - w - 4); const y0 = clamp(y - h / 2, 2, CH - h - 2);
      ctx.fillStyle = "rgba(5,8,17,.72)"; ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = color; ctx.textAlign = "left"; ctx.fillText(text, x0 + 5, y0 + h / 2 + 0.5);
    };
    // échelle angulaire, à gauche
    ctx.fillStyle = "rgba(5,8,17,.58)"; ctx.fillRect(0, 0, band, CH);
    ctx.font = font; ctx.textBaseline = "middle";
    const step = fov > 1.6 ? 0.5 : fov > 0.8 ? 0.2 : 0.1;
    for (let e = Math.ceil((center - fov / 2) / step) * step; e <= center + fov / 2 + 1e-9; e += step) {
      const y = yOf(e); const major = Math.abs(Math.round(e / step)) % 2 === 0 || step >= 0.5;
      ctx.strokeStyle = "rgba(244,236,216,.6)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(band - 6, Math.round(y) + 0.5); ctx.lineTo(major ? band : band - 3, Math.round(y) + 0.5); ctx.stroke();
      if (major && y > 8 && y < CH - 8) { ctx.fillStyle = "rgba(244,236,216,.9)"; ctx.textAlign = "right"; ctx.fillText(`${e > 1e-9 ? "+" : ""}${fmt(Math.abs(e) < 1e-9 ? 0 : e, 1)}°`, band - 9, y); }
    }
    if (reperes) {
      ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
      const fovH = fov * ASPECT;
      const yT = yOf(geoTop), yB = yOf(geoBot), halfW = CW * ((sprites[scene]?.half ?? PROBE[scene].half) * H) / (D * toRad(fovH));
      ctx.strokeStyle = "rgba(243,217,138,.8)"; ctx.strokeRect(CW / 2 - halfW, yT, halfW * 2, yB - yT);
      pill("position réelle · sans atmosphère", Math.max(band + 6, CW / 2 - halfW), yT > 14 ? yT - 11 : yB + 11, "#f3d98a");
      const yH = yOf(dip); ctx.strokeStyle = "rgba(127,211,255,.6)"; ctx.beginPath(); ctx.moveTo(band, yH); ctx.lineTo(CW, yH); ctx.stroke();
      pill(`horizon géométrique · ${fmt(dip * 60, 1)}′ · ${fmt(horizonGeo / 1000, 1)} km`, band + 6, yH - 11, "#9fe0ff");
      const y0 = yOf(0); ctx.strokeStyle = "rgba(244,236,216,.35)"; ctx.beginPath(); ctx.moveTo(band, y0); ctx.lineTo(CW, y0); ctx.stroke();
      pill("horizontale de l’œil · 0°", CW - 6, y0 - 11, "#e7dcc1", "right");
      if (sun) {
        const ySun = yOf(sunEl), xSun = (SUN_LAT / fovH + 0.5) * CW, rPx = SUN_R / fov * (CH - 1);
        ctx.strokeStyle = "rgba(255,230,170,.7)"; ctx.beginPath(); ctx.arc(xSun, ySun, rPx, 0, Math.PI * 2); ctx.stroke();
        pill(`Soleil vrai · ${sunEl >= 0 ? "+" : ""}${fmt(sunEl, 2)}°`, xSun + rPx + 6, ySun, "#ffe6aa");
      }
      ctx.setLineDash([]);
    }
    if (hover !== null) {
      const y = hover * (CH - 1), e = eps(hover * (res.H - 1));
      ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(band, Math.round(y) + 0.5); ctx.lineTo(CW, Math.round(y) + 0.5); ctx.stroke();
      pill(`${e >= 0 ? "+" : ""}${fmt(e, 3)}°`, band + 6, y - 12, "#ffffff");
      if (!compare) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(hoverX * CW, y, 4, 0, Math.PI * 2); ctx.stroke(); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, hover, hoverX, reperes, compare, fov, center, geoTop, geoBot, dip, horizonGeo, sun, sunEl, scene, H, D, sprites]);

  /* ---- rayon survolé (un seul tracé, sur le fil principal) ---- */
  const hoverHit = useMemo(() => hover === null || showReference ? null : trace(layersNow, eye, toRad(eps(hover * (res.H - 1))), D, X_FAR, true, D / 90), [hover, showReference, layersNow, eye, D, fov, center, res.H]);
  const hoverEps = hover === null ? null : eps(hover * (res.H - 1));
  const hoverOnObject = !!hoverHit && hoverHit.hasD && hoverHit.yD >= 0 && hoverHit.yD <= H * 1.02 && objectAt(toRad((hoverX - 0.5) * fov * ASPECT) * D, hoverHit.yD);
  const describe = (h: Hit, e: number): Seg[] => {
    const appY = straightAltitude(eye, toRad(e), D);
    const turns: Seg[] = h.turns && h.turns.length ? [{ t: ` · ${h.turns.length} rebroussement${h.turns.length > 1 ? "s" : ""}` }] : [];
    if (hoverOnObject) return [{ t: "vient de l’objet, à " }, { t: `${fmt(h.yD, 1)}${NBSP}m`, b: true }, { t: " de hauteur — l’œil le croit à " }, { t: `${fmt(appY, 1)}${NBSP}m`, b: true }, ...(appY < 0 ? [{ t: ", " }, { t: "sous le sol", em: true }] : []), ...turns];
    if (h.kind === "ground") return [{ t: "vient " }, { t: sol === "mer" ? "de la mer" : sol === "route" ? "de la route" : "du sable", b: true }, { t: ", à " }, { t: `${fmt(h.xg / 1000, h.xg < 2000 ? 2 : 1)}${NBSP}km`, b: true }, ...(h.hasD ? [{ t: " (derrière l’objet)" }] : []), ...turns];
    if (h.kind === "unresolved") return [{ t: "n’a pas de source établie" }, { t: `${NBSP}: le calcul du trajet n’a pas convergé vers le sol ou le ciel` }];
    return [{ t: "vient du " }, { t: "ciel", b: true }, ...(h.yMin < eye - .05 ? [{ t: " après avoir frôlé le sol à " }, { t: `${fmt(h.yMin, 2)}${NBSP}m`, b: true }] : []), ...(e < 0 ? [{ t: " — regardé " }, { t: "vers le bas", em: true }, { t: `${NBSP}: c’est le ciel qui fait la «${NBSP}flaque${NBSP}»` }] : []), ...turns];
  };
  const readSegs: Seg[] | null = hoverHit && hoverEps !== null ? [{ t: "Ligne visée à " }, { t: `${hoverEps >= 0 ? "+" : ""}${fmt(hoverEps, 3)}°`, b: true }, { t: `${NBSP}: ce rayon ` }, ...describe(hoverHit, hoverEps), { t: "." }] : null;
  const pickRay = (e: number) => { setHover(clamp(.5 - (e - center) / fov, 0, 1)); setHoverX(.5); setPinned(true); };

  /* ---- vue de côté : cadrage ---- */
  const Xmax = wholePath ? Math.max(X_FAR, hoverHit?.end?.x ?? 0, ...(fan ?? []).map(f => f.pts.at(-1)?.x ?? 0)) : D * 1.12;
  const Ymax = wholePath ? 420 : Math.max(cut, 0.5);
  const yLo = sideRound ? -(R_EARTH * 2 * Math.sin(Xmax / R_EARTH / 2) ** 2) : 0;
  const exag = ((SV.b - SV.t) / (Ymax - yLo)) / ((SV.r - SV.l) / Xmax);
  const nodeT = profileNodes(profile);
  const Tlo = Math.min(...nodeT), Thi = Math.max(...nodeT);
  const autoMin = Math.min(-5, Math.floor(Tlo / 5) * 5 - 5);
  const Tmin = dragScale.current?.min ?? autoMin, Tmax = dragScale.current?.max ?? Math.max(autoMin + 25, Math.ceil(Thi / 5) * 5 + 5);
  const onProfMove = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (drag === null || !profSvg.current) return;
    const matrix = profSvg.current.getScreenCTM(); if (!matrix) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const T = Tmin + (point.x - PV.l) / (PV.r - PV.l) * (Tmax - Tmin);
    setNodes((prev) => { const q = (prev ?? profileNodes(profile)).slice(); q[drag] = clamp(Math.round(T * 2) / 2, -15, 75); return q; });
    setPreset("perso");
  }, [drag, Tmin, Tmax, profile]);
  const onProfUp = useCallback(() => { setDrag(null); dragScale.current = null; }, []);
  const onProfDown = useCallback((i: number, e: React.PointerEvent<SVGGElement>) => { dragScale.current = { min: Tmin, max: Tmax }; setDrag(i); (e.currentTarget as Element).setPointerCapture?.(e.pointerId); }, [Tmin, Tmax]);
  const nudge = useCallback((i: number, dT: number) => { setNodes((prev) => { const q = (prev ?? profileNodes(profile)).slice(); q[i] = clamp(q[i]! + dT, -15, 75); return q; }); setPreset("perso"); }, [profile]);
  const strongest = useMemo(() => {                // la couche la plus courbante : flèche explicative
    let best = { z: 0, g: 0 };
    for (let z = 0.05; z < Y_TOP; z += 0.1) { const g = indexGradientAt(profileDrawn, z, 0.1, Ps); if (Math.abs(g) > Math.abs(best.g)) best = { z, g }; }
    return best;
  }, [profileDrawn, Ps]);

  /* ---- textes ---- */
  const objName = scene === "bateau" ? "du cargo" : scene === "phare" ? "du phare" : scene === "palmiers" ? "des palmiers" : "du camion";
  const ductTxt = ductList.length ? ductList.map((d) => `${fmt(d.z1, 1)}–${fmt(d.z2, 0)}${NBSP}m`).join(", ") : "aucun";
  const imgTxt = images ? <>{images.n} image{images.n > 1 ? "s" : ""}{NBSP}: {images.droites} droite{images.droites > 1 ? "s" : ""}, {images.inv} inversée{images.inv > 1 ? "s" : ""}.</> : <>Image en cours de calcul.</>;
  const sunTxt = sun && sunStats ? <>{sunStats.visible ? <> Le disque solaire couvre {fmt(sunStats.diam * 60, 1)}′ dans le champ. La dispersion sépare ses bords colorés{NBSP}; la couleur réelle d’un rayon vert dépend aussi de l’extinction atmosphérique.</> : <> Le Soleil est hors du champ ou sous l’horizon.</>}</> : null;
  const readTxt = <>{reg === "inferieur"
    ? <>Près du sol chaud, l’air est moins dense et son indice plus faible. Les rayons rasants se redressent. L’œil les prolonge en ligne droite{NBSP}: le ciel et une image inversée de l’objet peuvent apparaître sous l’objet réel.</>
    : reg === "superieur" ? <>Une inversion thermique peut courber les rayons vers le bas et faire apparaître un objet au-dessus de sa position géométrique. Une couche mince et forte peut produire plusieurs images, parfois inversées{NBSP}: la Fata Morgana.</>
    : <>La courbure dépend du gradient d’indice le long du trajet. Comparez avec le témoin sans réfraction pour distinguer le déplacement de l’image de son éventuel dédoublement.</>}
    {" "}{imgTxt} Le comptage concerne les images résolues dans le champ actuel.{sunTxt}</>;
  const caveat = (mode !== "c" ? `avec ${N} couches à indice constant, les rayons rasants (pente < √(2Δn/n) ≈ ${fmt(toDeg(Math.sqrt(2 * Math.abs(layersG.nb[1]! - layersG.nb[0]!))), 3)}°) se piègent entre deux marches par réflexions totales successives${NBSP}: c’est un artefact du découpage, qui disparaît en mode continu. ` : "")
    + `atmosphère sèche, 2D, initialement stratifiée${NBSP}; indice de l’air par la formule de Ciddor (1996) mise à l’échelle de la densité, humidité ignorée${NBSP}; dispersion calculée pour le Soleil seulement${NBSP}; pas de diffraction${NBSP}; au-delà de 120${NBSP}km, retour progressif (sur 10${NBSP}km) à une atmosphère standard${NBSP}; au-dessus de 400${NBSP}m, raccord à la réfraction de Bennett (1982)${NBSP}; couleurs du Soleil illustratives (trois longueurs d’onde, sans extinction)${NBSP}; ondulations synthétiques, sans mécanique des fluides. Le détail des hypothèses est dans «${NBSP}Mesures & méthode${NBSP}».`;
  const stageAria = "Image reconstruite : chaque ligne correspond à un rayon remonté depuis l’œil à travers les couches d’air, jusqu’au ciel, au sol ou à l’objet. Flèches haut et bas pour choisir une ligne, Entrée pour la fixer, Échap pour effacer.";
  const airStatus = workerError ? "Animation indisponible" : busy && shimmer && ready < AIR_FRAMES ? `Précalcul des ondulations · ${ready}/${AIR_FRAMES}` : airPlay ? "Ondulations en lecture" : "Ondulations en pause";
  const inversionPreset = lastPreset.current === "mer" || lastPreset.current === "fata";
  if (typeof location !== "undefined" && location.search.includes("l34debug")) (window as unknown as { __l34?: unknown }).__l34 = { visible, ready, busy, airPlay, shimmer, reduced, airFrame, frames: frames.current.map.size, frameId: frames.current.id, inflight: inflight.current?.id ?? null, res };

  return (
    <dialog open ref={root} aria-label="Atelier Les mirages" onCancel={(e) => { e.preventDefault(); setExpanded(false); }} onClick={(e) => { if (expanded && e.target === root.current) setExpanded(false); }} className={`mirage-lab${expanded ? " is-expanded" : ""}`}>
    <VizFrame
      id="L34"
      title="Les mirages"
      question="Le paysage est réel. Le chemin de sa lumière change tout."
      reading={showReference ? <>Ce témoin conserve la courbure terrestre et neutralise la déviation des rayons par l’air. Revenez à l’atmosphère simulée pour retrouver ses images et ses trajets lumineux.</> : readTxt}
      caveat={caveat}
      stats={<>
        <Metric label="Air au ras du sol" value={fmt(tempAt(profile, 0), 1)} unit="°C" />
        <Metric label="Distance" value={fmt(D / 1000, 1)} unit="km" />
        <Metric label="Images dans le champ" value={displayImages ? displayImages.n : "…"} unit={displayImages?.inv ? `dont ${displayImages.inv} inversée${displayImages.inv > 1 ? "s" : ""}` : ""} />
      </>}
    >
      <div className="mirage-toolbar"><span>01 — Choisir une expérience</span><button type="button" className="mirage-text-btn mirage-expand" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}><Glyph g={expanded ? "↙" : "⤢"} />{expanded ? "Réduire" : "Agrandir l’atelier"}</button></div>
      <div className="mirage-presets" role="group" aria-label="Expériences de mirages">
        {(["route", "desert", "mer", "fata", "calme"] as PresetId[]).map((id, i) => <button key={id} type="button" className="mirage-preset" aria-pressed={preset === id} onClick={() => applyPreset(id)}>
          <PresetArt id={id} /><span className="mirage-preset__number" aria-hidden="true">0{i + 1}</span><strong>{PRESETS[id].short}</strong><small>{PRESET_CAPTIONS[id]}</small>
        </button>)}
      </div>
      <div className="mirage-intro"><span className="mirage-regime">{reg === "inferieur" ? "Mirage inférieur" : reg === "superieur" ? "Inversion thermique" : preset === "calme" ? "Atmosphère standard" : "Profil d’air"}{preset === "perso" ? " · personnalisé" : ""}</span><p>{reg === "inferieur" ? `La flaque au loin${NBSP}? Du ciel dont la lumière a frôlé le sol chaud.` : reg === "superieur" ? "Des rayons courbés vers la mer peuvent soulever et dédoubler le paysage." : "Comparez la scène avec et sans réfraction pour isoler l’effet de ce profil d’air."}</p></div>
      <div className="lv-mir">
        {/* ---------- vue de l'observateur ---------- */}
        <div className="lv-mir__pane lv-mir__obs">
          <div className="lv-mir__title"><span><b>Vue de l’observateur</b> · ce que l’œil reçoit, ligne par ligne{useRGB ? " · trois longueurs d’onde" : ""}</span><span>champ {fmt(fov, 1)}° × {fmt(fov * ASPECT, 1)}° · {preset === "perso" ? (nodes ? "profil dessiné" : "profil personnalisé") : PRESETS[preset].label}</span></div>
          <div className="mirage-observation-tools">
            <div className="mirage-view-switch" role="group" aria-label="Mode d’observation">
              <button type="button" aria-pressed={!showReference} onClick={() => setReferenceMode(false)}>Atmosphère simulée</button>
              <button type="button" aria-pressed={showReference} onClick={() => setReferenceMode(true)}>Témoin sans réfraction</button>
            </div>
            <Toggle label="Comparer au témoin" on={compare} onChange={setCompareMode} />
            <button type="button" className={`lv__toggle${annotations && !sun ? " is-on" : ""}`} aria-pressed={annotations && !sun} disabled={sun} title={sun ? "Les repères d’images sont masqués tant que le Soleil est affiché" : undefined} onClick={() => setAnnotations(!annotations)}><span aria-hidden="true">{annotations && !sun ? "◉" : "◎"}</span> Identifier les images</button>
            <button type="button" className="mirage-text-btn" aria-pressed={sun} onClick={() => toggleSun(!sun)}><Glyph g="☼" />{sun ? "Masquer le Soleil" : "Afficher le Soleil"}</button>
          </div>
          <div className="mirage-viewport" ref={viewport} style={{ cursor: compare ? "col-resize" : "crosshair" }}
            onPointerDown={(e) => { if (!compare) return; e.currentTarget.setPointerCapture(e.pointerId); const b = e.currentTarget.getBoundingClientRect(); setSplit(clamp((e.clientX - b.left) / b.width * 100, 0, 100)); }}
            onPointerMove={(e) => { if (!compare || !e.currentTarget.hasPointerCapture(e.pointerId)) return; const b = e.currentTarget.getBoundingClientRect(); setSplit(clamp((e.clientX - b.left) / b.width * 100, 0, 100)); }}>
          <canvas ref={canvas} width={res.W} height={res.H} className="lv-mir__canvas" role="slider" aria-label={stageAria} aria-describedby="mirage-inspection-help" aria-orientation="vertical"
            aria-valuemin={Math.round((center - fov / 2) * 1000) / 1000} aria-valuemax={Math.round((center + fov / 2) * 1000) / 1000} aria-valuenow={hoverEps === null ? undefined : Math.round(hoverEps * 1000) / 1000} aria-valuetext={readSegs ? plain(readSegs) : "aucune ligne choisie"} tabIndex={0}
            onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); if (!pinned && !compare && !showReference) { setHover(clamp((e.clientY - b.top) / b.height, 0, 1)); setHoverX(clamp((e.clientX - b.left) / b.width, 0, 1)); } }}
            onPointerLeave={() => { if (!pinned) setHover(null); }}
            onClick={(e) => { if (compare || showReference) return; const b = e.currentTarget.getBoundingClientRect(); setHover(clamp((e.clientY - b.top) / b.height, 0, 1)); setHoverX(clamp((e.clientX - b.left) / b.width, 0, 1)); setPinned(!pinned); }}
            onKeyDown={(e) => {
              if (compare || showReference) return;
              if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); setPinned(true); setHover((v) => clamp((v ?? 0.5) + (e.key === "ArrowUp" ? -0.01 : 0.01), 0, 1)); }
              if (e.key === "Escape" && hover !== null) { e.preventDefault(); e.stopPropagation(); setPinned(false); setHover(null); }
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPinned(!pinned); setHover((v) => v ?? 0.5); }
            }} />
          <canvas ref={fadeCanvas} className="mirage-frame-fade" aria-hidden="true" />
          <canvas ref={overlay} className="mirage-overlay" aria-hidden="true" />
          {compare && <><span className="mirage-compare-label left">Témoin sans réfraction</span><span className="mirage-compare-label right">Avec l’atmosphère</span><div className="mirage-divider" style={{ left: `${split}%` }}><span aria-hidden="true">↔</span></div></>}
          {annotations && !compare && !showReference && !sun && images && images.branches.map((b, i) => <div key={i} className={`mirage-branch ${b.dir < 0 ? "is-inverted" : ""}`} style={{ top: `${b.first / res.H * 100}%`, height: `${(b.last - b.first + 1) / res.H * 100}%` }}><span>{i + 1}</span></div>)}
          {showReference && <span className="mirage-reference-label">Témoin · Terre courbe, aucune déviation par l’air</span>}
          {(busy || !rows) && <span className="mirage-status-pill" role="status"><i />{rows ? "Recalcul…" : "Calcul de l’image…"}</span>}
          {textureError && <span className="mirage-resolution">Textures indisponibles · silhouettes de secours</span>}
          {!compare && <span className="mirage-scene-label">{SCENES.find((s) => s.value === scene)?.label} · {fmt(D / 1000, 1)}{NBSP}km</span>}
          </div>
          {shimmer && <div className="mirage-air-status">
            <span>{airStatus} · t{NBSP}= {fmt(airTime, 1)}{NBSP}s{airAmplitude === 0 && airThermal === 0 ? " · amplitudes nulles" : ""}{reduced ? " · mouvement réduit" : ""}</span>
            <span className="mirage-air-status__b">
              <button type="button" disabled={reduced || workerError || ready < AIR_FRAMES} onClick={() => playAir(!airPlay)}>{airPlay ? "Pause" : "Lecture"}</button>
              <button type="button" disabled={ready < 2} onClick={() => { setAirPlay(false); setAirFrame((i) => { const n = frames.current.map.size; let k = (i + 1) % AIR_FRAMES, guard = 0; while (!frames.current.map.has(k) && guard++ < AIR_FRAMES) k = (k + 1) % AIR_FRAMES; return n ? k : 0; }); }}>Image suivante</button>
            </span>
          </div>}
          {annotations && !compare && !showReference && !sun && images && <div className="mirage-image-key" aria-label="Images calculées">
            <span>Lecture de l’image</span>{images.branches.map((b, i) => <button type="button" key={i} className={b.dir < 0 ? "is-inverted" : ""} onClick={() => {
              let target = Math.round((b.first + b.last) / 2), xx = .5;
              outer: for (let r = target; r <= b.last; r++) for (let x = .25; x <= .75; x += .005) {   // viser une partie opaque de l'objet, pas la boîte vide autour
                const h = rows!.G[r]!; if (h.hasD && objectAt(toRad((x - .5) * fov * ASPECT) * D, h.yD)) { target = r; xx = x; break outer; }
              }
              setHover(target / (res.H - 1)); setHoverX(xx); setPinned(true);
            }}><b aria-hidden="true">{i + 1}</b>{b.dir < 0 ? "Image inversée" : "Image droite"}<small>{b.lo > H * .15 || b.hi < H * .85 ? "partielle" : ""}</small></button>)}
            {skyBelow && <button type="button" onClick={() => { const candidates = rows!.G.map((h, i) => eps(i) < dip && h.kind === "sky" && h.yMin < eye - .05 && !(h.hasD && objectAt(toRad(.22 * fov * ASPECT) * D, h.yD)) ? i : -1).filter((i) => i >= 0); const r = candidates[Math.floor(candidates.length * .8)] ?? -1; if (r >= 0) { setHover(r / (res.H - 1)); setHoverX(.72); setPinned(true); } }}><b className="sky" aria-hidden="true">↗</b>La flaque de ciel</button>}
          </div>}
          {compare && <div className="mirage-compare-control"><Range label="Séparation témoin / atmosphère" min={0} max={100} step={1} value={split} unit="%" onChange={setSplit} /><p>Même objet, même Terre courbe. À gauche, les rayons ne sont plus déviés par l’air.</p></div>}
          {sun && <div className="mirage-sunset-controls"><Range label="Hauteur vraie du Soleil" value={sunEl0} min={-1.4} max={1.2} step={.01} unit="°" onChange={(v) => { setSunEl0(v); setSunset(false); }} format={(v) => `${v >= 0 ? "+" : ""}${fmt(v, 2)}`} />{!reduced && <button type="button" className="mirage-text-btn" aria-pressed={sunset} onClick={() => { if (sunEl0 <= -1.4) setSunEl0(-.45); setSunset(!sunset); }}><Glyph g={sunset ? "Ⅱ" : "▷"} />{sunset ? "Pause" : "Animer le coucher"}</button>}<span>Coucher accéléré ×12 (par rapport au coucher le plus rapide, à l’équateur)</span></div>}
          <div className="mirage-inspection-help" id="mirage-inspection-help">{showReference ? "Vue témoin · revenez à l’atmosphère simulée pour suivre les rayons." : compare ? "Glissez le séparateur sur l’image, ou réglez-le avec le curseur ci-dessus." : pinned ? "Rayon fixé · cliquez pour libérer · Échap pour effacer" : "Explorez l’image · cliquez ou touchez pour fixer un rayon · clavier ↑ ↓"}</div>
          <div className="lv-mir__read">
            {showReference ? <span>Le profil d’air est neutralisé. Le cadrage, la distance, l’objet et la courbure de la Terre sont identiques{NBSP}: observez ce qui disparaît ou se déplace.</span> : readSegs
              ? <span><Segs segs={readSegs} /></span>
              : <span>Chaque ligne de l’image correspond à un trajet dans la coupe. {images && images.n > 1 ? <>Ici l’objet apparaît <b>{images.n} fois</b>.</> : skyBelow ? <>Le ciel apparaît <b>sous</b> l’objet{NBSP}: c’est la flaque.</> : images && images.n === 0 ? <>Objet non résolu dans ce champ. Ajustez la visée ou le champ vertical dans les réglages avancés.</> : images ? <>Une image résolue{Number.isFinite(lift) && Math.abs(lift) > 0.2 ? <>, dont le bord haut est déplacé de <b>{lift > 0 ? "+" : ""}{fmt(lift, 1)}′</b></> : null}.</> : null}{sun && sunStats?.visible ? <> Soleil{NBSP}: <b>{fmt(sunStats.diam * 60, 0)}′</b> de haut pour 32′ réels.</> : null}</span>}
          </div>
          <p className="mirage-sr" aria-live="polite">{pinned && readSegs ? plain(readSegs) : ""}</p>
        </div>

        <div className="mirage-quick">
          <div><span className="mirage-step">02 — Modifier l’atmosphère</span><p>Changez une seule chose. Observez ce qui bouge.</p></div>
          {nodes ? <button type="button" className="mirage-text-btn" onClick={() => { setNodes(null); }}>Revenir au profil paramétrique</button> : <Range label={inversionPreset ? "Inversion · air chaud au-dessus" : "Écart sol − air"} value={inversionPreset ? param.aInv : param.dTs} min={inversionPreset ? 0 : -15} max={inversionPreset ? 20 : 50} step={0.5} unit="°C" onChange={(v) => setP(inversionPreset ? { aInv: v } : { dTs: v })} format={(v) => `${v > 0 ? "+" : ""}${fmt(v, 1)}`} />}
          <Range label="Hauteur de l’œil" value={eye} min={0.2} max={30} step={0.1} unit="m" onChange={(v) => { setEye(v); setPreset("perso"); }} format={(v) => fmt(v, 1)} />
          {lastPreset.current === "fata" && !nodes && <Range label="Inversion · épaisseur" value={param.dInv} min={.5} max={20} step={.5} unit="m" onChange={(v) => setP({ dInv: v })} format={(v) => fmt(v, 1)} />}
          <p className="mirage-mission">{nodes ? "Profil dessiné à la main : déplacez les nœuds du profil d’air, l’image suit." : lastPreset.current === "route" ? `Ramenez l’écart à 0${NBSP}°C${NBSP}: l’image inversée et la flaque disparaissent.` : lastPreset.current === "desert" ? "Relevez votre regard : le mirage se déplace. Il ne révèle aucun point d’eau." : lastPreset.current === "fata" ? "Épaississez l’inversion : les images se compriment, se rejoignent ou disparaissent." : lastPreset.current === "mer" ? "Annulez l’inversion pour voir le navire redescendre." : "Une atmosphère standard dévie encore légèrement les rayons. Comparez-la au témoin."}</p>
          <button type="button" className="mirage-text-btn" onClick={() => applyPreset(lastPreset.current)}><Glyph g="↺" />Revenir au préréglage</button>
        </div>
        <div className="mirage-diagnostic-heading"><span>03 — Suivre la lumière</span><span>Image et rayons sont couplés</span></div>
        {/* ---------- profil d'air ---------- */}
        <div className="lv-mir__pane lv-mir__prof">
          <div className="lv-mir__title"><span><b>Profil d’air{motionNow ? " de référence" : ""}</b> · {nodes ? "dessiné à la main" : "paramétrique"} · glissez les nœuds</span></div>
          <div className="lv-mir__svgbox">
            <ProfileEditor profile={profileDrawn} nodes={!!nodes} layersG={layersDrawn} mode={mode} ductList={ductList} eye={eye} Ps={Ps} Tmin={Tmin} Tmax={Tmax} Tlo={Tlo} Thi={Thi} drag={drag} scale={profScale} strongest={strongest} svgRef={profSvg} onMove={onProfMove} onUp={onProfUp} onDown={onProfDown} onNudge={nudge} />
          </div>
          <div className="mirage-inspection-help">Hauteurs dilatées près du sol · nœuds réglables au clavier et au toucher.</div>
        </div>

        {/* ---------- vue de côté ---------- */}
        <div className="lv-mir__pane lv-mir__side">
          <div className="lv-mir__title"><span><b>Vue de côté</b> · {sideRound ? "Terre courbe" : "sol déroulé (repère du calcul)"}{view.zoom !== 1 ? ` · zoom ×${fmt(view.zoom, 1)}` : ""}</span><span>hauteurs ×{fmt(exag, 0)} · {mode === "c" ? "optique sphérique" : `${N} couches · approximation pédagogique`}</span></div>
          <div className="mirage-ray-legend">
            <span><i style={{ background: rayColor("obj", sol), opacity: rayOpacity("obj") }} />Objet</span>
            <span><i style={{ background: rayColor("sky", sol), opacity: rayOpacity("sky") + .3 }} />Ciel</span>
            <span><i style={{ background: rayColor("ground", sol), opacity: rayOpacity("ground") + .3 }} />{sol === "mer" ? "Mer" : sol === "route" ? "Route" : "Sable"}</span>
            {audit && audit.unresolved > 0 && <span><i style={{ background: rayColor("unresolved", sol) }} />Indéterminé</span>}
            <span><i className="dot" />Impact / frontière</span>
            <span><i className="dashed" />Ligne droite supposée par l’œil</span>
          </div>
          <div className="mirage-side-tools">
            <button type="button" onClick={() => setView((v) => ({ ...v, zoom: Math.min(64, v.zoom * 1.5) }))} aria-label="Agrandir la coupe">＋</button>
            <button type="button" onClick={() => setView((v) => ({ ...v, zoom: Math.max(.5, v.zoom / 1.5) }))} aria-label="Réduire la coupe">−</button>
            <span className="mirage-side-tools__pair" role="group" aria-label="Étendue de la coupe">
              <button type="button" aria-pressed={!wholePath} onClick={() => { setWholePath(false); setView({ x: 0, y: 0, zoom: 1 }); }}>Près de l’objet</button>
              <button type="button" aria-pressed={wholePath} onClick={() => { setWholePath(true); setView({ x: 0, y: 0, zoom: 1 }); }}>Tout le trajet · 120{NBSP}km</button>
            </span>
            <button type="button" className="mirage-touch-pan" aria-pressed={touchPan} onClick={() => setTouchPan(!touchPan)}>{touchPan ? "Déplacement au doigt : actif" : "Déplacer au doigt"}</button>
          </div>
          <SideView svgRef={sideSvg} touchPan={touchPan} onView={setView} layersG={layersDrawn} motion={motionNow} sol={sol} scene={scene} D={D} H={H} eye={eye} Xmax={Xmax} Ymax={Ymax} view={view} sideRound={sideRound} mode={mode} N={N} ductList={ductList} fan={fan} Tlo={Tlo} Thi={Thi} T0={tempAt(profile, 0)} objectMask={objectMask} profileT0={tempAt(profile, 0)} motionLabel={!!motionNow}
            hover={hoverHit && hoverEps !== null ? { hit: hoverHit, eps: hoverEps, onObject: hoverOnObject } : null} scale={sideScale} onPick={pickRay} />
          <p className="mirage-inspection-help" id="mirage-side-help">Rayons remontés depuis l’œil vers leur source · cliquer un rayon pour l’inspecter · glisser pour déplacer · + / − ou molette (coupe cliquée, ou Ctrl{NBSP}+ molette) pour zoomer · flèches au clavier · Début pour recadrer. Les rayons sont calculés au-delà du cadrage, jusqu’au sol, à l’objet ou au sommet du domaine (400{NBSP}m){NBSP}; au-delà de 120{NBSP}km, l’air redevient progressivement standard et le rayon continue. Les hauteurs sont exagérées.</p>
          {hoverHit && <p className="mirage-ray-audit">Rayon sélectionné{hoverHit.continued ? " · atmosphère standard retrouvée au loin" : ""} · {hoverHit.termination === "ground" ? "impact au sol" : hoverHit.termination === "top" ? "sortie haute du domaine" : "limite de calcul"} à {fmt((hoverHit.end?.x ?? 0) / 1000, hoverHit.end && hoverHit.end.x < 2000 ? 2 : 1)}{NBSP}km{hoverHit.turns?.length ? ` · ${hoverHit.turns.length} rebroussement${hoverHit.turns.length > 1 ? "s" : ""}` : ""}.</p>}
        </div>
      </div>
      <details className="mirage-air"><summary>Ondulations de l’air <span>Déformation du champ d’indice, rayons recalculés</span></summary>
        <div className="mirage-air__body">
        <Toggle label="Déformer les couches et recalculer les rayons" on={shimmer} onChange={(v) => { setShimmer(v); setWorkerError(false); if (v) { setMode("c"); setShowReference(false); setCompare(false); setAirPlay(!reduced); } }} />
        {shimmer && <div className="mirage-control-grid">
          <Range label="Fluctuations thermiques" value={airThermal} min={0} max={1.5} step={.05} unit="°C" onChange={setAirThermal} />
          <Range label="Amplitude maximale" value={airAmplitude} min={0} max={1} step={.01} unit="m" onChange={setAirAmplitude} />
          <Range label="Longueur d’onde horizontale" value={airWavelength} min={100} max={5000} step={100} unit="m" onChange={setAirWavelength} />
          <Range label="Fréquence de base" value={airFrequency} min={.05} max={2} step={.05} unit="Hz" onChange={setAirFrequency} />
          <Range label="Instant simulé" value={airTime} min={0} max={(AIR_FRAMES - 1) / (AIR_FRAMES * airFrequency)} step={1 / (AIR_FRAMES * airFrequency)} unit="s" onChange={(v) => { setAirPlay(false); const k = Math.round(v * AIR_FRAMES * airFrequency); if (frames.current.map.has(k)) setAirFrame(k); }} />
        </div>}
        {workerError && <p role="status">Animation indisponible dans ce navigateur.</p>}
        <p className="mirage-inspection-help">Perturbation synthétique en deux dimensions, ancrée au sol et amortie entre 40 et 80{NBSP}m{NBSP}: ses gradients horizontal et vertical, fluctuations thermiques comprises, dévient réellement les rayons — aucun filtre de tremblement n’est appliqué à l’image. Une période est précalculée en {AIR_FRAMES} instantanés puis lue en boucle{NBSP}; la fréquence règle la vitesse de lecture sans recalcul. Coupe et image partagent le même instant. Ce modèle ne résout pas la turbulence des fluides.</p>
        </div>
      </details>
      <details className="mirage-advanced"><summary>Réglages avancés <span>Atmosphère, scène, Soleil et vues</span></summary>
        <Tabs label="Réglages" value={panel} options={PANELS} onChange={setPanel} />
        <div className="mirage-control-grid" role="tabpanel">
        {panel === "atm" && (<>
          {!nodes && <><Range label="Air ambiant" value={param.Ta} min={-10} max={45} step={0.5} unit="°C" onChange={(v) => setP({ Ta: v })} format={(v) => fmt(v, 1)} />
          <Range label="Écart sol − air" value={param.dTs} min={-15} max={50} step={0.5} unit="°C" onChange={(v) => setP({ dTs: v })} format={(v) => `${v > 0 ? "+" : ""}${fmt(v, 1)}`} />
          <Range label="Inversion · air chaud au-dessus" value={param.aInv} min={0} max={20} step={0.5} unit="°C" onChange={(v) => setP({ aInv: v })} format={(v) => `${v > 0 ? "+" : ""}${fmt(v, 1)}`} />
          <Range label="Inversion · hauteur" value={param.hInv} min={1} max={50} step={0.5} unit="m" onChange={(v) => setP({ hInv: v })} format={(v) => fmt(v, 1)} />
          <Range label="Inversion · épaisseur" value={param.dInv} min={0.5} max={20} step={0.5} unit="m" onChange={(v) => setP({ dInv: v })} format={(v) => fmt(v, 1)} />
          </>}
          <Range label="Pression au sol" value={PsHpa} min={950} max={1050} step={0.25} unit="hPa" onChange={setPsHpa} format={(v) => fmt(v, 2)} />
          <Choice label="Découpage de l’air" value={mode} options={MODES} onChange={(v) => { setMode(v); if (v !== "c") { setShimmer(false); setAirPlay(false); } }} />
          {nodes ? <button type="button" className="mirage-text-btn" onClick={() => { setNodes(null); setPreset("perso"); }}>Profil dessiné à la main actif · revenir aux paramètres</button> : null}
        </>)}
        {panel === "scene" && (<>
          <Choice label="Objet" value={scene} options={SCENES} onChange={setScene} />
          <Choice label="Sol" value={sol} options={SOLS} onChange={setSol} />
          <Range label="Distance de l’objet" value={D} min={300} max={30000} step={100} onChange={setD} format={(v) => v >= 1000 ? `${fmt(v / 1000, 1)}${NBSP}km` : `${fmt(v, 0)}${NBSP}m`} />
          <Range label="Hauteur de l’objet" value={H} min={2} max={60} step={0.5} unit="m" onChange={setH} format={(v) => fmt(v, 1)} />
        </>)}
        {panel === "soleil" && (<>
          <Toggle label="Soleil à l’horizon" on={sun} onChange={toggleSun} />
          <Toggle label="Dispersion RVB · franges du Soleil" on={colour} onChange={setColour} />
          <p className="mirage-inspection-help">La hauteur du Soleil et le coucher animé se règlent sous l’image, dès que le Soleil est affiché.</p>
        </>)}
        {panel === "vue" && (<>
          <Range label="Visée" value={center} min={-0.4} max={0.8} step={0.01} unit="°" onChange={setCenter} format={(v) => `${v >= 0 ? "+" : ""}${fmt(v, 2)}`} />
          <Range label="Champ vertical" value={fov} min={0.2} max={3} step={0.05} unit="°" onChange={setFov} format={(v) => fmt(v, 2)} />
          <Toggle label="Repères (position réelle, horizon, horizontale)" on={reperes} onChange={setReperes} />
          <Range label="Fusion visuelle sol / ciel" value={surfaceBlend} min={0} max={1} step={.05} onChange={setSurfaceBlend} format={(v) => fmt(v, 2)} />
          <Choice label="Vue de côté" value={sideRound ? "rond" : "plat"} options={[{ value: "rond", label: "Terre courbe" }, { value: "plat", label: "Sol déroulé (repère du calcul)" }]} onChange={(v) => setSideRound(v === "rond")} />
          <Range label="Hauteur de la coupe" value={cut} min={0.5} max={80} step={0.5} unit="m" onChange={setCut} format={(v) => fmt(v, 1)} />
          <Choice label="Rayons tracés" value={String(nRays)} options={[{ value: "20", label: "20" }, { value: "40", label: "40" }, { value: "80", label: "80" }]} onChange={(v) => setNRays(Number(v))} />
        </>)}
        </div>
      </details>
      <details className="mirage-advanced"><summary>Mesures & méthode <span>Indices, gradients, contrôle numérique et limites</span></summary>
        <div className="mirage-measurements">
          <Metric label="n de l’air au sol" value={n0.toFixed(6).replace(".", ",")} />
          <Metric label="dn/dz au sol" value={`${g0 >= 0 ? "+" : ""}${fmt(g0 * 1e6, 2)}`} unit="×10⁻⁶/m" />
          <Metric label="Rayon de courbure des rayons" value={curvR > 5e7 ? "∞" : fmt(curvR / 1000, 0)} unit={curvR > 5e7 ? "" : `km${g0 > 0 ? " ↑" : " ↓"}`} />
          <Metric label="Courbure des rayons / courbure terrestre" value={fmt(Math.abs(g0) * R_EARTH, 2)} />
          <Metric label={`Images ${objName}`} value={displayImages ? displayImages.n : "…"} unit={displayImages?.n ? `· ${displayImages.droites} droite${displayImages.droites > 1 ? "s" : ""}, ${displayImages.inv} inversée${displayImages.inv > 1 ? "s" : ""}` : ""} />
          <Metric label="Déplacement du bord haut" value={Number.isFinite(lift) ? `${lift >= 0 ? "+" : ""}${fmt(lift, 1)}` : "—"} unit={Number.isFinite(lift) ? "′" : ""} />
          <Metric label="Sol le plus lointain échantillonné" value={images ? fmt(images.horizon / 1000, 1) : "…"} unit={`km · horizon géométrique ${fmt(horizonGeo / 1000, 1)}${NBSP}km`} />
          <Metric label={motionNow ? "Conduit du profil de référence" : "Conduit (dn/dz < −1/R)"} value={ductTxt} />
        </div>
        <div className="mirage-measurements">
          <Metric label="Contrôle numérique du tracé" value={audit ? (mode === "c" ? `${fmt(rows!.G.length, 0)} rayons` : "couches discrètes") : "…"} unit={audit && mode === "c" ? `· ${audit.failed} arrêt${audit.failed > 1 ? "s" : ""} numérique${audit.failed > 1 ? "s" : ""}` : ""} />
          <Metric label="Erreur locale maximale estimée" value={audit && mode === "c" ? fmt(audit.error * 1e6, 2) : "—"} unit={audit && mode === "c" ? "µm" : ""} />
          <Metric label="Dérive de l’invariant n·r·cos θ" value={audit && mode === "c" ? (motionNow ? "non applicable (champ ondulé)" : fmtExp(audit.drift, 1)) : "—"} />
          <p>Au-delà de 120 km, les anomalies locales s’atténuent progressivement sur 10 km vers une atmosphère au gradient standard. Les rayons sont prolongés jusqu’au sol ou vers le ciel.</p>
          <Metric label="Directions de fond indéterminées" value={audit ? audit.unresolved : "…"} unit={audit && audit.unresolved ? "(hachures)" : ""} />
          {hoverHit && <Metric label="Rayon sélectionné" value={`${hoverHit.steps ?? "—"} pas`} unit={`· erreur locale estimée ${hoverHit.errorEstimate === undefined ? "—" : fmt(hoverHit.errorEstimate * 1e6, 2)}${NBSP}µm · dérive ${hoverHit.invariantDrift == null ? "non applicable" : fmtExp(hoverHit.invariantDrift, 1)}`} />}
        </div>
        <p>Le sol le plus lointain est celui rencontré par les rayons échantillonnés dans ce champ{NBSP}: cette mesure ne détermine pas exactement l’horizon. Le déplacement compare le bord haut visible à la hauteur géométrique de l’objet. L’erreur locale est une estimation de Richardson par pas d’intégration, pas une borne. Les hauteurs de la coupe sont amplifiées{NBSP}; la Terre reste courbe dans les deux repères, seul le dessin change. Hypothèses complètes{NBSP}: air sec (l’humidité pèse quelques 10⁻⁶ sur l’indice), pression exponentielle approchée, couche de surface logarithmique idéalisée, inversion en marche lissée, équation eikonale sphérique en mode continu et comparaison paraxiale en couches discrètes.</p>
      </details>
    </VizFrame>
    </dialog>
  );
}
