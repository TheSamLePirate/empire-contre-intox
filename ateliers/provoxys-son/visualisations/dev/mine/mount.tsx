// Point d'entrée du bundle des ateliers du Dossier XXXII « Le Son ».
// Le bundle n'est chargé qu'au PREMIER clic « Activer » de la page ; la page appelle
// ensuite window.SonViz.mount(el, "S01") et window.SonViz.unmount(el) (« Éteindre »).
import { createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { registry } from "./registry";
import { stopAll, setMuted, isMuted, subscribe, currentOwner } from "../../shared/audio";
import type { VizProps } from "../../shared/types";

const byId = new Map(registry.map((v) => [v.id, v.component]));
const roots = new Map<Element, Root>();

function mount(el: HTMLElement, id: string, seed?: number): boolean {
  const Comp = byId.get(id);
  if (!Comp) return false;
  unmount(el);
  const root = createRoot(el);
  root.render(createElement(Comp as ComponentType<VizProps>, seed !== undefined ? { seed } : {}));
  roots.set(el, root);
  return true;
}

function unmount(el: HTMLElement) {
  const r = roots.get(el);
  if (r) { r.unmount(); roots.delete(el); }
}

const api = { mount, unmount, stopAll, setMuted, isMuted, subscribe, currentOwner, ids: () => [...byId.keys()] };
(window as unknown as { SonViz: typeof api }).SonViz = api;
window.dispatchEvent(new CustomEvent("sonviz:ready"));
