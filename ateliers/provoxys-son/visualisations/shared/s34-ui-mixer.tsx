// S34 — table de mixage : une tranche par piste (effets d'insertion, départs A et B, panoramique,
// largeur M/S, fader, vu-mètre stéréo crête + RMS, muet / solo / armement), deux bus de retour et le
// master (pousser, plafond, largeur, fader, réduction du limiteur, normalisation −14 LUFS).
import { useRef, type CSSProperties } from "react";
import { C } from "./colors";
import { Knob, Fader, dbPos } from "./s34-controls";
import { FX } from "./s34-fx";
import { trackColor, type Project, type FxSlot } from "./s34-model";
import { Icon, useTick, fmtDb } from "./s34-ui-common";
import { useStudio, type FxTarget } from "./s34-api";

const pct = (v: number) => `${Math.round(v * 100)} %`;
const fmtPan = (p: number) => (Math.abs(p) < 0.02 ? "C" : `${p < 0 ? "G" : "D"} ${Math.round(Math.abs(p) * 100)}`);
const snap0 = (v: number) => (Math.abs(v) < 0.03 ? 0 : v);

/** Vu-mètre stéréo piloté hors React : RMS (plein) + crête (trait) + maintien de crête 1,4 s. */
export function StereoMeter({ k, gr }: { k: string; gr?: (e: import("./s34-engine").Engine) => number }) {
  const els = useRef<(HTMLElement | null)[]>([]);
  const st = useRef({ pk: [-90, -90], hold: [-90, -90], ht: [0, 0], rms: [-90, -90] });
  useTick((i) => {
    const lv = i.lv.get(k), S = st.current, now = i.now;
    const vals = lv ? [[lv.l, lv.rl], [lv.r, lv.rr]] : [[0, 0], [0, 0]];
    vals.forEach(([pk, rms], c) => {
      const db = pk! > 0 ? 20 * Math.log10(pk!) : -90, rdb = rms! > 0 ? 20 * Math.log10(rms!) : -90;
      S.pk[c] = Math.max(db, S.pk[c]! - 0.9); S.rms[c] = Math.max(rdb, S.rms[c]! - 0.6);
      if (S.pk[c]! >= S.hold[c]! || now - S.ht[c]! > 1400) { S.hold[c] = S.pk[c]!; S.ht[c] = now; }
      const base = c * 3;
      const bar = els.current[base], pkEl = els.current[base + 1], hd = els.current[base + 2];
      const rp = dbPos(S.rms[c]!, -48, 6), pp = dbPos(S.pk[c]!, -48, 6), hp = dbPos(S.hold[c]!, -48, 6);
      if (bar) { const v = `inset(${((1 - rp) * 100).toFixed(1)}% 0 0 0)`; if (bar.style.clipPath !== v) bar.style.clipPath = v; }
      if (pkEl) { const v = `translateY(${((1 - pp) * 100).toFixed(1)}%)`; if (pkEl.style.transform !== v) pkEl.style.transform = v; }
      if (hd) { const v = `translateY(${((1 - hp) * 100).toFixed(1)}%)`; if (hd.style.transform !== v) hd.style.transform = v; hd.classList.toggle("is-clip", S.hold[c]! > -0.5); }
    });
    if (gr && i.eng) {
      const g = gr(i.eng), el = els.current[6];
      if (el) { const v = `inset(0 0 ${((1 - Math.min(1, -g / 24)) * 100).toFixed(1)}% 0)`; if (el.style.clipPath !== v) el.style.clipPath = v; }
    }
  });
  const r = (n: number) => (el: HTMLElement | null) => { els.current[n] = el; };
  return (
    <div className="s34-sm" aria-hidden="true">
      {[0, 1].map((c) => (
        <div key={c} className="s34-sm-ch">
          <i className="s34-sm-rms" ref={r(c * 3)} />
          <i className="s34-sm-pk" ref={r(c * 3 + 1)} />
          <i className="s34-sm-hd" ref={r(c * 3 + 2)} />
        </div>
      ))}
      {gr ? <i className="s34-sm-gr" ref={r(6)} /> : null}
    </div>
  );
}

