import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { claim, currentOwner, release, subscribe, isMuted } from "./audio";

export const prefersReducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Vrai quand l'élément est (au moins en partie) dans la fenêtre. */
export function useVisible<T extends Element>(ref: React.RefObject<T | null>, margin = "100px"): boolean {
  const [v, setV] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((es) => { for (const e of es) setV(e.isIntersecting); }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return v;
}

/**
 * Boucle d'animation pour dessiner sur canvas SANS re-rendu React à chaque image.
 * `draw(t, dt)` reçoit le temps écoulé (s) et le pas (s, plafonné à 50 ms).
 * Coupée hors écran (si `visRef` est donné) et quand l'onglet est masqué.
 * `fps` plafonne la cadence (30 par défaut, 60 pour les simulations fluides).
 */
export function useAnimation(draw: (t: number, dt: number) => void, active = true, opts: { fps?: number; visRef?: React.RefObject<Element | null> } = {}) {
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const visible = useVisibleOpt(opts.visRef);
  const fps = opts.fps ?? 30;
  useEffect(() => {
    if (!active || !visible) return;
    let id = 0, last = performance.now(), acc = 0, t = 0;
    const minDt = 1 / fps - 0.002;
    // Harnais de test (?force=1) : le panneau de vérification peut être masqué, où rAF ne tourne pas.
    const force = !!(window as unknown as { __SV_FORCE?: boolean }).__SV_FORCE;
    const raf = force ? (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 1000 / fps) : requestAnimationFrame;
    const caf = force ? window.clearTimeout : cancelAnimationFrame;
    const step = (now: number) => {
      id = raf(step);
      if (document.hidden && !force) { last = now; return; }
      const d = (now - last) / 1000; last = now;
      acc += d;
      if (acc < minDt) return;
      const dt = Math.min(0.05, acc); acc = 0; t += dt;
      drawRef.current(t, dt);
    };
    id = raf(step);
    return () => caf(id);
  }, [active, visible, fps]);
}
function useVisibleOpt(ref?: React.RefObject<Element | null>) {
  const dummy = useRef<Element | null>(null);
  const v = useVisible(ref ?? dummy);
  return ref ? v : true;
}

export type CanvasSize = { w: number; h: number; dpr: number };

/**
 * Canvas qui suit la taille de son conteneur (ResizeObserver), DPR plafonné à 2.
 * Le conteneur fixe la taille en CSS (classe `sv-canvas`, ratio via `--ar`).
 * `size.w/h` sont en pixels CSS ; le contexte est déjà mis à l'échelle du DPR.
 */
export function useCanvas(maxDpr = 2) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<CanvasSize>({ w: 0, h: 0, dpr: 1 });
  useEffect(() => {
    const wrap = wrapRef.current, cv = canvasRef.current;
    if (!wrap || !cv) return;
    const apply = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      // Réaffecter width/height EFFACE le canvas, même à valeur égale : on ne le fait que si la
      // taille change (sinon un atelier qui dessine « sur changement » resterait vide après le
      // rappel initial du ResizeObserver, qui arrive après son premier dessin).
      const W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (cv.width !== W) cv.width = W;
      if (cv.height !== H) cv.height = H;
      cv.style.width = `${w}px`; cv.style.height = `${h}px`;
      const g = cv.getContext("2d");
      if (g) g.setTransform(dpr, 0, 0, dpr, 0, 0);
      setSize((s) => (s.w === w && s.h === h && s.dpr === dpr ? s : { w, h, dpr }));
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [maxDpr]);
  const ctx = useCallback(() => canvasRef.current?.getContext("2d") ?? null, []);
  return { wrapRef, canvasRef, size, ctx };
}

/**
 * Propriété de la sortie audio pour un atelier. `start(stopFn)` prend la main
 * (l'atelier qui jouait s'arrête) ; `stop()` rend la main ; `playing` suit l'état,
 * y compris quand un autre atelier ou « couper tout » nous coupe.
 * Au démontage, le son est arrêté.
 */
export function useAudioOwner(id: string) {
  const stopRef = useRef<(() => void) | null>(null);
  const owner = useSyncExternalStore(subscribe, currentOwner, () => null);
  const playing = owner === id;
  const start = useCallback((stopFn: () => void) => {
    stopRef.current = stopFn;
    claim(id, () => { const s = stopRef.current; stopRef.current = null; s?.(); });
  }, [id]);
  const stop = useCallback(() => {
    const s = stopRef.current; stopRef.current = null;
    s?.();
    release(id);
  }, [id]);
  useEffect(() => () => { const s = stopRef.current; stopRef.current = null; s?.(); release(id); }, [id]);
  return { playing, start, stop };
}

export function useMuted(): boolean {
  return useSyncExternalStore(subscribe, isMuted, () => false);
}

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pointeur (souris, doigt, stylet) sur un élément, en coordonnées CSS locales. */
export function pointerPos(e: { clientX: number; clientY: number }, el: Element) {
  const r = el.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
}
