// Workers et worklets SANS fichier séparé : le code est une fonction autonome
// (aucune référence à une variable extérieure, aucun import) sérialisée en Blob.
// Pas d'empreinte de cache à gérer, pas d'entrée de manifeste : tout vit dans le bundle.
import { audioCtx } from "./audio";

/** Crée un Worker à partir d'une fonction autonome `body` (qui installe self.onmessage). */
export function makeWorker(body: () => void): Worker {
  const src = `(${body.toString()})();`;
  const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
  const w = new Worker(url);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return w;
}

const loadedWorklets = new Set<string>();
/**
 * Charge un AudioWorkletProcessor défini par une fonction autonome `body`
 * (qui appelle registerProcessor(name, …)). Une seule fois par nom.
 */
export async function loadWorklet(name: string, body: () => void): Promise<void> {
  if (loadedWorklets.has(name)) return;
  const c = audioCtx();
  const src = `(${body.toString()})();`;
  const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
  try { await c.audioWorklet.addModule(url); loadedWorklets.add(name); }
  finally { URL.revokeObjectURL(url); }
}
