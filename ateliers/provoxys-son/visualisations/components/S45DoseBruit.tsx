// S45 — Sécurité : la dose de bruit. Une journée d'expositions (niveau dB(A) × durée), la dose cumulée
// (règle des 3 dB : +3 dB divise le temps admissible par deux), le niveau équivalent sur 8 h et les seuils
// réglementaires. Aucun son n'est joué : c'est un calcul, pas une mesure.
// Geste direct : glisser une pastille sur le graphique niveau × durée (haut = plus fort, droite = plus long).
import { useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useCanvas, pointerPos } from "../shared/hooks";
import { C, FONT, fmt } from "../shared/colors";
import { REF, tAdmMin, doseOf, lex8, doseAt8h, levelFor100, fmtDur, type Ex, type Rule } from "../shared/s45-dose";
import type { VizProps } from "../shared/types";

const SITUATIONS: { id: string; label: string; ex: Ex[] }[] = [
  { id: "jour", label: "Journée type", ex: [{ name: "Trajet", L: 78, min: 60 }, { name: "Casque", L: 82, min: 120 }, { name: "Concert", L: 98, min: 120 }] },
  { id: "concert", label: "Concert", ex: [{ name: "Concert", L: 100, min: 180 }] },
  { id: "casque", label: "Casque", ex: [{ name: "Casque", L: 90, min: 180 }] },
  { id: "chantier", label: "Chantier", ex: [{ name: "Chantier", L: 90, min: 480 }] },
];
const PAL = [C.phos, C.gold, C.warn, C.parch, C.sonar, C.goldB] as const;
const L_MIN = 55, L_MAX = 125, T_MIN = 1, T_MAX = 1440, MAXEX = 6;

const snapMin = (m: number) => { const s = m < 30 ? 1 : m < 120 ? 5 : m < 360 ? 15 : 30; return Math.max(T_MIN, Math.min(T_MAX, Math.round(m / s) * s)); };
const pct = (v: number) => (v >= 1000 ? fmt(v, 0) : v >= 100 ? fmt(v, 0) : v >= 10 ? fmt(v, 1) : fmt(v, 1));

