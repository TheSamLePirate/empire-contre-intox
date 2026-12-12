import { useEffect, useRef, useState, useCallback } from "react";

export const prefersReducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Boucle d'animation partagée : une seule rAF par atelier, coupée hors écran
 *  et sous prefers-reduced-motion. Renvoie le temps écoulé, en secondes. */
export function useRaf(active = true, speed = 1): number {
  const [t, setT] = useState(0);
  const acc = useRef(0);
  useEffect(() => {
    if (!active || prefersReducedMotion()) return;
    let id = 0, last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!document.hidden) { acc.current += dt * speed; setT(acc.current); }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [active, speed]);
  return t;
}

/** Suivi du pointeur dans un SVG, en coordonnées du viewBox. */
export function useSvgPointer(vbW: number, vbH: number) {
  const ref = useRef<SVGSVGElement | null>(null);
  const [p, setP] = useState<{ x: number; y: number } | null>(null);
  const onMove = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    const el = e.currentTarget; const r = el.getBoundingClientRect();
    setP({ x: ((e.clientX - r.left) / r.width) * vbW, y: ((e.clientY - r.top) / r.height) * vbH });
  }, [vbW, vbH]);
  const onLeave = useCallback(() => setP(null), []);
  return { ref, p, bind: { onPointerMove: onMove, onPointerLeave: onLeave } };
}

/** Poignée déplaçable dans un SVG : renvoie la valeur normalisée 0→1. */
export function useSvgDrag(onChange: (u: number) => void, axis: "x" | "y" = "x") {
  const dragging = useRef(false);
  const start = useCallback((e: React.PointerEvent<SVGElement>) => {
    dragging.current = true;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }, []);
  const move = useCallback((e: React.PointerEvent<SVGElement>, box: DOMRect) => {
    if (!dragging.current) return;
    const u = axis === "x" ? (e.clientX - box.left) / box.width : (e.clientY - box.top) / box.height;
    onChange(Math.min(1, Math.max(0, u)));
  }, [onChange, axis]);
  const end = useCallback(() => { dragging.current = false; }, []);
  return { start, move, end, isDragging: () => dragging.current };
}
