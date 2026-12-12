import { useEffect, useState, type ReactNode } from "react";
import { rng } from "./math";

/* Primitives propres aux ateliers du Dossier XXIX : trois temps
   (épreuve → révélation → antidote), stockage local sûr, variantes tirées au sort. */

export type Phase = 0 | 1 | 2;
export const PHASES = ["L'épreuve", "La révélation", "L'antidote"] as const;

export function Steps({ phase }: { phase: Phase }) {
  return (
    <ol className="lv-steps" aria-label="Les trois temps de l'atelier">
      {PHASES.map((p, i) => (
        <li key={p} className={i === phase ? "is-on" : i < phase ? "is-done" : ""} aria-current={i === phase ? "step" : undefined}>{p}</li>
      ))}
    </ol>
  );
}

export function Panel({ title, tone, children }: { title?: string; tone?: "accent" | "gold"; children: ReactNode }) {
  return <div className={`lv-panel${tone ? " " + tone : ""}`}>{title ? <h4>{title}</h4> : null}{children}</div>;
}

/** Ligne de source : condition de l'expérience (échantillon, année, pays) + référence. */
export function Src({ children }: { children: ReactNode }) {
  return <p className="lv-src">{children}</p>;
}

export function Private() {
  return <p className="lv-private">Vos réponses restent dans cette page&nbsp;; rien n'est envoyé. Les «&nbsp;résultats des autres&nbsp;» sont ceux de la littérature.</p>;
}

/** Option de QCM : lettre + texte, états pick / ok / no. */
export function Opt({ letter, state, disabled, onClick, children }: {
  letter: string; state?: "pick" | "ok" | "no" | "dim"; disabled?: boolean; onClick?: () => void; children: ReactNode;
}) {
  return (
    <button type="button" className={`lv-opt${state ? " is-" + state : ""}`} disabled={disabled} onClick={onClick} aria-pressed={state === "pick"}>
      <b>{letter}</b><span>{children}</span>
    </button>
  );
}

/** État persistant par lecteur (localStorage, try/catch : la page marche sans). */
export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void] {
  const k = `eci-sophismes:${key}`;
  const [v, setV] = useState<T>(() => {
    try { const raw = localStorage.getItem(k); if (raw !== null) return JSON.parse(raw) as T; } catch { /* privé, ou stockage bloqué */ }
    return initial;
  });
  const set = (nv: T) => { setV(nv); try { localStorage.setItem(k, JSON.stringify(nv)); } catch { /* ignoré */ } };
  return [v, set];
}

/** Variante tirée au sort par lecteur (persistante) : 0 ou 1. Le seed de la page ne sert que de repli. */
export function useVariant(key: string, seed?: number): number {
  const [v, setV] = useLocalState<number>(`variant:${key}`, -1);
  useEffect(() => { if (v === -1) setV(seed !== undefined ? Math.floor(rng(seed)() * 2) : (Math.random() < 0.5 ? 0 : 1)); }, [v]);
  return v < 0 ? 0 : v;
}

/** Vrai hasard pour les ateliers où le lecteur doit pouvoir constater que l'ancre est aléatoire. */
export const trueRandom = (n: number) => {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
  return Math.floor(Math.random() * n);
};

export const pct = (v: number, d = 0) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(v) + " %";
export const nf = (v: number, d = 2) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(v);
