// Cadre et commandes communs des ateliers « Le Son ».
// La page fournit déjà, autour de chaque atelier : identifiant, titre, étoiles et
// les trois paragraphes « Comment l'utiliser / Ce que ça montre / Sens de lecture ».
// Le composant ne rend donc QUE la scène, les commandes, les mesures et les limites.
import { isValidElement, useId, type CSSProperties, type ReactNode } from "react";
import { fmt } from "./colors";
import { MIC_PRIVACY } from "./mic";
import { enableMidi, focusMidi, midiHint, midiToHz, noteNameFr, setKeyboard, shiftOctave, useMidiState } from "./midi";

type FrameProps = {
  id: string;
  /** La scène (canvas, SVG). */
  children: ReactNode;
  /** Commandes (Range, Choice, Toggle, boutons). */
  controls?: ReactNode;
  /** Mesures affichées (Metric). */
  readouts?: ReactNode;
  /** Ligne sous la scène : légende, lecture pas à pas. */
  below?: ReactNode;
  /** Ce que le modèle ou le navigateur ne fait pas (toujours dit). */
  limits?: ReactNode;
  /** Disposition : "side" (scène + panneau à droite au-delà de 760 px) ou "stack". */
  layout?: "side" | "stack";
};

export function Frame({ id, children, controls, readouts, below, limits, layout = "side" }: FrameProps) {
  const ms = useMidiState();
  const hint = midiHint(id);
  return (
    <div className={`sv sv--${layout}`} data-sv={id} onPointerDownCapture={hint ? () => focusMidi(id) : undefined}>
      <div className="sv__body">
        <div className="sv__stage">{children}</div>
        {(controls || readouts) ? (
          <div className="sv__side">
            {readouts ? <div className="sv__readouts" aria-live="polite">{readouts}</div> : null}
            {controls ? <div className="sv__controls">{controls}</div> : null}
          </div>
        ) : null}
      </div>
      {hint ? <MidiBar id={id} hint={hint} st={ms} /> : null}
      {below ? <div className="sv__below">{below}</div> : null}
      {limits ? <p className="sv__limit"><span className="sv__limit-k">Limites</span> {limits}</p> : null}
    </div>
  );
}

/** Boîte de canvas : largeur 100 %, hauteur par ratio (`ar` = largeur/hauteur), plafonnée à 70vh
 *  (plein écran : toute la hauteur disponible). Fournir wrapRef/canvasRef de useCanvas(). */
export function CanvasBox({ wrapRef, canvasRef, ar = 16 / 9, minH = 220, label, onPointerDown, onPointerMove, onPointerUp, interactive, children }: {
  wrapRef: React.RefObject<HTMLDivElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  ar?: number; minH?: number; label: string; interactive?: boolean;
  onPointerDown?: React.PointerEventHandler<HTMLCanvasElement>;
  onPointerMove?: React.PointerEventHandler<HTMLCanvasElement>;
  onPointerUp?: React.PointerEventHandler<HTMLCanvasElement>;
  children?: ReactNode;
}) {
  const style = { "--ar": String(ar), "--minh": `${minH}px` } as CSSProperties;
  return (
    <div ref={wrapRef} className={`sv-canvas${interactive ? " is-interactive" : ""}`} style={style}>
      <canvas ref={canvasRef} role="img" aria-label={label}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} />
      {children}
    </div>
  );
}

/** Longueur « affichée » d'une valeur de mesure (texte seulement), pour réduire les valeurs longues. */
function textLen(v: ReactNode): number {
  if (typeof v === "string" || typeof v === "number") return String(v).length;
  if (Array.isArray(v)) return v.reduce((a: number, x: ReactNode) => a + textLen(x), 0);
  if (isValidElement(v)) return textLen((v.props as { children?: ReactNode }).children);
  return 0;
}

export function Metric({ label, value, unit, tone }: { label: ReactNode; value: ReactNode; unit?: string; tone?: "phos" | "gold" | "warn" }) {
  const long = textLen(value) + (unit ? unit.length + 1 : 0) > 11;
  return (
    <span className={`sv-metric${tone ? ` is-${tone}` : ""}${long ? " is-long" : ""}`}>
      <span className="sv-metric__k">{label}</span>
      <strong>{value}{unit ? <small> {unit}</small> : null}</strong>
    </span>
  );
}