function Inserts({ fx, target }: { fx: FxSlot[]; target: FxTarget }) {
  const api = useStudio();
  return (
    <div className="s34-ins" role="group" aria-label="Effets d'insertion">
      {fx.map((f) => <button key={f.id} type="button" className={`s34-ins-i${f.on ? "" : " is-off"}`} onClick={() => { api.setFxTarget(target); api.setTab("fx"); }} title={`${FX[f.type].label}${f.on ? "" : " (contourné)"}`}>{FX[f.type].short}</button>)}
      <button type="button" className="s34-ins-i is-add" onClick={() => { api.setFxTarget(target); api.setTab("fx"); }} aria-label="Ouvrir les effets de cette tranche" title="Effets"><Icon name="plus" size={12} /></button>
    </div>
  );
}

export function Mixer({ proj, sel, normOn, setNorm }: { proj: Project; sel: string; normOn: boolean; setNorm: (v: boolean) => void }) {
  const api = useStudio();
  const P = proj;
  const setR = (i: 0 | 1, patch: Partial<Project["returns"][0]>, key?: string) => api.update((p) => { const r = [...p.returns] as Project["returns"]; r[i] = { ...r[i], ...patch }; return { ...p, returns: r }; }, key);
  const setM = (patch: Partial<Project["master"]>, key?: string) => api.update((p) => ({ ...p, master: { ...p.master, ...patch } }), key);
  return (
    <div className="s34-mixer" role="group" aria-label="Table de mixage">
      {P.tracks.map((t) => {
        const col = trackColor(t);
        const e = (patch: Partial<typeof t>, key: string) => api.editTrack(t.id, (x) => ({ ...x, ...patch }), key);
        return (
          <div key={t.id} className={`s34-ch${sel === t.id ? " is-sel" : ""}`} style={{ "--tc": col } as CSSProperties}>
            <button type="button" className="s34-ch-h" onClick={() => api.select(t.id)} aria-pressed={sel === t.id} title={t.name}>{t.name}</button>
            <Inserts fx={t.fx} target={`t:${t.id}`} />
            <div className="s34-ch-k">
              <Knob label="Départ A" value={t.sendA} min={0} max={1} def={0} color={col} onChange={(v) => e({ sendA: v }, `sa${t.id}`)} format={pct} title={`Départ vers le retour A (${P.returns[0].name})`} />
              <Knob label="Départ B" value={t.sendB} min={0} max={1} def={0} color={col} onChange={(v) => e({ sendB: v }, `sb${t.id}`)} format={pct} title={`Départ vers le retour B (${P.returns[1].name})`} />
              <Knob label="Panor." value={t.pan} min={-1} max={1} def={0} bipolar color={col} onChange={(v) => e({ pan: snap0(v) }, `pn${t.id}`)} format={fmtPan} title="Panoramique" />
              <Knob label="Largeur" value={t.width ?? 1} min={0} max={2} def={1} color={col} onChange={(v) => e({ width: Math.abs(v - 1) < 0.03 ? 1 : v }, `wd${t.id}`)} format={pct} title="Largeur stéréo (Mid/Side) : 0 % = mono, 100 % = inchangée" />
            </div>
            <div className="s34-f-wrap">
              <Fader label={`Volume ${t.name}`} value={t.vol} min={-48} max={6} def={-6} color={col} onChange={(v) => e({ vol: v }, `v${t.id}`)}>
                <StereoMeter k={`t:${t.id}`} />
              </Fader>
            </div>
            <div className="s34-ch-ms">
              <button type="button" className="s34-ms is-m" aria-pressed={t.mute} aria-label={`Muet : ${t.name}`} onClick={() => e({ mute: !t.mute }, "")}>M</button>
              <button type="button" className="s34-ms is-s" aria-pressed={t.solo} aria-label={`Solo : ${t.name}`} onClick={() => e({ solo: !t.solo }, "")}>S</button>
              <button type="button" className="s34-ms is-r" aria-pressed={t.arm} aria-label={`Armer : ${t.name}`} onClick={() => e({ arm: !t.arm }, "")}><Icon name="rec" size={12} /></button>
            </div>
          </div>
        );
      })}
      <i className="s34-mdiv" aria-hidden="true" />
      {([0, 1] as const).map((i) => {
        const r = P.returns[i];
        return (
          <div key={`r${i}`} className="s34-ch fx" style={{ "--tc": C.goldD } as CSSProperties}>
            <span className="s34-ch-h" role="heading" aria-level={4} title={r.name}>{i ? "B" : "A"} · {r.name}</span>
            <Inserts fx={r.fx} target={i ? "r1" : "r0"} />
            <div className="s34-ch-k">
              <Knob label="Panor." value={r.pan} min={-1} max={1} def={0} bipolar onChange={(v) => setR(i, { pan: snap0(v) }, `rp${i}`)} format={fmtPan} />
            </div>
            <div className="s34-f-wrap">
              <Fader label={`Retour ${i ? "B" : "A"}`} value={r.vol} def={0} onChange={(v) => setR(i, { vol: v }, `rv${i}`)}><StereoMeter k={`r${i}`} /></Fader>
            </div>
            <div className="s34-ch-ms">
              <button type="button" className="s34-ms is-m" aria-pressed={r.mute} aria-label={`Muet : retour ${i ? "B" : "A"}`} onClick={() => setR(i, { mute: !r.mute })}>M</button>
            </div>
          </div>
        );
      })}
      <i className="s34-mdiv" aria-hidden="true" />
      <div className="s34-ch master" style={{ "--tc": C.gold } as CSSProperties}>
        <span className="s34-ch-h" role="heading" aria-level={4}>Master</span>
        <Inserts fx={P.master.fx} target="m" />
        <div className="s34-ch-k">
          <Knob label="Pousser" value={P.master.drive} min={0} max={18} def={0} step={0.5} color={C.warn} onChange={(v) => setM({ drive: v }, "mdrive")} format={(v) => (v < 0.25 ? "0 dB" : `+${v.toFixed(1).replace(".", ",")}`)} title="Gain avant le limiteur (dB) : la guerre du volume" />
          <Knob label="Plafond" value={P.master.ceiling} min={-6} max={0} def={-1} step={0.1} onChange={(v) => setM({ ceiling: v }, "mceil")} format={(v) => `${fmtDb(v)} dB`} title="Plafond du limiteur et de l'écrêteur doux (dBFS)" />
          <Knob label="Largeur" value={P.master.width} min={0} max={2} def={1} onChange={(v) => setM({ width: Math.abs(v - 1) < 0.03 ? 1 : v }, "mwidth")} format={pct} title="Largeur stéréo du mixage (Mid/Side)" />
          <div className="s34k">
            <button type="button" className={`s34-b${normOn ? " is-on" : ""}`} aria-pressed={normOn} onClick={() => setNorm(!normOn)} title="Normaliser à −14 LUFS (comme une plateforme d'écoute)" style={{ minHeight: 44, padding: "0 6px" }}>−14</button>
            <span className="s34k-l">Normal.</span>
          </div>
        </div>
        <div className="s34-f-wrap">
          <Fader label="Volume du master" value={P.master.vol} min={-48} max={0} def={-3} onChange={(v) => setM({ vol: v }, "mvol")}>
            <StereoMeter k="m" gr={(e) => e.limiter.reduction} />
          </Fader>
        </div>
        <div className="s34-ch-ms"><span className="s34-hint">limiteur : orange</span></div>
      </div>
    </div>
  );
}
