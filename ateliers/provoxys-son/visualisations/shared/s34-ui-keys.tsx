// S34 — clavier virtuel (souris, doigt : glissando, vélocité selon la hauteur de frappe), clavier
// d'ordinateur (touches physiques, étiquettes AZERTY ou QWERTY), Web MIDI (au clic, facultatif).
import { useEffect, useRef, type CSSProperties, type PointerEvent as RPE } from "react";
import { noteFr, isBlack, clamp } from "./s34-model";
import { Icon, IconBtn, Seg } from "./s34-ui-common";

/** Touche physique (KeyboardEvent.code) → demi-tons au-dessus du do de l'octave courante. */
export const PC_KEYS: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17,
};
const LABELS: Record<"azerty" | "qwerty", Record<string, string>> = {
  azerty: { KeyA: "Q", KeyW: "Z", KeyS: "S", KeyE: "E", KeyD: "D", KeyF: "F", KeyT: "T", KeyG: "G", KeyY: "Y", KeyH: "H", KeyU: "U", KeyJ: "J", KeyK: "K", KeyO: "O", KeyL: "L", KeyP: "P", Semicolon: "M", Quote: "Ù", KeyZ: "W", KeyX: "X", KeyC: "C", KeyV: "V" },
  qwerty: { KeyA: "A", KeyW: "W", KeyS: "S", KeyE: "E", KeyD: "D", KeyF: "F", KeyT: "T", KeyG: "G", KeyY: "Y", KeyH: "H", KeyU: "U", KeyJ: "J", KeyK: "K", KeyO: "O", KeyL: "L", KeyP: "P", Semicolon: ";", Quote: "'", KeyZ: "Z", KeyX: "X", KeyC: "C", KeyV: "V" },
};
export const pcLabel = (layout: "azerty" | "qwerty", code: string) => LABELS[layout][code] ?? code;
/** Détecte la disposition : API Keyboard (Chrome) si disponible, sinon la langue du navigateur. */
export async function detectLayout(): Promise<"azerty" | "qwerty"> {
  try {
    const kb = (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
    if (kb?.getLayoutMap) { const m = await kb.getLayoutMap(); const a = m.get("KeyA"); if (a) return a.toLowerCase() === "q" ? "azerty" : "qwerty"; }
  } catch { /* API refusée */ }
  return (navigator.language || "").toLowerCase().startsWith("fr") ? "azerty" : "qwerty";
}

export type KbdState = { oct: number; vel: number; layout: "azerty" | "qwerty"; pc: boolean; sustain: boolean };

export function Keyboard({ st, set, held, onOn, onOff, target, midi, onMidi, compact, width }: {
  st: KbdState; set: (p: Partial<KbdState>) => void; held: Set<number>; onOn: (m: number, v: number, src: string) => void; onOff: (m: number, src: string) => void;
  target: string; midi: { on: boolean; ok: boolean | null; n: number; err: string }; onMidi: () => void; compact: boolean; width: number;
}) {
  const kw = compact ? 40 : width > 2200 ? 44 : 34;
  const octs = clamp(Math.floor((width - 20) / (7 * kw)), 1, compact ? 2 : 5);
  const lo = 12 * (st.oct + 2), hi = lo + 12 * octs;
  const whites: number[] = [];
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const pointers = useRef(new Map<number, number>());
  const box = useRef<HTMLDivElement | null>(null);
  const pcMap = Object.entries(PC_KEYS).reduce<Record<number, string>>((a, [code, k]) => { a[lo + k] = pcLabel(st.layout, code); return a; }, {});
  const noteAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const k = el?.closest?.("[data-m]") as HTMLElement | null;
    if (!k || !box.current?.contains(k)) return null;
    const r = k.getBoundingClientRect();
    return { m: Number(k.dataset.m), v: clamp(0.25 + 0.75 * ((y - r.top) / r.height), 0.1, 1) };
  };
  const down = (e: RPE<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const n = noteAt(e.clientX, e.clientY); if (!n) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    pointers.current.set(e.pointerId, n.m);
    onOn(n.m, n.v, `p${e.pointerId}`);
  };
  const move = (e: RPE<HTMLDivElement>) => {
    const cur = pointers.current.get(e.pointerId); if (cur === undefined) return;
    const n = noteAt(e.clientX, e.clientY); if (!n || n.m === cur) return;
    // glissando : la note précédente s'arrête, la nouvelle commence
    onOff(cur, `p${e.pointerId}`);
    pointers.current.set(e.pointerId, n.m);
    onOn(n.m, n.v, `p${e.pointerId}`);
  };
  const up = (e: RPE<HTMLDivElement>) => {
    const cur = pointers.current.get(e.pointerId); if (cur === undefined) return;
    pointers.current.delete(e.pointerId);
    onOff(cur, `p${e.pointerId}`);
  };
  useEffect(() => () => { for (const [id, m] of pointers.current) onOff(m, `p${id}`); pointers.current.clear(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const wPct = 100 / whites.length;
  return (
    <div className="s34-kbd" role="group" aria-label="Clavier">
      <div className="s34-kbd-bar" role="toolbar" aria-label="Réglages du clavier">
        <span className="s34-kbd-tgt">Joue : <b>{target}</b></span>
        <div className="s34-row" role="group" aria-label="Octave">
          <IconBtn icon="left" label="Octave plus grave" kbd={pcLabel(st.layout, "KeyZ")} onClick={() => set({ oct: Math.max(-1, st.oct - 1) })} disabled={st.oct <= -1} />
          <span className="s34-num" title="Octave du do le plus grave">do{st.oct}</span>
          <IconBtn icon="right" label="Octave plus aiguë" kbd="X" onClick={() => set({ oct: Math.min(7, st.oct + 1) })} disabled={st.oct >= 7} />
        </div>
        <label className="s34-vel" title="Vélocité du clavier d'ordinateur (C / V)">
          <span className="s34-gk">Vél.</span>
          <input type="range" min={0.1} max={1} step={0.01} value={st.vel} onChange={(e) => set({ vel: Number(e.currentTarget.value) })} aria-valuetext={`${Math.round(st.vel * 100)} %`} />
          <b>{Math.round(st.vel * 100)}</b>
        </label>
        <IconBtn icon="kbd" label="Jouer avec le clavier d'ordinateur (quand le studio a le focus)" on={st.pc} onClick={() => set({ pc: !st.pc })}>{compact ? null : "Ordinateur"}</IconBtn>
        <Seg label="Disposition" hideLabel value={st.layout} onChange={(v) => set({ layout: v })} options={[{ v: "azerty", l: "AZERTY" }, { v: "qwerty", l: "QWERTY" }]} />
        <IconBtn icon="sustain" label="Maintien (pédale forte)" on={st.sustain} onClick={() => set({ sustain: !st.sustain })}>{compact ? null : "Maintien"}</IconBtn>
        <button type="button" className={`s34-b${midi.on ? " is-on" : ""}`} aria-pressed={midi.on} onClick={onMidi} disabled={midi.ok === false}
          title={midi.ok === false ? midi.err || "Web MIDI n'est pas disponible dans ce navigateur" : midi.on ? `${midi.n} entrée${midi.n > 1 ? "s" : ""} MIDI` : "Utiliser un clavier MIDI (Web MIDI, demandé au clic)"}>
          <Icon name="midi" size={16} />{compact ? null : midi.on ? ` MIDI · ${midi.n}` : " MIDI"}
        </button>
      </div>
      <div ref={box} className="s34-piano" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ "--kw": `${kw}px` } as CSSProperties}>
        {whites.map((m) => (
          <div key={m} data-m={m} className={`s34-wk${held.has(m) ? " is-on" : ""}`} style={{ width: `${wPct}%` }} aria-label={noteFr(m)}>
            {st.pc && pcMap[m] ? <kbd>{pcMap[m]}</kbd> : null}
            {m % 12 === 0 ? <small>{noteFr(m)}</small> : null}
          </div>
        ))}
        {Array.from({ length: hi - lo }, (_, k) => lo + k).filter((m) => isBlack(m)).map((m) => {
          const wi = whites.findIndex((x) => x > m);
          return (
            <div key={m} data-m={m} className={`s34-bk${held.has(m) ? " is-on" : ""}`} style={{ left: `calc(${wi * wPct}% - ${wPct * 0.32}%)`, width: `${wPct * 0.64}%` }} aria-label={noteFr(m)}>
              {st.pc && pcMap[m] ? <kbd>{pcMap[m]}</kbd> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