/** Curseur natif stylé. `log` : échelle logarithmique entre min et max (min > 0). */
export function Range({ label, value, min, max, step, unit, onChange, format, log }: {
  label: ReactNode; value: number; min: number; max: number; step?: number;
  unit?: string; onChange: (v: number) => void; format?: (v: number) => string; log?: boolean;
}) {
  const rid = useId().replace(/:/g, "");
  const id = `sv-r-${rid}`;
  const shown = format ? format(value) : fmt(value, 2);
  const toPos = (v: number) => (log ? (Math.log(v / min) / Math.log(max / min)) * 1000 : v);
  const fromPos = (p: number) => (log ? min * Math.pow(max / min, p / 1000) : p);
  // portion remplie de la piste (CSS --p), bornée
  const frac = log ? toPos(value) / 1000 : (value - min) / (max - min || 1);
  const fill = Math.max(0, Math.min(1, Number.isFinite(frac) ? frac : 0)).toFixed(4);
  return (
    <label className="sv-range" htmlFor={id}>
      <span className="sv-range__top"><span>{label}</span><output htmlFor={id}>{shown}{unit ? ` ${unit}` : ""}</output></span>
      <input id={id} type="range" style={{ "--f": fill } as CSSProperties}
        min={log ? 0 : min} max={log ? 1000 : max} step={log ? 1 : (step ?? "any")}
        value={toPos(value)}
        aria-valuetext={`${shown}${unit ? ` ${unit}` : ""}`}
        onChange={(e) => onChange(fromPos(Number(e.currentTarget.value)))} />
    </label>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="sv-choice" role="group" aria-label={label}>
      <span className="sv-choice__k">{label}</span>
      <div className="sv-choice__b">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value}
            className={o.value === value ? "is-on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className={`sv-toggle${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => onChange(!on)}>
      <span aria-hidden="true" className="sv-toggle__dot" /> {label}
    </button>
  );
}

export function Button({ children, onClick, primary, disabled, title }: {
  children: ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean; title?: string;
}) {
  return <button type="button" className={`sv-btn${primary ? " is-primary" : ""}`} onClick={onClick} disabled={disabled} title={title}>{children}</button>;
}

/** Bouton lecture / arrêt du son de l'atelier. */
export function PlayButton({ playing, onPlay, onStop, label = "Écouter", disabled }: {
  playing: boolean; onPlay: () => void; onStop: () => void; label?: string; disabled?: boolean;
}) {
  return (
    <button type="button" className={`sv-btn sv-play${playing ? " is-playing" : ""}`} disabled={disabled}
      aria-pressed={playing} onClick={playing ? onStop : onPlay}>
      <span aria-hidden="true" className="sv-play__icon">{playing ? "■" : "▶"}</span> {playing ? "Arrêter le son" : label}
    </button>
  );
}

