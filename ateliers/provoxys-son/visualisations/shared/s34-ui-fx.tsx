// S34 — rack d'effets d'insertion : une chaîne par piste, par bus de retour et pour le master.
// Cartes réordonnables (glisser, ou flèches), contournement, préréglages ; égaliseur à courbe
// calculée (coefficients RBJ, ceux de Web Audio) avec poignées et spectre en direct ; compresseur
// avec courbe statique et réduction de gain mesurée ; porte avec son état.
import { useRef, useState, type CSSProperties, type PointerEvent as RPE } from "react";
import { C, FONT } from "./colors";
import { FX, FX_ORDER, fxParams, eqResponse, eqBands, compCurve } from "./s34-fx";
import { trackColor, clamp, fxSlot, uid, type Project, type FxSlot, type FxType } from "./s34-model";
import { AutoCanvas, Icon, IconBtn, ParamGroups, Pop, Sel, useTick, fitCanvas, fmtDb } from "./s34-ui-common";
import { useStudio, type FxTarget } from "./s34-api";
import type { FxNode } from "./s34-fx";
import type { Engine } from "./s34-engine";

export function slotsOf(P: Project, target: FxTarget): FxSlot[] {
  if (target === "m") return P.master.fx;
  if (target === "r0") return P.returns[0].fx;
  if (target === "r1") return P.returns[1].fx;
  return P.tracks.find((t) => `t:${t.id}` === target)?.fx ?? [];
}
export function withSlots(P: Project, target: FxTarget, fn: (s: FxSlot[]) => FxSlot[]): Project {
  if (target === "m") return { ...P, master: { ...P.master, fx: fn(P.master.fx) } };
  if (target === "r0" || target === "r1") {
    const i = target === "r0" ? 0 : 1;
    const rets = [...P.returns] as Project["returns"];
    rets[i] = { ...rets[i], fx: fn(rets[i].fx) };
    return { ...P, returns: rets };
  }
  return { ...P, tracks: P.tracks.map((t) => (`t:${t.id}` === target ? { ...t, fx: fn(t.fx) } : t)) };
}
export function fxNodeOf(e: Engine | null, target: FxTarget, id: string): FxNode | undefined {
  if (!e) return undefined;
  if (target === "m") return e.mChain.byId(id);
  if (target === "r0") return e.rets[0]?.chain.byId(id);
  if (target === "r1") return e.rets[1]?.chain.byId(id);
  return e.strips.get(target.slice(2))?.chain.byId(id);
}
export const targetName = (P: Project, t: FxTarget) => (t === "m" ? "Master" : t === "r0" ? `Retour A · ${P.returns[0].name}` : t === "r1" ? `Retour B · ${P.returns[1].name}` : P.tracks.find((x) => `t:${x.id}` === t)?.name ?? "Piste");

