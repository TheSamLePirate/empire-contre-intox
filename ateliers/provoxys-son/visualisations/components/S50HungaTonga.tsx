// S50 — Hunga Tonga fait le tour du monde.
// Globe (projection orthographique, contours schématiques) sur lequel un front circulaire de surpression
// part de l'éruption à c ≈ 310 m/s, atteint l'antipode, converge et recommence : chaque station voit des
// passages successifs (d, C − d, C + d, 2C − d…). Géométrie exacte (grand cercle, célérité constante).
// Barogramme : RECONSTRUIT (impulsion schématique, amplitude indicative, météo et bruit synthétiques) :
// aucune mesure n'est affichée. Krakatoa 1883 : seuls les instants de passage sont comparés aux observations
// de Glasgow citées par le dossier.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, Legend, Note } from "../shared/Frame";
import { useAnimation, useCanvas, pointerPos } from "../shared/hooks";
import { C, FONT, fmt } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { CIRC, R_EARTH, bearing, destination, landPolys, makeView, project, toVec, type V3, type View } from "../shared/s50-geo";
import {
  EVENTS, GLASGOW_1883_H, HUNGA_T0_UTC_H, SIGMA_H, SPAN_H, DT_H, STATIONS, amplitude, frontAngle, makeSeries,
  passageHours, stationAngle, type EventId,
} from "../shared/s50-lamb";

const DEG = Math.PI / 180;
const MONTH = "janv.";

