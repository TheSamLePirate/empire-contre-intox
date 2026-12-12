import { useId, type ReactNode } from "react";

type FrameProps = {
  id: string;
  title: string;
  question: string;
  reading: ReactNode;   // « Ce qu'on voit → ce qu'on en conclut »
  caveat: string;       // limite du modèle
  controls?: ReactNode;
  stats?: ReactNode;
  children: ReactNode;
};

export function VizFrame({ id, title, question, reading, caveat, controls, stats, children }: FrameProps) {
  return (
    <section className="lv" aria-labelledby={`${id}-t`}>
      <header className="lv__head">
        <div>
          <div className="lv__eyebrow"><span className="lv__id">{id}</span><span>Atelier interactif</span></div>
          <h3 id={`${id}-t`}>{title}</h3>
          <p className="lv__q">{question}</p>
        </div>
        {stats ? <div className="lv__stats">{stats}</div> : null}
      </header>
      {controls ? <div className="lv__controls">{controls}</div> : null}
      <div className="lv__stage">{children}</div>
      <div className="lv__foot">
        <p className="lv__read"><span aria-hidden="true">→</span> {reading}</p>
        <p className="lv__caveat"><span aria-hidden="true">◇</span> <b>Limite du modèle&nbsp;:</b> {caveat}</p>
      </div>
    </section>
  );
}

export function Metric({ label, value, unit }: { label: string; value: ReactNode; unit?: string }) {
  return (
    <span className="lv__metric">
      <span>{label}</span>
      <strong>{value}{unit ? <small> {unit}</small> : null}</strong>
    </span>
  );
}

export function Range({ label, value, min, max, step, unit, onChange, format }: {
  label: string; value: number; min: number; max: number; step: number;
  unit?: string; onChange: (v: number) => void; format?: (v: number) => string;
}) {
  const rid = useId().replace(/:/g, "");
  const id = `lv-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${rid}`;
  const shown = format ? format(value) : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value);
  return (
    <label className="lv__range" htmlFor={id}>
      <span><span>{label}</span><output htmlFor={id}>{shown}{unit ? ` ${unit}` : ""}</output></span>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        aria-valuetext={`${shown}${unit ? ` ${unit}` : ""}`}
        onChange={(e) => onChange(Number(e.currentTarget.value))} />
    </label>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="lv__choice" role="group" aria-label={label}>
      <span className="lv__choice-l">{label}</span>
      <div className="lv__choice-b">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value}
            className={o.value === value ? "is-on" : ""} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className={`lv__toggle${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => onChange(!on)}>
      <span aria-hidden="true">{on ? "◉" : "◎"}</span> {label}
    </button>
  );
}

export function Action({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="lv__action" onClick={onClick}>{label}</button>;
}
