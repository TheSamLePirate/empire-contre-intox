// S34 — master et sonie : historique de la sonie momentanée (15 s), sonie intégrée, crêtes,
// niveaux gauche/droite (crête + RMS), sonie momentanée, réduction du limiteur, spectre et
// oscilloscope de sortie, lectures chiffrées (BS.1770), normalisation « plateforme » à −14 LUFS.
import { useRef, type CSSProperties } from "react";
import { C, FONT, fmt } from "./colors";
import { Range, Toggle, Button, Group, Note, Legend } from "./Frame";
import { Loudness, dbfs } from "./s34-dsp";
import { type Project } from "./s34-model";
import { useTick, useBox, fitCanvas, fmtDb } from "./s34-ui-common";
import { useStudio } from "./s34-api";

export type Meas = {
  meter: Loudness;
  hist: { lufs: Float32Array; peak: Float32Array; rmsL: number; rmsR: number; pkL: number; pkR: number; i: number; n: number };
  normDb: number;
};

export function MasterView({ proj, meas, normOn, setNorm, resetMeasure }: { proj: Project; meas: React.MutableRefObject<Meas>; normOn: boolean; setNorm: (v: boolean) => void; resetMeasure: () => void }) {
  const api = useStudio();
  const wrap = useRef<HTMLDivElement | null>(null), cv = useRef<HTMLCanvasElement | null>(null);
  const sw = useRef<HTMLDivElement | null>(null), scv = useRef<HTMLCanvasElement | null>(null);
  const box = useBox(wrap), sbox = useBox(sw);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const spec = useRef<Float32Array | null>(null), tb = useRef<Float32Array | null>(null);
  const lastTxt = useRef(0);
  const setM = (patch: Partial<Project["master"]>, key?: string) => api.update((p) => ({ ...p, master: { ...p.master, ...patch } }), key);
  useTick((i) => {
    const e = i.eng, s = i.playing, M = meas.current, H = M.hist, m = M.meter;
    // ---- lectures (≈ 8 fois par seconde)
    if (i.now - lastTxt.current > 120) {
      lastTxt.current = i.now;
      const I = m.integrated(), Mo = m.momentary(), ST = m.shortTerm(), pk = dbfs(m.peak);
      const set = (k: string, v: string) => { const el = refs.current[k]; if (el && el.textContent !== v) el.textContent = v; };
      set("m", Number.isFinite(Mo) && Mo > -70 ? `${fmtDb(Mo)} LUFS` : "—");
      set("st", Number.isFinite(ST) && ST > -70 ? `${fmtDb(ST)} LUFS` : "—");
      set("i", Number.isFinite(I) ? `${fmtDb(I)} LUFS` : "—");
      set("pk", Number.isFinite(pk) ? `${fmtDb(pk)} dBFS` : "—");
      set("plr", Number.isFinite(pk) && Number.isFinite(I) ? `${fmt(pk - I, 1)} LU` : "—");
      set("gr", e && s ? `${fmtDb(e.limiter.reduction)} dB` : "—");
      set("norm", normOn ? (Number.isFinite(I) ? `${fmtDb(M.normDb)} dB` : "mesure…") : "désactivée");
      set("after", normOn && Number.isFinite(I) ? `${fmtDb(I + M.normDb)} LUFS` : "—");
      set("dur", `${fmt(m.seconds(), 1)} s`);
    }
    // ---- grand canvas
    const w = box.w, h = box.h;
    const g = fitCanvas(cv.current, w, h);
    if (g) {
      g.clearRect(0, 0, w, h);
      const pad = 12, wide = w >= 620;
      const mw = wide ? Math.min(250, w * 0.28) : w - 2 * pad;
      const plot = wide ? { x: pad, y: pad, w: w - mw - 3 * pad, h: h * 0.62 - pad } : { x: pad, y: pad, w: w - 2 * pad, h: h * 0.42 };
      const mbox = wide ? { x: w - mw - pad, y: pad, w: mw, h: h * 0.62 - pad } : { x: pad, y: plot.y + plot.h + 14, w: w - 2 * pad, h: h * 0.26 };
      const sp = wide ? { x: pad, y: h * 0.62 + 14, w: w - 2 * pad, h: h * 0.38 - 14 - pad } : { x: pad, y: mbox.y + mbox.h + 14, w: w - 2 * pad, h: h - (mbox.y + mbox.h + 14) - pad };
      const DBMIN = -48;
      {
        const { x, y, w: pw, h: ph } = plot;
        g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
        g.fillText("15 DERNIÈRES SECONDES DU MASTER", x, y);
        g.font = `11px ${FONT.mono}`;
        const lw = g.measureText("−48").width + 8;
        const gx = x + lw, gy = y + 18, gw = pw - lw, gh = ph - 22;
        const Y = (db: number) => gy + (Math.min(0, Math.max(DBMIN, db)) / DBMIN) * gh;
        g.textAlign = "right"; g.textBaseline = "middle"; g.lineWidth = 1;
        for (const db of [0, -12, -24, -36, -48]) {
          const yy = Math.round(Y(db)) + 0.5; g.strokeStyle = C.line2; g.beginPath(); g.moveTo(gx, yy); g.lineTo(gx + gw, yy); g.stroke();
          g.fillStyle = C.soft; g.fillText(db === 0 ? "0" : `−${-db}`, gx - 5, yy);
        }
        g.strokeStyle = C.gold; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(gx, Y(-14) + 0.5); g.lineTo(gx + gw, Y(-14) + 0.5); g.stroke(); g.setLineDash([]);
        g.fillStyle = C.gold; g.textAlign = "left"; g.textBaseline = "bottom"; g.fillText("−14 LUFS", gx + 4, Y(-14) - 2);
        const N = H.lufs.length, dx = gw / (N - 1);
        g.fillStyle = "rgba(214,172,85,.55)";
        for (let k = 0; k < N; k++) { const v = H.peak[(H.i + k) % N]!; if (!Number.isFinite(v)) continue; g.fillRect(gx + k * dx - 0.5, Y(v), Math.max(1, dx * 0.5), 2); }
        g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 6; g.beginPath();
        let pen = false;
        for (let k = 0; k < N; k++) {
          const v = H.lufs[(H.i + k) % N]!;
          if (!Number.isFinite(v) || v < DBMIN) { pen = false; continue; }
          const xx = gx + k * dx, yy = Y(v);
          if (!pen) { g.moveTo(xx, yy); pen = true; } else g.lineTo(xx, yy);
        }
        g.stroke(); g.shadowBlur = 0; g.lineWidth = 1;
        const I = m.integrated();
        if (Number.isFinite(I)) {
          g.strokeStyle = C.ink; g.beginPath(); g.moveTo(gx, Y(I) + 0.5); g.lineTo(gx + gw, Y(I) + 0.5); g.stroke();
          g.fillStyle = C.ink; g.textAlign = "right"; const top = Y(I) < Y(-14) + 14 && Y(I) > Y(-14) - 14;
          g.textBaseline = top ? "top" : "bottom";
          g.fillText(`intégrée ${fmtDb(I)} LUFS`, gx + gw - 4, Y(I) + (top ? 3 : -2));
        }
        if (!s) {
          g.fillStyle = C.soft; g.font = `italic 13px ${FONT.serif}`; g.textAlign = "center"; g.textBaseline = "middle";
          g.fillText(H.n ? "Lecture arrêtée : la mesure est figée." : "Lancez la lecture : la sonie s'inscrit ici.", gx + gw / 2, gy + gh * 0.72, gw - 8);
        }
      }
      {
        const { x, y, w: bw0, h: bh0 } = mbox;
        g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
        g.fillText("NIVEAUX", x, y);
        const gr = e && s ? e.limiter.reduction : 0;
        const bars: { lab: string; v: number; rms?: number; gr?: boolean }[] = [
          { lab: "G", v: dbfs(H.pkL), rms: dbfs(H.rmsL) }, { lab: "D", v: dbfs(H.pkR), rms: dbfs(H.rmsR) }, { lab: "M", v: m.momentary() }, { lab: "LIM", v: gr, gr: true },
        ];
        const top = y + 18, bot = y + bh0 - 16;
        if (wide) {
          g.font = `11px ${FONT.mono}`;
          const lw = g.measureText("−48").width + 6, bw = Math.max(10, Math.min(34, (bw0 - lw - 8) / 4 - 8));
          const Y = (db: number) => top + (Math.min(0, Math.max(DBMIN, db)) / DBMIN) * (bot - top);
          g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = C.soft;
          for (const db of [0, -12, -24, -36, -48]) g.fillText(db === 0 ? "0" : `−${-db}`, x + lw - 4, Y(db));
          bars.forEach((b, k) => {
            const bx = x + lw + 4 + k * (bw + 8);
            g.fillStyle = "rgba(14,26,46,.9)"; g.fillRect(bx, top, bw, bot - top);
            if (b.gr) { const gh = (Math.min(24, -b.v) / 24) * (bot - top); g.fillStyle = C.warn; g.fillRect(bx, top, bw, gh); }
            else {
              if (b.rms !== undefined && Number.isFinite(b.rms)) { g.fillStyle = "rgba(214,172,85,.35)"; g.fillRect(bx, Y(b.rms), bw, bot - Y(b.rms)); }
              if (Number.isFinite(b.v)) {
                if (b.rms !== undefined) { g.fillStyle = b.v > -1 ? C.warn : C.goldB; g.fillRect(bx, Y(b.v) - 1, bw, 3); }
                else { g.fillStyle = C.phos; g.fillRect(bx, Y(b.v), bw, bot - Y(b.v)); }
              }
            }
            g.font = `11px ${FONT.mono}`; g.fillStyle = b.gr ? C.warn : C.soft; g.textAlign = "center"; g.textBaseline = "top";
            g.fillText(g.measureText(b.lab).width > bw + 8 ? b.lab.slice(0, 1) : b.lab, bx + bw / 2, bot + 3);
          });
          const I = m.integrated();
          if (Number.isFinite(I)) { const bx = x + lw + 4 + 2 * (bw + 8); g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(bx - 3, Y(I)); g.lineTo(bx + bw + 3, Y(I)); g.stroke(); g.lineWidth = 1; }
        } else {
          const rowH = (bh0 - 18) / 4;
          g.font = `11px ${FONT.mono}`;
          const lw = g.measureText("LIM").width + 8;
          const X = (db: number) => x + lw + ((Math.min(0, Math.max(DBMIN, db)) - DBMIN) / -DBMIN) * (bw0 - lw);
          bars.forEach((b, k) => {
            const by = top + k * rowH + 2, bh = Math.max(4, rowH - 6);
            g.fillStyle = "rgba(14,26,46,.9)"; g.fillRect(x + lw, by, bw0 - lw, bh);
            if (b.gr) { g.fillStyle = C.warn; const gw2 = (Math.min(24, -b.v) / 24) * (bw0 - lw); g.fillRect(x + bw0 - gw2, by, gw2, bh); }
            else {
              if (b.rms !== undefined && Number.isFinite(b.rms)) { g.fillStyle = "rgba(214,172,85,.35)"; g.fillRect(x + lw, by, X(b.rms) - x - lw, bh); }
              if (Number.isFinite(b.v)) {
                if (b.rms !== undefined) { g.fillStyle = b.v > -1 ? C.warn : C.goldB; g.fillRect(X(b.v) - 1, by, 3, bh); }
                else { g.fillStyle = C.phos; g.fillRect(x + lw, by, X(b.v) - x - lw, bh); }
              }
            }
            g.fillStyle = b.gr ? C.warn : C.soft; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(b.lab, x, by + bh / 2);
          });
        }
      }
      {
        const { x, y, w: sw2, h: sh } = sp;
        g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
        g.fillText("SPECTRE DE SORTIE", x, y);
        const gy = y + 16, gh = sh - 32;
        if (gh > 20) {
          const fmin = 30, fmax = Math.min(20000, (e?.c.sampleRate ?? 48000) / 2);
          const X = (f: number) => x + (Math.log(f / fmin) / Math.log(fmax / fmin)) * sw2;
          g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
          for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
            const xx = X(f);
            g.strokeStyle = C.line2; g.beginPath(); g.moveTo(Math.round(xx) + 0.5, gy); g.lineTo(Math.round(xx) + 0.5, gy + gh); g.stroke();
            if (sw2 > 420 || [100, 1000, 10000].includes(f)) { g.fillStyle = C.soft; g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), xx, gy + gh + 2); }
          }
          if (e?.analyser && s) {
            const an = e.analyser;
            if (!spec.current || spec.current.length !== an.frequencyBinCount) spec.current = new Float32Array(an.frequencyBinCount);
            an.getFloatFrequencyData(spec.current as Float32Array<ArrayBuffer>);
            const d = spec.current, binHz = e.c.sampleRate / an.fftSize;
            g.beginPath(); g.moveTo(x, gy + gh);
            const cols = Math.floor(sw2 / 2);
            for (let c = 0; c <= cols; c++) {
              const f0 = fmin * Math.pow(fmax / fmin, c / cols), f1 = fmin * Math.pow(fmax / fmin, (c + 1) / cols);
              let mx = -200; for (let b = Math.floor(f0 / binHz); b <= Math.ceil(f1 / binHz) && b < d.length; b++) mx = Math.max(mx, d[b]!);
              g.lineTo(x + (c / cols) * sw2, gy + gh - Math.max(0, Math.min(1, (mx + 100) / 80)) * gh);
            }
            g.lineTo(x + sw2, gy + gh); g.closePath();
            g.fillStyle = "rgba(95,227,200,.18)"; g.fill(); g.strokeStyle = C.phos; g.lineWidth = 1.2; g.stroke(); g.lineWidth = 1;
          }
        }
      }
    }
    // ---- oscilloscope (gauche et droite superposées)
    const og = fitCanvas(scv.current, sbox.w, sbox.h);
    if (og) {
      const w2 = sbox.w, h2 = sbox.h;
      og.clearRect(0, 0, w2, h2);
      og.fillStyle = "#04120f"; og.fillRect(0, 0, w2, h2);
      og.fillStyle = "rgba(95,227,200,.12)"; og.fillRect(0, h2 / 2, w2, 1);
      og.font = `600 10px ${FONT.roman}`; og.fillStyle = "rgba(95,227,200,.6)"; og.textBaseline = "top"; og.fillText("OSCILLOSCOPE · 20 MS", 8, 6);
      const mm = e?.mMeter;
      if (mm && s) {
        for (const [an, col] of [[mm.anL, C.phos], [mm.anR, C.gold]] as const) {
          if (!tb.current || tb.current.length !== an.fftSize) tb.current = new Float32Array(an.fftSize);
          an.getFloatTimeDomainData(tb.current as Float32Array<ArrayBuffer>);
          const d = tb.current, n = Math.min(d.length, Math.round((e!.c.sampleRate * 0.02)));
          og.strokeStyle = col; og.globalAlpha = 0.85; og.lineWidth = 1.3; og.beginPath();
          for (let k = 0; k < n; k++) { const xx = (k / n) * w2, yy = h2 / 2 - d[k]! * (h2 / 2 - 4); if (k) og.lineTo(xx, yy); else og.moveTo(xx, yy); }
          og.stroke(); og.globalAlpha = 1;
        }
      }
    }
  });
  const Met = ({ k, label, tone }: { k: string; label: string; tone?: "phos" | "warn" }) => (
    <span className={`s34-met${tone ? ` is-${tone}` : ""}`}><span>{label}</span><strong ref={(el) => { refs.current[k] = el; }}>—</strong></span>
  );
  const M = proj.master;
  return (
    <div className="s34-mgrid">
      <div className="s34-mmain">
        <div ref={wrap} className="s34-mcv" style={{ "--ar": box.w && box.w < 620 ? 0.95 : 1.9 } as CSSProperties}>
          <canvas ref={cv} role="img" aria-label="Master : sonie momentanée et intégrée, crêtes, niveaux gauche et droite, réduction du limiteur, spectre de sortie." />
        </div>
        <Legend items={[
          { color: C.phos, label: "sonie momentanée (LUFS)" }, { color: C.ink, label: "sonie intégrée" }, { color: C.gold, label: "crête d'échantillon (dBFS)" },
          { color: C.gold, label: "cible −14 LUFS", dash: true }, { color: C.warn, label: "réduction du limiteur" },
        ]} />
        <div ref={sw} className="s34-oscope"><canvas ref={scv} role="img" aria-label="Oscilloscope du master : gauche en phosphore, droite en or" /></div>
      </div>
      <div className="s34-mside">
        <div className="s34-metrics">
          <Met k="m" label="Sonie momentanée (400 ms)" tone="phos" />
          <Met k="st" label="Sonie court terme (3 s)" />
          <Met k="i" label="Sonie intégrée" tone="phos" />
          <Met k="pk" label="Crête max (échantillon)" />
          <Met k="plr" label="Écart crête − sonie" />
          <Met k="gr" label="Réduction du limiteur" tone="warn" />
          <Met k="norm" label="Gain de normalisation" />
          <Met k="after" label="Après normalisation" />
          <Met k="dur" label="Durée mesurée" />
        </div>
        <Group title="Master">
          <Range label="Volume du master" value={M.vol} min={-24} max={0} step={0.5} onChange={(v) => setM({ vol: v }, "mvol")} format={(v) => `${fmtDb(v)} dB`} />
          <Range label="Pousser le master (limiteur)" value={M.drive} min={0} max={18} step={0.5} onChange={(v) => setM({ drive: v }, "mdrive")} format={(v) => (v < 0.25 ? "0 dB" : `+${fmt(v, 1)} dB`)} />
          <Range label="Plafond" value={M.ceiling} min={-6} max={0} step={0.1} onChange={(v) => setM({ ceiling: v }, "mceil")} format={(v) => `${fmtDb(v)} dBFS`} />
          <Range label="Largeur stéréo" value={M.width} min={0} max={2} step={0.01} onChange={(v) => setM({ width: v }, "mwidth")} format={(v) => `${Math.round(v * 100)} %`} />
          <Toggle label="Normaliser à −14 LUFS" on={normOn} onChange={setNorm} />
          <Button onClick={resetMeasure}>Remettre la mesure à zéro</Button>
          <Note>Poussez le master : la crête reste collée sous le plafond, la sonie monte. Activez ensuite la normalisation : le master écrasé est baissé d'autant. À sonie égale, il ne gagne plus rien : il reste seulement plus plat. Comparez « Mur de son » et « Rythme simple », normalisation activée.</Note>
        </Group>
      </div>
    </div>
  );
}