/** Bouton micro, avec la phrase de confidentialité toujours visible. */
export function MicButton({ on, busy, error, onStart, onStop }: {
  on: boolean; busy?: boolean; error?: string | null; onStart: () => void; onStop: () => void;
}) {
  return (
    <div className="sv-mic">
      <button type="button" className={`sv-btn sv-mic__b${on ? " is-on" : ""}`} disabled={busy}
        aria-pressed={on} onClick={on ? onStop : onStart}>
        <span aria-hidden="true" className="sv-mic__dot" /> {on ? "Couper le micro" : busy ? "Ouverture…" : "Utiliser le micro"}
      </button>
      <p className="sv-mic__privacy">{MIC_PRIVACY}</p>
      {error ? <p className="sv-mic__err" role="status">{error}</p> : null}
    </div>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="sv-group"><legend>{title}</legend>{children}</fieldset>;
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="sv-note">{children}</p>;
}

/** Légende de couleurs sous une scène. */
export function Legend({ items }: { items: { color: string; label: string; dash?: boolean }[] }) {
  return (
    <ul className="sv-legend">
      {items.map((it) => (
        <li key={it.label}><span className={`sv-legend__sw${it.dash ? " is-dash" : ""}`} style={{ "--c": it.color } as CSSProperties} />{it.label}</li>
      ))}
    </ul>
  );
}

/** Barre « Clavier MIDI » : état de l'accès, cible, consigne de l'atelier, dernière touche. Posée par Frame
 *  dès que l'atelier appelle useMidi(). */
function MidiBar({ id, hint, st }: { id: string; hint: string; st: ReturnType<typeof useMidiState> }) {
  const mine = st.target === id;
  const label = !st.supported ? "Clavier MIDI indisponible"
    : st.status === "pending" ? "Connexion MIDI…"
    : st.status === "denied" ? "Accès MIDI refusé"
    : st.status === "on" ? (st.inputs.length ? `MIDI · ${st.inputs.length} entrée${st.inputs.length > 1 ? "s" : ""}` : "MIDI · aucun clavier branché")
    : "Clavier MIDI";
  const title = !st.supported ? "Ce navigateur n'a pas Web MIDI (Safari, par exemple) : l'atelier se joue à la souris."
    : st.status === "denied" ? (st.error || "Le navigateur a refusé l'accès aux appareils MIDI.")
    : st.status === "on" ? st.inputs.join(", ") || "Branchez un clavier : il sera pris en compte sans recharger."
    : "Utiliser un clavier MIDI branché (Web MIDI, demandé au clic ; rien n'est envoyé).";
  return (
    <div className={`sv__midi${mine && st.status === "on" ? " is-mine" : ""}`} role="group" aria-label="Clavier MIDI">
      <button type="button" className="sv__midi-b" aria-pressed={st.status === "on"} disabled={!st.supported || st.status === "pending"} title={title}
        onClick={() => { if (st.status !== "on") void enableMidi(); focusMidi(id); }}>
        <svg viewBox="0 0 20 14" width="18" height="13" aria-hidden="true"><rect x=".5" y=".5" width="19" height="13" rx="1.5" fill="none" stroke="currentColor"/>
          <path d="M4 .5v13M8 .5v13M12 .5v13M16 .5v13" stroke="currentColor" strokeWidth=".8"/><path d="M2.6 .5h2.2v7H2.6zM6.6 .5h2.2v7H6.6zM14.6 .5h2.2v7h-2.2z" fill="currentColor"/></svg>
        <span>{label}</span>
      </button>
      <button type="button" className={`sv__midi-b sv__kb${st.kbOn ? " is-on" : ""}`} aria-pressed={st.kbOn}
        title="Jouer avec les touches de l'ordinateur, comme sur un piano : la rangée du milieu donne la gamme de do majeur (en AZERTY : Q S D F G H J K, soit do ré mi fa sol la si do ; L M ù poursuivent), la rangée du dessus donne les touches noires (Z E · T Y U · O P). Q = do3."
        onClick={() => { setKeyboard(!st.kbOn); focusMidi(id); }}>
        <svg viewBox="0 0 20 14" width="18" height="13" aria-hidden="true"><rect x=".5" y="2.5" width="19" height="9" rx="1.5" fill="none" stroke="currentColor"/><path d="M3 5.5h2M7 5.5h2M11 5.5h2M15 5.5h2M5 8.5h10" stroke="currentColor" strokeWidth="1.2"/></svg>
        <span>{st.kbOn ? "Clavier de l'ordinateur : actif" : "Clavier de l'ordinateur"}</span>
      </button>
      {st.kbOn ? <span className="sv__kb-oct" role="group" aria-label="Octave du clavier de l'ordinateur">
        <button type="button" className="sv__midi-take" onClick={() => shiftOctave(-1)} aria-label="Octave plus grave" disabled={st.kbOct <= -3}>−</button>
        <span>octave {st.kbOct > 0 ? "+" : ""}{st.kbOct}</span>
        <button type="button" className="sv__midi-take" onClick={() => shiftOctave(1)} aria-label="Octave plus aiguë" disabled={st.kbOct >= 3}>+</button>
      </span> : null}
      {st.status === "on" && !mine ? <button type="button" className="sv__midi-take" onClick={() => focusMidi(id)}>Recevoir le clavier ici</button> : null}
      {st.status === "on" && mine ? <span className="sv__midi-on">reçoit le clavier</span> : null}
      <span className="sv__midi-hint">{hint}</span>
      {mine && st.last ? <span className="sv__midi-last" aria-live="polite">{noteNameFr(st.last.note)} · {fmt(midiToHz(st.last.note), 1)} Hz · vélocité {fmt(st.last.velocity * 127, 0)}</span> : null}
    </div>
  );
}