const utcLabel = (tH: number, t0: number) => {
  const tot = t0 + tH, day = 15 + Math.floor(tot / 24), h = tot - 24 * Math.floor(tot / 24);
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${day} ${MONTH} ${String(hh).padStart(2, "0")} h ${String(mm).padStart(2, "0")} UTC`;
};
const hm = (h: number) => {
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  return mm === 60 ? `${hh + 1} h 00` : `${hh} h ${String(mm).padStart(2, "0")}`;
};
const niceStep = (span: number, n: number) => {
  const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
};

export default function S50HungaTonga({ seed = 50 }: VizProps) {
  const [evId, setEvId] = useState<EventId>("hunga");
  const [stIdx, setStIdx] = useState(2);              // Tokyo
  const [tShow, setTShow] = useState(3);
  const [playing, setPlaying] = useState(true);
  const [rate, setRate] = useState<"1" | "3" | "9">("3");
  const [c, setC] = useState(310);
  const [filt, setFilt] = useState(true);
  const [win, setWin] = useState<"all" | "12">("all");
  const [follow, setFollow] = useState(true);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();

  const ev = EVENTS[evId], st = STATIONS[stIdx]!;
  const t0 = evId === "hunga" ? HUNGA_T0_UTC_H : 0;
  const ang = stationAngle(ev, st);
  const series = useMemo(() => makeSeries(ev, st, c, seed, t0), [ev, st, c, seed, t0]);

  const S = useRef({ t: 3, lat: 0, lon: 178, drag: null as null | { id: number; x: number; y: number; moved: number; kind: "globe" | "chart" }, last: 0 });
  const P = useRef({ follow, ev, st, stIdx, c, filt, win, playing, rate: Number(rate), series, evId, t0, ang });
  P.current = { follow, ev, st, stIdx, c, filt, win, playing, rate: Number(rate), series, evId, t0, ang };
  const geo = useRef<{ gx: number; gy: number; gr: number; cx0: number; cy0: number; cw: number; ch: number; view: View; pts: { i: number; x: number; y: number }[] } | null>(null);
  const polys = useMemo(() => landPolys(), []);
  const wide = size.w >= 720;

  const setT = (v: number) => { const t = Math.max(0, Math.min(SPAN_H, v)); S.current.t = t; setTShow(t); };
  const look = (lat: number, lon: number) => { S.current.lat = lat; S.current.lon = lon; };
  const onEvent = (e: EventId) => {
    setEvId(e);
    const E = EVENTS[e];
    look(E.lat * 0.5, E.lon);
    if (e === "krakatoa") { setStIdx(STATIONS.findIndex((x) => x.id === "glasgow")); setC(310); setT(0); setWin("all"); }
    else { setStIdx(2); setT(3); }
  };
  useEffect(() => { /* centre initial : Pacifique, entre Tonga et le Japon */ look(0, 178); }, []);

  // ---------------------------------------------------------------- dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const p = P.current, s = S.current;
    if (p.playing) {
      s.t += dt * p.rate;
      if (s.t >= SPAN_H) s.t = 0;
      s.last += dt;
      if (s.last > 0.12) { s.last = 0; setTShow(s.t); }
    }
    if (p.follow && !s.drag) {
      // le globe se centre sur le point du front le plus proche de la station : on voit l'onde arriver
      const th = frontAngle((p.c * 3.6 * s.t) / R_EARTH);
      const tgt = destination(p.ev.lat, p.ev.lon, Math.min(th, p.ang * 1.0 + 0.15), bearing(p.ev.lat, p.ev.lon, p.st.lat, p.st.lon));
      const cur = toVec(s.lat, s.lon);
      const k = 1 - Math.exp(-dt * 4);
      const v: V3 = [cur[0] + (tgt[0] - cur[0]) * k, cur[1] + (tgt[1] - cur[1]) * k, cur[2] + (tgt[2] - cur[2]) * k];
      const m = Math.hypot(v[0], v[1], v[2]) || 1;
      s.lat = Math.asin(v[2] / m) / DEG; s.lon = Math.atan2(v[1], v[0]) / DEG;
    }
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    const pad = 10;
    // disposition : globe | barogramme (large) ou globe au-dessus (étroit)
    const gW = wide ? Math.round(w * 0.46) : w, gH = wide ? h : Math.round(h * 0.55);
    const cx0 = wide ? gW : 0, cy0 = wide ? 0 : gH, cw = wide ? w - gW : w, ch = wide ? h : h - gH;
    drawGlobe(g, p, s, 0, 0, gW, gH, pad);
    drawChart(g, p, s, cx0 + pad, cy0 + pad, cw - 2 * pad, ch - 2 * pad);
    geo.current = { ...geo.current!, cx0, cy0, cw, ch };
    if (wide) { g.strokeStyle = C.line2; g.beginPath(); g.moveTo(gW + 0.5, pad); g.lineTo(gW + 0.5, h - pad); g.stroke(); }
    else { g.strokeStyle = C.line2; g.beginPath(); g.moveTo(pad, gH + 0.5); g.lineTo(w - pad, gH + 0.5); g.stroke(); }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  function drawGlobe(g: CanvasRenderingContext2D, p: typeof P.current, s: typeof S.current, x0: number, y0: number, W: number, H: number, pad: number) {
    const R = Math.max(40, Math.min(W, H - 24) / 2 - pad);
    const cx = x0 + W / 2, cy = y0 + 12 + (H - 12) / 2;
    const view = makeView(s.lat, s.lon);
    const pr = (v: V3): [number, number, number] => { const q = project(view, v); return [cx + R * q[0], cy - R * q[1], q[2]]; };
    // mer
    const gr = g.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
    gr.addColorStop(0, "#12233c"); gr.addColorStop(1, "#070c1a");
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
    // graticule
    g.strokeStyle = "rgba(95,227,200,.09)"; g.lineWidth = 1;
    for (let lon = -180; lon < 180; lon += 30) {
      g.beginPath(); let on = false;
      for (let lat = -90; lat <= 90; lat += 3) { const [x, y, z] = pr(toVec(lat, lon)); if (z > 0) { if (!on) { g.moveTo(x, y); on = true; } else g.lineTo(x, y); } else on = false; }
      g.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      g.beginPath(); let on = false;
      for (let lon = -180; lon <= 180; lon += 3) { const [x, y, z] = pr(toVec(lat, lon)); if (z > 0) { if (!on) { g.moveTo(x, y); on = true; } else g.lineTo(x, y); } else on = false; }
      g.stroke();
    }
    // terres
    g.fillStyle = "rgba(214,172,85,.15)"; g.strokeStyle = "rgba(214,172,85,.42)"; g.lineWidth = 1;
    for (const poly of polys) {
      const n = poly.length / 3; let any = false;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const X = poly[3 * i]! * view.e1[0] + poly[3 * i + 1]! * view.e1[1] + poly[3 * i + 2]! * view.e1[2];
        const Y = poly[3 * i]! * view.e2[0] + poly[3 * i + 1]! * view.e2[1] + poly[3 * i + 2]! * view.e2[2];
        const Z = poly[3 * i]! * view.e3[0] + poly[3 * i + 1]! * view.e3[1] + poly[3 * i + 2]! * view.e3[2];
        let qx = X, qy = Y;
        if (Z > 0) any = true; else { const m = Math.hypot(X, Y) || 1; qx = X / m; qy = Y / m; }
        if (i === 0) g.moveTo(cx + R * qx, cy - R * qy); else g.lineTo(cx + R * qx, cy - R * qy);
      }
      g.closePath();
      if (any) { g.fill(); g.stroke(); }
    }
    // front (grand cercle de rayon angulaire θ autour de la source)
    const E = p.ev, kmPerH = p.c * 3.6;
    const u = (kmPerH * s.t) / R_EARTH, dAng = (SIGMA_H * kmPerH) / R_EARTH;
    const ring = (th: number, col: string, lw: number, a: number) => {
      if (th < 0.004) return;
      g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = lw; g.beginPath(); let on = false;
      for (let b = 0; b <= 360; b += 2) {
        const [x, y, z] = pr(destination(E.lat, E.lon, th, b * DEG));
        if (z > 0) { if (!on) { g.moveTo(x, y); on = true; } else g.lineTo(x, y); } else on = false;
      }
      g.stroke(); g.globalAlpha = 1;
    };
    const th0 = frontAngle(u);
    const aRel = Math.min(1, amplitude(Math.max(th0, 0.3), 1) / 2.4);
    const wdt = 1.4 + 2.2 * aRel;
    const ahead = frontAngle(u + dAng), behind = frontAngle(Math.max(0, u - dAng));
    if (u > 0) {
      ring(ahead, C.phos, wdt, 0.95);
      ring(behind, C.warn, wdt, 0.9);
      ring(th0, C.goldB, 1, 0.7);
    }
    // source et stations
    const gs = pr(toVec(E.lat, E.lon));
    if (gs[2] > 0) {
      g.fillStyle = C.red; g.strokeStyle = C.goldB; g.lineWidth = 1.5;
      g.beginPath(); g.arc(gs[0], gs[1], 5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    const pts: { i: number; x: number; y: number }[] = [];
    g.font = `600 10px ${FONT.mono}`; g.textBaseline = "middle";
    STATIONS.forEach((s2, i) => {
      const [x, y, z] = pr(toVec(s2.lat, s2.lon));
      if (z <= 0.02) return;
      pts.push({ i, x, y });
      const sel = i === p.stIdx;
      g.fillStyle = sel ? C.phos : C.parch; g.strokeStyle = C.void; g.lineWidth = 1;
      g.beginPath(); g.arc(x, y, sel ? 5 : 3.2, 0, Math.PI * 2); g.fill(); g.stroke();
      if (sel) { g.strokeStyle = C.phos; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.stroke(); }
    });
    g.restore();
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    // noms (hors clip, mesurés, restent dans la zone)
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle";
    for (const q of pts) {
      if (q.i !== p.stIdx) continue;
      const name = STATIONS[q.i]!.short, tw = g.measureText(name).width;
      const lx = Math.max(x0 + 4, Math.min(x0 + W - tw - 4, q.x + 11)), ly = Math.max(y0 + 22, Math.min(y0 + H - 8, q.y - 12));
      g.fillStyle = "rgba(5,8,17,.7)"; g.fillRect(lx - 3, ly - 8, tw + 6, 16);
      g.fillStyle = C.phos; g.textAlign = "left"; g.fillText(name, lx, ly);
    }
    if (gs[2] > 0) {
      g.font = `600 10px ${FONT.roman}`; const nm = E.label.toUpperCase(), tw = g.measureText(nm).width;
      const lx = Math.max(x0 + 4, Math.min(x0 + W - tw - 4, gs[0] + 9)), ly = Math.min(y0 + H - 10, gs[1] + 14);
      g.fillStyle = C.goldB; g.textAlign = "left"; g.fillText(nm, lx, ly);
    }
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    const title = W > 330 ? "GLOBE · GLISSER POUR LE FAIRE TOURNER" : "GLISSER : TOURNER";
    g.fillText(title, x0 + pad, y0 + 6);
    g.textAlign = "left";
    geo.current = { gx: cx, gy: cy, gr: R, cx0: 0, cy0: 0, cw: 0, ch: 0, view, pts };
  }

  function drawChart(g: CanvasRenderingContext2D, p: typeof P.current, s: typeof S.current, x0: number, y0: number, W: number, H: number) {
    const hdr = 16;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    const kr = p.evId === "krakatoa";
    const ttl = kr ? "INSTANTS DE PASSAGE · " + p.st.short.toUpperCase() : `BAROGRAMME RECONSTRUIT · ${p.st.short.toUpperCase()}`;
    g.fillText(g.measureText(ttl).width < W ? ttl : "BAROGRAMME RECONSTRUIT", x0, y0 - 4);
    const axisW = !kr && !p.filt ? 66 : 44, bot = 38;
    const px = x0 + axisW, py = y0 + hdr + 4, pw = Math.max(40, W - axisW - 4), ph = Math.max(40, H - hdr - bot - 4);
    // fenêtre en temps
    let ta = 0, tb = SPAN_H;
    if (p.win === "12") { ta = Math.max(0, Math.min(SPAN_H - 12, s.t - 6)); tb = ta + 12; }
    const X = (t: number) => px + ((t - ta) / (tb - ta)) * pw;
    g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(px, py, pw, ph);
    g.strokeStyle = C.line; g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    // axe des temps
    const tStep = p.win === "12" ? 2 : 24;
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "center";
    let lastLab = -1e9;
    for (let t = Math.ceil(ta / tStep) * tStep; t <= tb + 1e-6; t += tStep) {
      const x = X(t);
      g.strokeStyle = "rgba(214,172,85,.12)"; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke();
      const lab = p.win === "12" ? `+${t} h` : t === 0 ? "0" : `+${t / 24} j`;
      const lw = g.measureText(lab).width;
      if (x - lw / 2 > lastLab + 6 && x + lw / 2 < x0 + W + 2) { g.fillStyle = C.soft; g.fillText(lab, x, py + ph + 5); lastLab = x + lw / 2; }
    }
    g.textAlign = "right"; g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`;
    g.textBaseline = "bottom"; g.fillText("HEURES APRÈS L'ÉRUPTION", x0 + W, y0 + H + 2); g.textBaseline = "top";
    g.textAlign = "left";
    // passages
    const hits: number[] = [];
    for (let k = 1; k <= 8; k++) { const t = passageHours(p.ang, k, p.c); if (t >= ta && t <= tb) hits.push(k); }
    // courbe
    if (!kr) {
      const arr = p.filt ? p.series.hp : p.series.raw;
      let lo: number, hi: number;
      if (p.filt) { const m = Math.max(2.4, Math.ceil(p.series.hpMax * 2) / 2); lo = -m; hi = m; }
      else { const pad2 = 0.4 + 0.05 * (p.series.hi - p.series.lo); lo = p.series.lo - pad2; hi = p.series.hi + pad2; }
      const Y = (v: number) => py + ph - ((v - lo) / (hi - lo)) * ph;
      // graduations verticales
      const ys = niceStep(hi - lo, Math.max(2, Math.floor(ph / 42)));
      g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
      for (let v = Math.ceil(lo / ys) * ys; v <= hi; v += ys) {
        const y = Y(v);
        g.strokeStyle = v === 0 && p.filt ? "rgba(214,172,85,.4)" : "rgba(214,172,85,.10)"; g.beginPath(); g.moveTo(px, y); g.lineTo(px + pw, y); g.stroke();
        g.fillStyle = C.soft; g.fillText(p.filt ? fmt(v, ys < 1 ? 1 : 0) : fmt(v, ys < 1 ? 1 : 0), px - 5, y);
      }
      g.save(); g.translate(x0 + 8, py + ph / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.textBaseline = "alphabetic";
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.fillText(p.filt ? "VARIATION (hPa)" : "PRESSION (hPa)", 0, 0); g.restore();
      // passages : repères
      g.setLineDash([3, 4]); g.lineWidth = 1;
      g.font = `600 11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
      let lastX = -1e9;
      for (const k of hits) {
        const x = X(passageHours(p.ang, k, p.c));
        g.strokeStyle = "rgba(243,217,138,.55)"; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke();
        if (x - lastX > 14) { g.fillStyle = C.goldB; g.fillText(String(k), x, py + 3); lastX = x; }
      }
      g.setLineDash([]);
      // trace : min/max par colonne
      g.strokeStyle = C.phos; g.lineWidth = 1.4; g.beginPath();
      const i0 = Math.max(0, Math.floor(ta / DT_H)), i1 = Math.min(arr.length - 1, Math.ceil(tb / DT_H));
      const cols = Math.floor(pw), perCol = Math.max(1, (i1 - i0) / cols);
      if (perCol <= 1.5) {
        for (let i = i0; i <= i1; i++) { const x = X(i * DT_H), y = Y(arr[i]!); if (i === i0) g.moveTo(x, y); else g.lineTo(x, y); }
      } else {
        for (let cI = 0; cI < cols; cI++) {
          const a = i0 + Math.floor(cI * perCol), b = Math.min(i1, i0 + Math.floor((cI + 1) * perCol));
          let mn = 1e9, mx = -1e9;
          for (let i = a; i <= b; i++) { const v = arr[i]!; if (v < mn) mn = v; if (v > mx) mx = v; }
          const x = px + cI + 0.5; g.moveTo(x, Y(mn)); g.lineTo(x, Y(mx));
        }
      }
      g.stroke();
      // curseur et valeur
      const tc = s.t;
      if (tc >= ta && tc <= tb) {
        const x = X(tc), idx = Math.min(arr.length - 1, Math.round(tc / DT_H));
        g.strokeStyle = C.goldB; g.lineWidth = 1; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke();
        g.fillStyle = C.goldB; g.beginPath(); g.arc(x, Y(arr[idx]!), 3.5, 0, Math.PI * 2); g.fill();
        // le chiffre de la valeur courante
        g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom";
        const lab = p.filt ? `${arr[idx]! >= 0 ? "+" : "−"}${fmt(Math.abs(arr[idx]!), 2)} hPa` : `${fmt(arr[idx]!, 1)} hPa`;
        const tw = g.measureText(lab).width;
        const lx = x + 8 + tw > px + pw ? x - 8 - tw : x + 8;
        g.fillStyle = "rgba(5,8,17,.75)"; g.fillRect(lx - 3, py + ph - 20, tw + 6, 16);
        g.fillStyle = C.goldB; g.textAlign = "left"; g.fillText(lab, lx, py + ph - 6);
      }
      g.textAlign = "left";
    } else {
      // Krakatoa : modèle (or) contre observations (parchemin)
      const yM = py + ph * 0.36, yO = py + ph * 0.72;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
      g.fillText("MODÈLE", px + 6, yM - 8); g.fillText(p.st.id === "glasgow" ? "OBSERVÉ (GLASGOW, 1883)" : "AUCUNE OBSERVATION CITÉE ICI", px + 6, yO - 8);
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(px, yM); g.lineTo(px + pw, yM); g.moveTo(px, yO); g.lineTo(px + pw, yO); g.stroke();
      g.font = `600 11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
      let lastX = -1e9;
      for (const k of hits) {
        const t = passageHours(p.ang, k, p.c), x = X(t);
        g.fillStyle = C.goldB; g.beginPath(); g.moveTo(x, yM - 9); g.lineTo(x + 5, yM); g.lineTo(x, yM + 9); g.lineTo(x - 5, yM); g.closePath(); g.fill();
        if (x - lastX > 30) { g.fillStyle = C.goldB; g.fillText(`${fmt(t, 0)} h`, x, yM + 12); lastX = x; }
      }
      if (p.st.id === "glasgow") {
        lastX = -1e9;
        GLASGOW_1883_H.forEach((t) => {
          if (t < ta || t > tb) return;
          const x = X(t);
          g.fillStyle = C.parch; g.beginPath(); g.arc(x, yO, 5, 0, Math.PI * 2); g.fill();
          if (x - lastX > 30) { g.fillStyle = C.parch; g.fillText(`${t} h`, x, yO + 12); lastX = x; }
        });
      }
      const tc = s.t;
      if (tc >= ta && tc <= tb) { const x = X(tc); g.strokeStyle = C.phos; g.lineWidth = 1; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke(); }
      g.textAlign = "left";
    }
    // zone de manipulation : repère
    geo.current = { ...geo.current!, cx0: px, cy0: py, cw: pw, ch: ph };
    (geo.current as unknown as { win: [number, number] }).win = [ta, tb];
  }

  // ---------------------------------------------------------------- gestes
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const gg = geo.current; if (!gg) return;
    const q = pointerPos(e, e.currentTarget);
    const inChart = q.x >= gg.cx0 && q.x <= gg.cx0 + gg.cw && q.y >= gg.cy0 - 4 && q.y <= gg.cy0 + gg.ch + 8;
    S.current.drag = { id: e.pointerId, x: q.x, y: q.y, moved: 0, kind: inChart ? "chart" : "globe" };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (inChart) scrub(q.x);
  };
  const scrub = (x: number) => {
    const gg = geo.current as unknown as { cx0: number; cw: number; win: [number, number] }; if (!gg?.win) return;
    const u = Math.max(0, Math.min(1, (x - gg.cx0) / gg.cw));
    setPlaying(false);
    setT(gg.win[0] + u * (gg.win[1] - gg.win[0]));
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = S.current.drag; if (!d || d.id !== e.pointerId) return;
    const q = pointerPos(e, e.currentTarget);
    if (d.kind === "chart") { scrub(q.x); return; }
    const gg = geo.current; if (!gg) return;
    const dx = q.x - d.x, dy = q.y - d.y;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (d.moved > 5 && P.current.follow) setFollow(false);
    const k = (1 / gg.gr) * (180 / Math.PI) * 0.9;
    S.current.lon -= dx * k / Math.max(0.25, Math.cos(S.current.lat * DEG));
    S.current.lat = Math.max(-85, Math.min(85, S.current.lat + dy * k));
    d.x = q.x; d.y = q.y;
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = S.current.drag; if (!d || d.id !== e.pointerId) return;
    S.current.drag = null;
    if (d.kind === "globe" && d.moved < 5 && geo.current) {
      const q = pointerPos(e, e.currentTarget);
      let best = -1, bd = 22 * 22;
      for (const p of geo.current.pts) { const dd = (p.x - q.x) ** 2 + (p.y - q.y) ** 2; if (dd < bd) { bd = dd; best = p.i; } }
      if (best >= 0) setStIdx(best);
    }
  };

  // ---------------------------------------------------------------- mesures
  const kmNow = c * 3.6 * tShow;
  const th = kmNow / R_EARTH;
  const frontTh = frontAngle(th);
  const distSt = ang * R_EARTH;
  const nextK = (() => { for (let k = 1; k <= 12; k++) { if (passageHours(ang, k, c) > tShow) return k; } return 0; })();
  const lastK = (() => { let n = 0; for (let k = 1; k <= 12; k++) if (passageHours(ang, k, c) <= tShow) n = k; return n; })();
  const tNext = nextK ? passageHours(ang, nextK, c) : 0;
  const aNext = nextK ? amplitude(ang, nextK) : 0;
  const lapN = Math.floor(th / (2 * Math.PI));

  return (
    <Frame id="S50"
      readouts={<>
        <Metric label="Depuis l'éruption" value={hm(tShow)} tone="phos" />
        <Metric label={evId === "hunga" ? "Heure" : "Date"} value={evId === "hunga" ? utcLabel(tShow, t0) : "27 août 1883"} />
        <Metric label="Front : distance de la source" value={fmt(frontTh * R_EARTH, 0)} unit="km" />
        <Metric label="Parcouru depuis la source" value={fmt(kmNow, 0)} unit={`km · ${fmt(kmNow / CIRC, 2)} tour`} />
        <Metric label={`Station : ${st.short}`} value={fmt(distSt, 0)} unit="km de la source" />
        <Metric label="Passages déjà vus" value={String(lastK)} tone={lastK ? "gold" : undefined} />
        <Metric label={nextK ? `Prochain : n° ${nextK}` : "Plus de passage"} value={nextK ? `+${hm(tNext)}` : "—"} unit={nextK && evId === "hunga" ? `(${utcLabel(tNext, t0)})` : ""} />
        {evId === "hunga" ? <Metric label="Amplitude indicative du prochain" value={nextK ? `≈ ${fmt(aNext, 1)}` : "—"} unit="hPa (reconstruit)" /> : null}
      </>}
      controls={<>
        <Choice label="Éruption" value={evId} onChange={onEvent}
          options={[{ value: "hunga", label: "Hunga 2022" }, { value: "krakatoa", label: "Krakatoa 1883" }]} />
        <Choice label="Station (touchez-la sur le globe)" value={String(stIdx) as string} onChange={(v) => setStIdx(Number(v))}
          options={STATIONS.map((s2, i) => ({ value: String(i), label: s2.short }))} />
        <div className="sv-row">
          <Button primary onClick={() => setPlaying((v) => !v)}>{playing ? "Pause" : "Lancer l'horloge"}</Button>
          <Button onClick={() => { setT(0); setPlaying(true); }}>Recommencer</Button>
        </div>
        <Range label="Temps (ou faites glisser sur le barogramme)" value={tShow} min={0} max={SPAN_H} step={0.05}
          onChange={(v) => { setPlaying(false); setT(v); }} format={(v) => `+${hm(v)}`} />
        <Choice label="Vitesse de l'horloge" value={rate} onChange={setRate}
          options={[{ value: "1", label: "1 h / s" }, { value: "3", label: "3 h / s" }, { value: "9", label: "9 h / s" }]} />
        <Range label="Célérité du front" value={c} min={295} max={325} step={1} onChange={setC} format={(v) => `${fmt(v, 0)} m/s`} />
        <Toggle label="Le globe suit le front vers la station" on={follow} onChange={setFollow} />
        <div className="sv-row">
          <Button onClick={() => { setFollow(false); look(ev.lat * 0.6, ev.lon); }}>Centrer sur la source</Button>
          <Button onClick={() => { setFollow(false); look(st.lat * 0.8, st.lon); }}>Centrer sur la station</Button>
        </div>
        {evId === "hunga" ? <Toggle label="Retirer la marée et la météo (filtre 3 h)" on={filt} onChange={setFilt} /> : null}
        <Choice label="Barogramme" value={win} onChange={setWin} options={[{ value: "all", label: "6 jours" }, { value: "12", label: "12 h autour du curseur" }]} />
        <Note>Le front est un anneau : <b>surpression devant</b> (vert), <b>dépression derrière</b> (orange). À l’antipode il converge, puis revient vers la source : chaque station voit l’onde passer à d, C − d, C + d, 2C − d…, avec C = {fmt(CIRC, 0)} km.</Note>
      </>}
      below={<Legend items={[
        { color: C.phos, label: "surpression (devant le front)" },
        { color: C.warn, label: "dépression (derrière)" },
        { color: C.goldB, label: "instants de passage calculés", dash: true },
      ]} />}
      limits={<>
        Géométrie exacte, mais <b>aucune mesure n’est affichée</b>. Passages : grand cercle sur une Terre sphérique de rayon {fmt(R_EARTH, 0)} km, célérité constante de {fmt(c, 0)} m/s (valeurs publiées autour de 310 m/s ; le vent la fait varier de 300 à 325 m/s selon la direction), sans dispersion. L’heure de l’éruption, vers 04 h 15 UTC le 15 janvier 2022, est celle donnée par le KNMI (Assink et al. 2022). Les stations sont des villes, <b>pas des stations IMS du TICE</b> ; leurs positions sont à l’arrondi du degré près. Barogrammes <b>reconstruits</b> : impulsion schématique d’environ une heure crête à creux, amplitude en 1/√(sin θ) avec une décroissance ajustée, calée sur ≈ 1,5 hPa aux Pays-Bas (microbarométrie du KNMI, Assink et al. 2022) ; ordre de grandeur à un facteur 2 près, à ne pas lire comme un enregistrement. Marée barométrique, météo et bruit sont synthétiques. Contours des terres schématiques. Krakatoa 1883 : seuls les instants de passage sont comparés aux sept passages notés à Glasgow (11, 25, 48, 59, 84, 94 et 121 h, d’après Gabrielson 2010) ; l’écart de quelques heures vient surtout de la célérité réelle, qui varie avec le vent et le trajet.
      </>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={wide ? 1.25 : 0.72} minH={wide ? 460 : 560} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Globe terrestre : front de pression de ${ev.name} à ${fmt(kmNow, 0)} kilomètres de la source, et barogramme reconstruit de la station ${st.name}.`} />
    </Frame>
  );
}