export default function S45DoseBruit(_: VizProps) {
  const [ex, setEx] = useState<Ex[]>(SITUATIONS[0]!.ex.map((e) => ({ ...e })));
  const [sel, setSel] = useState(2);
  const [rule, setRule] = useState<Rule>("eu");
  const [sit, setSit] = useState("jour");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const R = REF[rule];

  const doses = ex.map((e) => doseOf(e, rule));
  const D = doses.reduce((a, b) => a + b, 0);
  const totalMin = ex.reduce((a, e) => a + e.min, 0);
  const cur = ex[Math.min(sel, ex.length - 1)]!;
  const curI = Math.min(sel, ex.length - 1);
  const tAdm = tAdmMin(cur.L, rule);
  const left = Math.max(0, (100 - D) / 100) * tAdm;
  const lex = lex8(D, rule);
  const zone = rule === "eu"
    ? (D < doseAt8h(80, "eu") ? "sous 80 dB(A)" : D < 100 ? "entre 80 et 85" : D < doseAt8h(87, "eu") ? "entre 85 et 87" : "au-dessus de 87")
    : (D < 50 ? "sous le niveau d'action" : D < 100 ? "au-dessus du niveau d'action" : "au-dessus de la limite");

  const setOne = (i: number, p: Partial<Ex>) => { setSit(""); setEx((a) => a.map((e, k) => (k === i ? { ...e, ...p } : e))); };

  // ---- geste
  const geo = useRef({ x0: 0, x1: 1, y0: 0, y1: 1 });
  const dragging = useRef(-1);
  const xOf = (m: number, x0: number, x1: number) => x0 + (Math.log(m / T_MIN) / Math.log(T_MAX / T_MIN)) * (x1 - x0);
  const minOf = (x: number, x0: number, x1: number) => T_MIN * Math.pow(T_MAX / T_MIN, (x - x0) / (x1 - x0));
  const lOf = (y: number, y0: number, y1: number) => L_MIN + ((y1 - y) / (y1 - y0)) * (L_MAX - L_MIN);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), { x0, x1, y0, y1 } = geo.current;
    let best = -1, bd = 1e9;
    ex.forEach((q, i) => {
      const dx = xOf(q.min, x0, x1) - p.x, dy = y1 - ((q.L - L_MIN) / (L_MAX - L_MIN)) * (y1 - y0) - p.y, d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0 || bd > 36) return;
    dragging.current = best; setSel(best);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const i = dragging.current; if (i < 0) return;
    const p = pointerPos(e, e.currentTarget), { x0, x1, y0, y1 } = geo.current;
    const L = Math.round(Math.max(L_MIN, Math.min(L_MAX, lOf(p.y, y0, y1))));
    const m = snapMin(minOf(Math.max(x0, Math.min(x1, p.x)), x0, x1));
    setOne(i, { L, min: m });
  };
  const onUp = () => { dragging.current = -1; };

  // ---- dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 14;
    g.clearRect(0, 0, w, h);
    const x0 = pad + 34, x1 = w - pad - 6, y0 = 26, y1 = Math.round(h * 0.6);
    geo.current = { x0, x1, y0, y1 };
    const X = (m: number) => xOf(m, x0, x1), Y = (L: number) => y1 - ((L - L_MIN) / (L_MAX - L_MIN)) * (y1 - y0);
    const fit = (txt: string[], maxW: number) => { for (const t of txt) if (g.measureText(t).width <= maxW) return t; return ""; };
    // cadre et zone de surdose (au-dessus de la courbe de 100 %)
    g.fillStyle = "rgba(7,12,26,.55)"; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.beginPath(); g.moveTo(x0, y0);
    for (let x = x0; x <= x1; x += 2) g.lineTo(x, Math.max(y0, Math.min(y1, Y(levelFor100(minOf(x, x0, x1), rule)))));
    g.lineTo(x1, y0); g.closePath(); g.fillStyle = "rgba(255,154,110,.10)"; g.fill();
    g.strokeStyle = C.line2; g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    // grilles
    g.font = `10px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "middle"; g.textAlign = "right";
    for (let L = 60; L <= 120; L += 10) { g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x0, Y(L)); g.lineTo(x1, Y(L)); g.stroke(); g.fillText(`${L}`, x0 - 5, Y(L)); }
    g.textAlign = "center"; g.textBaseline = "top";
    let lastR = -1e9;
    for (const [m, lab] of [[1, "1 min"], [5, "5 min"], [15, "15 min"], [60, "1 h"], [120, "2 h"], [240, "4 h"], [480, "8 h"], [1440, "24 h"]] as [number, string][]) {
      const x = X(m), tw = g.measureText(lab).width;
      g.strokeStyle = m === 480 ? C.line : C.grid; g.setLineDash(m === 480 ? [3, 4] : []); g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); g.setLineDash([]);
      if (x - tw / 2 > lastR + 5 && x + tw / 2 < w - 2) { g.fillStyle = m === 480 ? C.goldB : C.soft; g.fillText(lab, x, y1 + 4); lastR = x + tw / 2; }
    }
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(fit(["NIVEAU dB(A) × DURÉE (ÉCHELLE LOG) — GLISSER LES PASTILLES", "NIVEAU dB(A) × DURÉE — GLISSER LES PASTILLES", "NIVEAU × DURÉE"], x1 - x0), x0, y0 - 6);
    // courbes d'iso-dose (une par seuil)
    g.font = `10px ${FONT.mono}`;
    const lyp: number[] = []; // positions des étiquettes à 8 h, écartées d'au moins 13 px
    R.marks.forEach((mk) => { let y = Y(mk.L); for (const o of lyp) if (Math.abs(y - o) < 13) y = o + (mk.L >= R.ref ? -13 : 13); lyp.push(y); });
    R.marks.forEach((mk, k) => {
      const hot = mk.L === R.ref;
      g.strokeStyle = hot ? C.gold : "rgba(214,172,85,.5)"; g.lineWidth = hot ? 2 : 1.2; g.setLineDash(hot ? [] : [5, 4]);
      g.beginPath(); let st = false;
      for (let x = x0; x <= x1; x += 2) { const L = levelFor100(minOf(x, x0, x1), rule) + (mk.L - R.ref); const y = Y(L); if (y < y0 - 1 || y > y1 + 1) { st = false; continue; } if (!st) { g.moveTo(x, y); st = true; } else g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]); g.lineWidth = 1;
      const lx = X(480), ly = lyp[k]!, txt = `${mk.L}`;
      const tw = g.measureText(txt).width;
      g.fillStyle = "rgba(5,8,17,.85)"; g.fillRect(lx + 3, ly - 7, tw + 6, 14);
      g.fillStyle = hot ? C.goldB : C.muted; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(txt, lx + 6, ly);
    });
    // légende de la courbe de référence
    g.textAlign = "right"; g.textBaseline = "top"; g.fillStyle = C.muted; g.font = `11px ${FONT.mono}`;
    const ref = fit([`dose de 100 % : ${R.ref} dB(A) sur 8 h, +${R.q} dB = temps ÷ 2`, `100 % : ${R.ref} dB(A) / 8 h, +${R.q} dB = ÷ 2`, `100 % : ${R.ref} dB(A) / 8 h`], x1 - x0 - 10);
    if (w >= 560) g.fillText(ref, x1 - 6, y0 + 5);
    g.fillStyle = "rgba(255,154,110,.8)"; g.font = `600 10px ${FONT.roman}`;
    if (w >= 560) g.fillText(fit(["DOSE > 100 % POUR UNE SEULE EXPOSITION", "DOSE > 100 %"], x1 - x0 - 10), x1 - 6, y0 + 22);
    // pastilles
    ex.forEach((q, i) => {
      const x = X(q.min), y = Y(q.L), r = i === curI ? 12 : 10, col = PAL[i % PAL.length]!;
      g.fillStyle = col; g.globalAlpha = 0.92; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      if (i === curI) { g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 4, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1; }
      g.fillStyle = C.void; g.font = `700 11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(i + 1), x, y + 0.5);
    });
    // infobulle de l'exposition choisie
    {
      const q = cur, x = X(q.min), y = Y(q.L);
      const t = `${q.name} · ${q.L} dB(A) · ${fmtDur(q.min)} → ${pct(doses[curI]!)} %`;
      g.font = `11px ${FONT.mono}`; const tw = Math.min(g.measureText(t).width, w - 2 * pad), bw = tw + 12;
      let bx = x - bw / 2; bx = Math.max(x0 + 2, Math.min(x1 - bw - 2, bx));
      let by = y - 40; if (by < y0 + 2) by = y + 18;
      g.fillStyle = "rgba(5,8,17,.92)"; g.fillRect(bx, by, bw, 20); g.strokeStyle = PAL[curI % PAL.length]!; g.strokeRect(bx + 0.5, by + 0.5, bw - 1, 19);
      g.fillStyle = C.ink; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(fit([t, `${q.L} dB(A) · ${fmtDur(q.min)} → ${pct(doses[curI]!)} %`, `${pct(doses[curI]!)} %`], bw - 12), bx + 6, by + 10.5);
    }

    // ---- barre de dose cumulée
    const by0 = y1 + 52, bh = Math.max(24, Math.min(44, Math.round(h * 0.07))), bx0 = pad, bx1 = w - pad, BW = bx1 - bx0;
    const max = Math.max(R.marks.length ? doseAt8h(R.marks[R.marks.length - 1]!.L, rule) * 1.12 : 150, D * 1.06, 130);
    const DX = (d: number) => bx0 + (Math.min(d, max) / max) * BW;
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(fit([`DOSE CUMULÉE (100 % = ${R.ref} dB(A) PENDANT 8 H)`, "DOSE CUMULÉE (100 % = 8 H À LA RÉFÉRENCE)", "DOSE CUMULÉE"], BW), bx0, by0 - 8);
    g.fillStyle = "rgba(7,12,26,.7)"; g.fillRect(bx0, by0, BW, bh); g.strokeStyle = C.line2; g.strokeRect(bx0 + 0.5, by0 + 0.5, BW - 1, bh - 1);
    let acc = 0;
    ex.forEach((q, i) => {
      const a = DX(acc), b = DX(acc + doses[i]!); acc += doses[i]!;
      g.fillStyle = PAL[i % PAL.length]!; g.globalAlpha = 0.85; g.fillRect(a, by0 + 1, Math.max(1, b - a), bh - 2); g.globalAlpha = 1;
      g.font = `700 11px ${FONT.mono}`; g.fillStyle = C.void; g.textAlign = "center"; g.textBaseline = "middle";
      const t = `${i + 1}`; if (b - a > g.measureText(t).width + 6) g.fillText(t, (a + b) / 2, by0 + bh / 2 + 0.5);
    });
    // repères réglementaires
    g.font = `10px ${FONT.mono}`; g.textBaseline = "top"; const lastE = [-1e9, -1e9];
    const marks = R.marks.map((mk) => ({ x: DX(doseAt8h(mk.L, rule)), d: doseAt8h(mk.L, rule), label: `${mk.L}`, L: mk.L }));
    marks.forEach((mk, k) => {
      g.strokeStyle = mk.L === R.ref ? C.goldB : C.gold; g.lineWidth = mk.L === R.ref ? 2 : 1;
      g.beginPath(); g.moveTo(mk.x, by0 - 4); g.lineTo(mk.x, by0 + bh + 5 + (k % 2) * 13); g.stroke(); g.lineWidth = 1;
      const t = `${mk.label} dB(A) · ${pct(mk.d)} %`, tw = g.measureText(t).width, row = k % 2;
      const tx = Math.max(bx0, Math.min(bx1 - tw, mk.x - tw / 2));
      if (tx > lastE[row]! + 6) { g.fillStyle = mk.L === R.ref ? C.goldB : C.muted; g.textAlign = "left"; g.fillText(t, tx, by0 + bh + 7 + row * 13); lastE[row] = tx + tw; }
    });
    // valeur totale
    g.font = `700 13px ${FONT.mono}`; g.textAlign = "left"; g.textBaseline = "alphabetic";
    const tot = `${pct(D)} %`; g.fillStyle = D >= 100 ? C.warn : C.phos;
    g.fillText(tot, bx0, h - 6);
    g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`;
    g.fillText(fit([`  = ${isFinite(lex) ? fmt(lex, 1) : "—"} dB(A) sur 8 h`, ""], BW - 70), bx0 + g.measureText(tot).width + 2, h - 6);
  };
  useAnimation(draw, true, { fps: 24, visRef: wrapRef });

  const pickSit = (id: string) => { const s = SITUATIONS.find((x) => x.id === id)!; setSit(id); setEx(s.ex.map((e) => ({ ...e }))); setSel(s.ex.length - 1); };
  const add = () => { if (ex.length >= MAXEX) return; setSit(""); setEx([...ex, { name: `Exposition ${ex.length + 1}`, L: 85, min: 60 }]); setSel(ex.length); };
  const del = () => { if (ex.length <= 1) return; setSit(""); setEx(ex.filter((_, i) => i !== curI)); setSel(Math.max(0, curI - 1)); };

  return (
    <Frame id="S45"
      readouts={<>
        <Metric label="Dose cumulée" value={`${pct(D)} %`} tone={D >= 100 ? "warn" : "phos"} />
        <Metric label="Niveau équivalent sur 8 h" value={isFinite(lex) ? fmt(lex, 1) : "—"} unit="dB(A)" tone="gold" />
        <Metric label="Position" value={zone} />
        <Metric label="Temps admissible à ce niveau" value={fmtDur(tAdm)} unit={`à ${cur.L} dB(A)`} />
        <Metric label="Part de la dose" value={`${pct(doses[curI]!)} %`} unit={`exposition ${curI + 1}`} />
        <Metric label={D < 100 ? "Marge à ce niveau" : "Dépassement"} value={D < 100 ? fmtDur(left) : `×${fmt(D / 100, 1)}`} />
      </>}
      controls={<>
        <Group title="Situations">
          <div className="sv-row" role="group" aria-label="Situations">
            {SITUATIONS.map((s) => (
              <button key={s.id} type="button" className={`sv-btn${sit === s.id ? " is-primary" : ""}`} aria-pressed={sit === s.id} onClick={() => pickSit(s.id)}>{s.label}</button>
            ))}
          </div>
        </Group>
        <Choice label="Exposition réglée" value={String(curI)} onChange={(v) => setSel(Number(v))}
          options={ex.map((e, i) => ({ value: String(i), label: `${i + 1} · ${e.name}` }))} />
        <Range label="Niveau" value={cur.L} min={L_MIN} max={L_MAX} step={1} unit="dB(A)" onChange={(v) => setOne(curI, { L: Math.round(v) })} format={(v) => fmt(v, 0)} />
        <Range label="Durée" value={cur.min} min={T_MIN} max={T_MAX} log unit="" onChange={(v) => setOne(curI, { min: snapMin(v) })} format={(v) => fmtDur(snapMin(v))} />
        <div className="sv-row">
          <Button onClick={add} disabled={ex.length >= MAXEX}>Ajouter une exposition</Button>
          <Button onClick={del} disabled={ex.length <= 1}>Retirer celle-ci</Button>
        </div>
        <Choice label="Règle d'échange" value={rule} onChange={setRule}
          options={[{ value: "eu", label: REF.eu.label }, { value: "osha", label: REF.osha.label }]} />
        {totalMin > 1440 ? <Note>Plus de 24 heures d'exposition au total : réduisez une durée.</Note> : null}
        <Note>Niveaux d'exemple choisis pour illustrer, pas des mesures. Un niveau en dB(A) ne se lit pas sur un curseur de volume.</Note>
      </>}
      below={<Legend items={[
        { color: C.gold, label: `dose de 100 % (${R.ref} dB(A) pendant 8 h)` },
        { color: "rgba(214,172,85,.6)", label: rule === "eu" ? "80 et 87 dB(A) sur 8 h : valeurs d'action inférieure et limite" : "85 dB(A) sur 8 h : niveau d'action (dose de 50 %)", dash: true },
        { color: C.warn, label: "surdose : au-dessus de la courbe de 100 %" },
      ]} />}
      limits={<>Modèle à énergie égale : T<sub>adm</sub> = 8 h × 2^((L<sub>ref</sub> − L)/q), dose D = 100 % × Σ C<sub>i</sub>/T<sub>i</sub>, avec q = 3 dB et L<sub>ref</sub> = 85 dB(A) (directive 2003/10/CE, Code du travail R4431-2, recommandation NIOSH) ou q = 5 dB et L<sub>ref</sub> = 90 dBA (OSHA, niveau d'action 85 dBA). L'égalité d'énergie stricte donnerait 3,01 dB au lieu de 3 : l'écart est inférieur à 0,1 dB sur toute l'échelle. En France, 80 et 85 dB(A) sont des valeurs d'action et 87 dB(A) la valeur limite, appréciée en tenant compte des protecteurs portés ; les valeurs de crête (135, 137, 140 dB(C)) ne sont pas modélisées. Ce sont des seuils professionnels, pas une promesse d'innocuité : pour l'écoute de loisir, l'OMS retient 80 dB(A) pendant 40 heures par semaine pour un adulte, repère hebdomadaire que ce calcul sur une journée ne reproduit pas. Les concerts amplifiés relèvent du décret 2017-1244 (102 dB(A) sur 15 minutes glissantes, 118 dB(C) pour les graves). Un téléphone ou un micro de navigateur non étalonné ne donne aucun niveau d'exposition fiable : ici, le niveau est une donnée que vous saisissez.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.55} minH={400} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Dose de bruit de la journée : ${pct(D)} % de la dose de référence, soit ${isFinite(lex) ? fmt(lex, 1) : "—"} dB(A) équivalents sur 8 heures.`} />
    </Frame>
  );
}
