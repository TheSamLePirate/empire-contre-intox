// Cœur du bundle des ateliers du Dossier XXXI « Le Son » : montage / démontage et API window.SonViz.
// Le bundle n'est chargé qu'au PREMIER clic « Activer » de la page ; la page appelle ensuite
// window.SonViz.mount(el, "S01") (atelier) ou mount(el, "FX012") (labo de formule), puis unmount(el).
// Les ateliers et les labos s'inscrivent par registerViz() / registerFx() : la production les inscrit tous
// (mount.tsx), un build de lot n'inscrit que les siens (build-lot.sh).
import { createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { stopAll, setMuted, isMuted, subscribe, currentOwner } from "./shared/audio";
import type { VizDefinition, VizProps } from "./shared/types";
import { injectMidi, enableMidi } from "./shared/midi";
import FormulaLab from "./shared/fx/Lab";
import { FX_SPECS } from "./shared/fx/registry";

const byId = new Map<string, ComponentType<VizProps>>();
const roots = new Map<Element, Root>();

export function registerViz(defs: VizDefinition[]) { for (const d of defs) byId.set(d.id, d.component); }

function mount(el: HTMLElement, id: string, seed?: number): boolean {
  if (/^FX\d+$/.test(id)) {
    if (!FX_SPECS[id]) return false;
    unmount(el);
    const r = createRoot(el);
    r.render(createElement(FormulaLab, { fxId: id }));
    roots.set(el, r);
    return true;
  }
  const Comp = byId.get(id);
  if (!Comp) return false;
  unmount(el);
  const root = createRoot(el);
  root.render(createElement(Comp as ComponentType<VizProps>, seed !== undefined ? { seed } : {}));
  roots.set(el, root);
  return true;
}

function unmount(el: Element) {
  const r = roots.get(el);
  if (r) { r.unmount(); roots.delete(el); }
}

export function installApi() {
  const api = {
    mount, unmount, stopAll, setMuted, isMuted, subscribe, currentOwner,
    ids: () => [...byId.keys(), ...Object.keys(FX_SPECS)], fxIds: () => Object.keys(FX_SPECS),
    midi: { inject: injectMidi, enable: enableMidi },
  };
  (window as unknown as { SonViz: typeof api }).SonViz = api;
  window.dispatchEvent(new CustomEvent("sonviz:ready"));
}
