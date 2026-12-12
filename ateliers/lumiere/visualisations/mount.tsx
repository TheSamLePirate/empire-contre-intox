// Point d'entrée d'intégration au dossier statique « La Lumière ».
// Monte chaque atelier React dans son conteneur [data-lumiere-viz="Ln"]
// à l'approche du viewport (IntersectionObserver), pour garder la page fluide.
import { createElement, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { lumiereVisualizations } from "./registry";
import type { VizProps } from "./shared/types";

const byId = new Map(lumiereVisualizations.map((v) => [v.id, v.component]));

function mount(el: HTMLElement) {
  if (el.dataset.mounted) return;
  const id = el.getAttribute("data-lumiere-viz");
  const Comp = id ? byId.get(id) : undefined;
  if (!Comp) return;
  el.dataset.mounted = "1";
  const seed = el.dataset.seed ? Number(el.dataset.seed) : undefined;
  createRoot(el).render(
    createElement(Comp as ComponentType<VizProps>, seed !== undefined ? { seed } : {}),
  );
}

function init() {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-lumiere-viz]"));
  if (!("IntersectionObserver" in window)) { nodes.forEach(mount); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { mount(e.target as HTMLElement); io.unobserve(e.target); }
  }, { rootMargin: "500px 0px" });
  nodes.forEach((n) => io.observe(n));
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