export function FxRack({ proj, target, compact }: { proj: Project; target: FxTarget; compact: boolean }) {
  const api = useStudio();
  const slots = slotsOf(proj, target);
  const [menu, setMenu] = useState(false);
  const addRef = useRef<HTMLButtonElement | null>(null);
  const dragId = useRef<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const edit = (fn: (s: FxSlot[]) => FxSlot[], key?: string) => api.update((p) => withSlots(p, target, fn), key);
  const setP = (id: string, k: string, v: number) => edit((s) => s.map((x) => (x.id === id ? { ...x, preset: "", p: { ...x.p, [k]: v } } : x)), `fx${id}${k}`);
  const move = (from: number, to: number) => edit((s) => { if (to < 0 || to >= s.length || from === to) return s; const a = s.slice(); const [x] = a.splice(from, 1); a.splice(to, 0, x!); return a; });
  const col = target.startsWith("t:") ? trackColor(proj.tracks.find((t) => `t:${t.id}` === target) ?? { color: 3 }) : target === "m" ? C.gold : C.goldD;
  const chips: { v: FxTarget; l: string; c: string }[] = [
    ...proj.tracks.map((t) => ({ v: `t:${t.id}`, l: t.name, c: trackColor(t) })),
    { v: "r0", l: `A · ${proj.returns[0].name}`, c: C.goldD }, { v: "r1", l: `B · ${proj.returns[1].name}`, c: C.goldD }, { v: "m", l: "Master", c: C.gold },
  ];
  return (
    <div className="s34-fxr" style={{ "--tc": col } as CSSProperties}>
      <div className="s34-fx-targets" role="radiogroup" aria-label="Chaîne d'effets à modifier">
        {chips.map((c) => (
          <button key={c.v} type="button" role="radio" aria-checked={target === c.v} className={`s34-chip${target === c.v ? " is-on" : ""}`} style={{ "--cc": c.c } as CSSProperties}
            onClick={() => api.setFxTarget(c.v)}>
            <i />{c.l}<small>{slotsOf(proj, c.v).length || ""}</small>
          </button>
        ))}
      </div>
      <div className="s34-fx-head">
        <p className="s34-fx-t">Effets d'insertion · <b>{targetName(proj, target)}</b></p>
        <span className="s34-hint">{target.startsWith("t:") ? "Le son de l'instrument traverse les effets de gauche à droite, avant le volume et le panoramique." : target === "m" ? "Tout le mixage traverse ces effets, puis « pousser », le limiteur et l'écrêteur doux du master." : "Bus de retour : les pistes y envoient une part de leur son (départs A et B de la table de mixage)."}</span>
        <button ref={addRef} type="button" className="s34-b is-acc" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} disabled={slots.length >= 8}><Icon name="plus" /> Ajouter un effet</button>
        <Pop open={menu} onClose={() => setMenu(false)} label="Ajouter un effet" className="s34-menu s34-menu-fx" anchorRef={addRef}>
          <p className="s34-menu-h">Ajouter un effet</p>
          {FX_ORDER.map((ty) => (
            <button key={ty} type="button" className="s34-mi" onClick={() => {
              setMenu(false);
              const pr = FX[ty].presets[0];
              edit((s) => [...s, fxSlot(ty, { ...(pr?.p ?? {}) }, pr?.id ?? "")]);
            }}><b>{FX[ty].label}</b><small>{FX[ty].desc}</small></button>
          ))}
        </Pop>
      </div>
      {!slots.length ? <p className="s34-empty">Aucun effet sur cette chaîne. « Ajouter un effet » : égaliseur, compresseur, saturation, réducteur, chorus, flanger, phaser, filtre animé, délai, réverbération, porte, image stéréo.</p> : null}
      <div className="s34-fx-list">
        {slots.map((s, i) => {
          const def = FX[s.type], P = fxParams(s);
          return (
            <section key={s.id} className={`s34-fxc${s.on ? "" : " is-off"}${over === i ? " is-over" : ""}`} aria-label={`${def.label}${s.on ? "" : " (contourné)"}`}
              onDragOver={(e) => { if (dragId.current) { e.preventDefault(); setOver(i); } }}
              onDragLeave={() => setOver((o) => (o === i ? null : o))}
              onDrop={(e) => { e.preventDefault(); const from = slots.findIndex((x) => x.id === dragId.current); dragId.current = null; setOver(null); if (from >= 0) move(from, i); }}>
              <header className="s34-fxc-h">
                <span className="s34-fxc-grip" draggable={!compact} onDragStart={(e) => { dragId.current = s.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", s.id); }} onDragEnd={() => { dragId.current = null; setOver(null); }}
                  title="Glisser pour réordonner" aria-hidden="true"><Icon name="grip" size={14} /></span>
                <span className="s34-fxc-n">{i + 1}</span>
                <h4>{def.label}</h4>
                <button type="button" className={`s34-pw${s.on ? " is-on" : ""}`} aria-pressed={s.on} aria-label={`${s.on ? "Contourner" : "Activer"} : ${def.label}`} title={s.on ? "Actif (cliquer pour contourner)" : "Contourné (cliquer pour activer)"}
                  onClick={() => edit((x) => x.map((y) => (y.id === s.id ? { ...y, on: !y.on } : y)))}><Icon name="power" size={15} /></button>
              </header>
              <div className="s34-fxc-bar">
                <Sel label="Préréglage" hideLabel value={s.preset || "__"} options={[...(s.preset ? [] : [{ v: "__", l: "réglage libre" }]), ...def.presets.map((p) => ({ v: p.id, l: p.label }))]}
                  onChange={(v) => { const pr = def.presets.find((p) => p.id === v); if (pr) edit((x) => x.map((y) => (y.id === s.id ? { ...y, preset: pr.id, p: { ...pr.p } } : y))); }} />
                <IconBtn icon="left" label="Placer plus tôt dans la chaîne" onClick={() => move(i, i - 1)} disabled={i === 0} />
                <IconBtn icon="right" label="Placer plus tard dans la chaîne" onClick={() => move(i, i + 1)} disabled={i === slots.length - 1} />
                <IconBtn icon="dup" label="Dupliquer l'effet" onClick={() => edit((x) => { const a = x.slice(); a.splice(i + 1, 0, { ...s, id: uid("f"), p: { ...s.p } }); return a; })} disabled={slots.length >= 8} />
                <IconBtn icon="trash" label={`Retirer : ${def.label}`} onClick={() => edit((x) => x.filter((y) => y.id !== s.id))} danger />
              </div>
              {s.type === "eq" ? <EqCurve slot={s} P={P} target={target} set={(k, v) => setP(s.id, k, v)} /> : null}
              {s.type === "comp" ? <CompVis slot={s} P={P} target={target} /> : null}
              {s.type === "gate" ? <GateLed slot={s} target={target} /> : null}
              <ParamGroups params={def.params} values={P} onChange={(k, v) => setP(s.id, k, v)} className="is-fx" />
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ égaliseur
const EQ_F = (() => { const n = 240, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = 20 * Math.pow(1000, i / (n - 1)); return a; })();
function EqCurve({ slot, P, target, set }: { slot: FxSlot; P: Record<string, number>; target: FxTarget; set: (k: string, v: number) => void }) {
  const cv = useRef<HTMLCanvasElement | null>(null), wrap = useRef<HTMLDivElement | null>(null);
  const spec = useRef<Float32Array | null>(null);
  const drag = useRef<number | null>(null);
  const [hot, setHot] = useState<number | null>(null);
  const keys = [["lf", "lg"], ["af", "ag", "aq"], ["bf", "bg", "bq"], ["hf", "hg"]] as const;
  const fs = 48000;
  const geo = (w: number, h: number) => ({ x0: 34, x1: w - 8, y0: 8, y1: h - 18, X: (f: number) => 34 + (Math.log(f / 20) / Math.log(1000)) * (w - 42), Y: (d: number) => 8 + ((18 - clamp(d, -18, 18)) / 36) * (h - 26) });
  const Pref = useRef(P); Pref.current = P;
  useTick((i) => {
    const el = wrap.current; if (!el) return;
    const w = el.clientWidth, h = el.clientHeight;
    const g = fitCanvas(cv.current, w, h); if (!g) return;
    const G = geo(w, h), Pp = Pref.current;
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#050a14"; g.fillRect(0, 0, w, h);
    // spectre en direct de la sortie de la chaîne visée
    const e = i.eng;
    const an = !e ? null : target === "m" ? e.mMeter?.anL : target === "r0" ? e.rets[0]?.meter?.anL : target === "r1" ? e.rets[1]?.meter?.anL : e.strips.get(target.slice(2))?.meter?.anL;
    if (an && i.playing) {
      if (!spec.current || spec.current.length !== an.frequencyBinCount) spec.current = new Float32Array(an.frequencyBinCount);
      an.getFloatFrequencyData(spec.current as Float32Array<ArrayBuffer>);
      const d = spec.current, binHz = e!.c.sampleRate / an.fftSize;
      g.beginPath(); g.moveTo(G.x0, G.y1);
      for (let x = G.x0; x <= G.x1; x += 2) {
        const f = 20 * Math.pow(1000, (x - G.x0) / (G.x1 - G.x0)), b = Math.min(d.length - 1, Math.round(f / binHz));
        const v = clamp(((d[b] ?? -120) + 100) / 80, 0, 1);
        g.lineTo(x, G.y1 - v * (G.y1 - G.y0));
      }
      g.lineTo(G.x1, G.y1); g.closePath(); g.fillStyle = "rgba(95,227,200,.10)"; g.fill();
    }
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    for (const d of [12, 6, 0, -6, -12]) { const y = Math.round(G.Y(d)) + 0.5; g.fillStyle = d === 0 ? "rgba(214,172,85,.3)" : C.line2; g.fillRect(G.x0, y, G.x1 - G.x0, 1); g.fillStyle = C.soft; g.fillText(d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "0", G.x0 - 4, y); }
    g.textAlign = "center"; g.textBaseline = "top";
    for (const [f, l] of [[50, "50"], [100, "100"], [200, "200"], [500, "500"], [1000, "1k"], [2000, "2k"], [5000, "5k"], [10000, "10k"]] as const) {
      const x = Math.round(G.X(f)) + 0.5; g.fillStyle = C.line2; g.fillRect(x, G.y0, 1, G.y1 - G.y0);
      if (w > 380 || [100, 1000, 10000].includes(f)) { g.fillStyle = C.soft; g.fillText(l, x, G.y1 + 3); }
    }
    const R = eqResponse(Pp, EQ_F, fs);
    const cols = [C.warn, C.goldB, C.phos, "#9fb8ff"].map(() => "rgba(214,172,85,.35)");
    R.bands.forEach((b, k) => {
      g.strokeStyle = cols[k]!; g.lineWidth = 1; g.beginPath();
      for (let j = 0; j < EQ_F.length; j++) { const x = G.X(EQ_F[j]!), y = G.Y(b[j]!); if (j) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
    });
    g.strokeStyle = slot.on ? C.goldB : C.soft; g.lineWidth = 2.2; g.beginPath();
    for (let j = 0; j < EQ_F.length; j++) { const x = G.X(EQ_F[j]!), y = G.Y(R.total[j]!); if (j) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    eqBands(Pp).forEach((b, k) => {
      const x = G.X(b.f), y = b.type === "highpass" || b.type === "lowpass" ? G.Y(0) : G.Y(b.g);
      g.beginPath(); g.arc(x, y, hot === k || drag.current === k ? 8 : 6, 0, Math.PI * 2);
      g.fillStyle = hot === k || drag.current === k ? C.goldB : "#0b1424"; g.fill(); g.strokeStyle = C.goldB; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = hot === k || drag.current === k ? "#050811" : C.goldB; g.font = `10px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(k + 1), x, y + 0.5);
    });
  });
  const pick = (x: number, y: number) => {
    const el = wrap.current!; const G = geo(el.clientWidth, el.clientHeight);
    let best = -1, bd = 22;
    eqBands(P).forEach((b, k) => { const bx = G.X(b.f), by = b.type === "highpass" || b.type === "lowpass" ? G.Y(0) : G.Y(b.g); const d = Math.hypot(bx - x, by - y); if (d < bd) { bd = d; best = k; } });
    return best;
  };
  const apply = (k: number, x: number, y: number) => {
    const el = wrap.current!; const G = geo(el.clientWidth, el.clientHeight);
    const f = 20 * Math.pow(1000, clamp((x - G.x0) / (G.x1 - G.x0), 0, 1));
    const d = clamp(18 - ((y - G.y0) / (G.y1 - G.y0)) * 36, -18, 18);
    const [fk, gk] = keys[k]!;
    const lim = k === 0 ? [20, 800] : k === 1 ? [60, 8000] : k === 2 ? [200, 16000] : [1000, 20000];
    set(fk, Math.round(clamp(f, lim[0]!, lim[1]!)));
    const b = eqBands(P)[k]!;
    if (b.type !== "highpass" && b.type !== "lowpass") set(gk, Math.round(d * 2) / 2);
  };
  return (
    <div ref={wrap} className="s34-eq" onWheel={(e) => {
      const r = e.currentTarget.getBoundingClientRect(), k = pick(e.clientX - r.left, e.clientY - r.top);
      if (k === 1 || k === 2) { const qk = k === 1 ? "aq" : "bq"; set(qk, clamp((P[qk] ?? 1) * Math.pow(1.0015, -e.deltaY), 0.3, 10)); }
    }}>
      <canvas ref={cv} role="img" aria-label="Courbe de l'égaliseur : glisser les points 1 à 4 (fréquence, gain), molette sur 2 et 3 : largeur (Q)"
        onPointerDown={(e: RPE<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); const k = pick(e.clientX - r.left, e.clientY - r.top); if (k < 0) return; drag.current = k; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ } }}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (drag.current !== null) apply(drag.current, x, y); else { const k = pick(x, y); if (k !== hot) setHot(k < 0 ? null : k); } }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => setHot(null)} />
    </div>
  );
}

function CompVis({ slot, P, target }: { slot: FxSlot; P: Record<string, number>; target: FxTarget }) {
  const grRef = useRef<HTMLElement | null>(null), valRef = useRef<HTMLElement | null>(null);
  useTick((i) => {
    const n = fxNodeOf(i.eng, target, slot.id);
    const gr = n?.gr ? n.gr() : 0;
    const p = clamp(-gr / 24, 0, 1);
    if (grRef.current) grRef.current.style.transform = `scaleY(${p.toFixed(3)})`;
    if (valRef.current) { const t = `${fmtDb(gr)} dB`; if (valRef.current.textContent !== t) valRef.current.textContent = t; }
  });
  return (
    <div className="s34-compv">
      <AutoCanvas className="s34-comp-cv" label="Courbe statique du compresseur : niveau de sortie en fonction du niveau d'entrée" deps={[P]} draw={(g, w, h) => {
        const x0 = 28, y0 = 6, s = Math.min(w - x0 - 6, h - 22), X = (d: number) => x0 + ((d + 60) / 60) * s, Y = (d: number) => y0 + (-d / 60) * s;
        g.fillStyle = "#050a14"; g.fillRect(x0, y0, s, s);
        g.strokeStyle = C.line2; g.lineWidth = 1;
        for (const d of [-48, -36, -24, -12]) { g.beginPath(); g.moveTo(X(d), y0); g.lineTo(X(d), y0 + s); g.moveTo(x0, Y(d)); g.lineTo(x0 + s, Y(d)); g.stroke(); }
        g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(-60), Y(-60)); g.lineTo(X(0), Y(0)); g.stroke(); g.setLineDash([]);
        g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath();
        for (let d = -60; d <= 0; d += 0.5) { const o = compCurve(d, P); if (d === -60) g.moveTo(X(d), Y(Math.max(-60, o))); else g.lineTo(X(d), Y(Math.max(-60, o))); }
        g.stroke();
        g.fillStyle = C.warn; g.fillRect(X(P.thr ?? -20) - 0.5, y0, 1, s);
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
        g.fillText("0", x0 - 4, Y(0) + 5); g.fillText("−60", x0 - 3, Y(-60) - 4);
        g.textAlign = "center"; g.textBaseline = "top"; g.fillText("entrée (dB)", x0 + s / 2, y0 + s + 3);
      }} />
      <div className="s34-grm" title="Réduction de gain mesurée">
        <span className="s34-gk">Réduction</span>
        <div className="s34-grm-b"><i ref={(el) => { grRef.current = el; }} /></div>
        <b ref={(el) => { valRef.current = el; }}>0 dB</b>
      </div>
    </div>
  );
}

function GateLed({ slot, target }: { slot: FxSlot; target: FxTarget }) {
  const ref = useRef<HTMLElement | null>(null);
  useTick((i) => {
    const n = fxNodeOf(i.eng, target, slot.id);
    const g = n?.gate ?? 0;
    if (ref.current) { const v = `${Math.round(g * 100)}`; if (ref.current.dataset.g !== v) { ref.current.dataset.g = v; ref.current.style.opacity = String(0.25 + 0.75 * g); } }
  });
  return <p className="s34-gate"><i ref={(el) => { ref.current = el; }} /> Porte ouverte quand le témoin est allumé.</p>;
}
export type { FxType };
