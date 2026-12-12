import { useMemo, useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, Legend, mk, px } from "../shared/plots";
import { fmt, toRad, toDeg, wavelengthCss, fresnel } from "../shared/math";
import { useSvgPointer } from "../shared/hooks";

const VERRES = [
  { value: "bk7",  label: "Crown BK7",      A: 1.5046, B: 0.00420 },
  { value: "sf10", label: "Flint SF10",     A: 1.6935, B: 0.01340 },
  { value: "silice", label: "Silice fondue", A: 1.4508, B: 0.00354 },
  { value: "eau",  label: "Eau",            A: 1.32464, B: 0.003017 },
] as const;
type Verre = (typeof VERRES)[number]["value"];
const MODES = [
  { value: "blanc", label: "Lumière blanche" },
  { value: "crucis", label: "Experimentum crucis" },
  { value: "recomb", label: "Recomposer le blanc" },
] as const;
type Mode = (typeof MODES)[number]["value"];
const RAIES = [405, 436, 470, 500, 532, 560, 589, 620, 656, 700];

/** L5 — Le prisme : déviation calculée face par face, minimum de déviation,
 *  réflexion totale à la sortie, et les deux montages de Newton. */
export function L05Prisme() {
  const [apex, setApex] = useState(60);     // angle au sommet A, °
  const [inc, setInc] = useState(58);       // incidence sur la face d'entrée, °
  const [verre, setVerre] = useState<Verre>("sf10");
  const [mode, setMode] = useState<Mode>("blanc");
  const [isole, setIsole] = useState(656);
  const [exag, setExag] = useState(1);      // amplification de la dispersion à l'écran
  const V = VERRES.find((v) => v.value === verre)!;
  const nOf = (nm: number) => V.A + V.B / Math.pow(nm / 1000, 2);

  /* Traversée d'un prisme d'angle A : i1 → r1 → r2 → i2, déviation D = i1 + i2 − A.
     Renvoie null si le rayon subit une réflexion totale sur la face de sortie. */
  function through(i1deg: number, n: number, Adeg = apex) {
    const A = toRad(Adeg), i1 = toRad(i1deg);
    const s1 = Math.sin(i1) / n;
    if (Math.abs(s1) > 1) return null;
    const r1 = Math.asin(s1);
    const r2 = A - r1;
    const s2 = n * Math.sin(r2);
    if (Math.abs(s2) > 1) return { total: true, D: NaN, i2: NaN, r1, r2 };
    const i2 = Math.asin(s2);
    return { total: false, D: toDeg(i1 + i2 - A), i2: toDeg(i2), r1, r2 };
  }
  /* Minimum de déviation : i1 = i2, sin(i) = n sin(A/2), D_min = 2i − A. */
  const dMin = (n: number) => {
    const s = n * Math.sin(toRad(apex) / 2);
    if (s > 1) return NaN;
    return 2 * toDeg(Math.asin(s)) - apex;
  };
  const iMin = (n: number) => {
    const s = n * Math.sin(toRad(apex) / 2);
    return s > 1 ? NaN : toDeg(Math.asin(s));
  };

  const nR = nOf(700), nV = nOf(405), nD = nOf(589);
  const rays = useMemo(() => RAIES.map((nm) => {
    const n = nOf(nm);
    const t = through(inc, n);
    return { nm, n, t, col: wavelengthCss(nm, 1.1) };
  }), [inc, apex, verre]);
  const okRays = rays.filter((r) => r.t && !r.t.total) as { nm: number; n: number; t: { total: false; D: number; i2: number; r1: number; r2: number }; col: string }[];
  const dispersion = okRays.length >= 2 ? Math.abs(okRays[0].t.D - okRays[okRays.length - 1].t.D) : 0;
  const auMin = okRays.length ? Math.abs(inc - iMin(nD)) < 1.2 : false;
  const anyTotal = rays.some((r) => r.t?.total);

  /* — scène : faisceau horizontal, prisme orienté selon l'incidence choisie,
       et écran placé perpendiculairement là où le spectre tombe réellement — */
  const W = 640, H = 372;
  type P = { x: number; y: number };
  const dot = (u: P, v: P) => u.x * v.x + u.y * v.y;
  const sub = (u: P, v: P) => ({ x: u.x - v.x, y: u.y - v.y });
  const add = (u: P, v: P, k = 1) => ({ x: u.x + v.x * k, y: u.y + v.y * k });
  const scl = (u: P, k: number) => ({ x: u.x * k, y: u.y * k });
  const nrm = (u: P) => scl(u, 1 / Math.hypot(u.x, u.y));
  const rot = (u: P, a: number, o: P): P => {
    const c = Math.cos(a), si = Math.sin(a), d = sub(u, o);
    return { x: o.x + d.x * c - d.y * si, y: o.y + d.x * si + d.y * c };
  };
  /* Réfraction vectorielle. La normale est réorientée contre le rayon incident :
     sans cela, la formule est fausse à la SORTIE d'un dioptre, où la normale
     sortante pointe dans le même sens que le rayon. */
  const refractV = (d: P, nRaw: P, eta: number): P | null => {
    let n = nRaw, c = -dot(nRaw, d);
    if (c < 0) { n = scl(nRaw, -1); c = -c; }
    const k = 1 - eta * eta * (1 - c * c);
    if (k < 0) return null;
    return add(scl(d, eta), n, eta * c - Math.sqrt(k));
  };
  const outNof = (f: [P, P], cen: P): P => {
    const v = sub(f[1], f[0]); let n = nrm({ x: v.y, y: -v.x });
    if (dot(n, sub(scl(add(f[0], f[1]), 0.5), cen)) < 0) n = scl(n, -1);
    return n;
  };
  const hitSeg = (o: P, d: P, p0: P, p1: P) => {
    const v = sub(p1, p0), den = d.x * v.y - d.y * v.x;
    if (Math.abs(den) < 1e-9) return null;
    const w = sub(p0, o), tt = (w.x * v.y - w.y * v.x) / den, ss = (w.x * d.y - w.y * d.x) / den;
    return tt > 1e-6 && ss >= -1e-6 && ss <= 1 + 1e-6 ? { t: tt, p: add(o, d, tt) } : null;
  };

  const dMoy0 = (() => { const d = RAIES.map((nm) => through(inc, nOf(nm))).filter((t) => t && !t.total).map((t) => t!.D);
    return d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0; })();
  const compact = mode !== "blanc";   // deux prismes à loger : le premier rétrécit
  const entry: P = mode === "recomb" ? { x: 206, y: 126 } : mode === "crucis" ? { x: 186, y: 100 } : { x: 214, y: 106 };
  /* La scène est tournée de −D/2 : le faisceau entre en montant, le spectre sort en
     descendant, symétriquement de part et d'autre de l'horizontale. Rien n'est
     déformé, seulement tourné — et au minimum de déviation la figure est symétrique,
     ce qui est exactement ce que dit la physique. */
  const incAng = -toRad(dMoy0 / 2);
  const incDir: P = { x: Math.cos(incAng), y: Math.sin(incAng) };
  const A2 = toRad(apex) / 2, hgt = compact ? 104 : 150;
  /* triangle construit puis tourné pour que l'incidence sur AB vaille exactement i₁ */
  const geom = (() => {
    let A: P = { x: entry.x + 58, y: entry.y - 92 };
    let B: P = { x: A.x - Math.tan(A2) * hgt, y: A.y + hgt };
    let C: P = { x: A.x + Math.tan(A2) * hgt, y: A.y + hgt };
    const mid = scl(add(A, B), 0.5);
    A = add(A, sub(entry, mid)); B = add(B, sub(entry, mid)); C = add(C, sub(entry, mid));
    const cen0 = { x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3 };
    const n0 = outNof([A, B], cen0);
    const base0 = Math.atan2(-n0.y, -n0.x);               // normale rentrante
    const delta = incAng + toRad(inc) - base0;            // → incidence = i₁ sur la face d'entrée
    A = rot(A, delta, entry); B = rot(B, delta, entry); C = rot(C, delta, entry);
    return { A, B, C, cen: { x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3 } };
  })();
  const { A: apexP, B: Bp, C: Cp, cen } = geom;
  const faces: [P, P][] = [[apexP, Bp], [Bp, Cp], [Cp, apexP]];
  const nAB = outNof([apexP, Bp], cen);
  /* longueur du faisceau incident bornée pour qu'il ne sorte jamais du cadre */
  const srcLen = (() => {
    let L = compact ? 150 : 186;
    if (incDir.x > 1e-3) L = Math.min(L, (entry.x - 16) / incDir.x);
    else if (incDir.x < -1e-3) L = Math.min(L, (W - 16 - entry.x) / -incDir.x);
    if (incDir.y > 1e-3) L = Math.min(L, (entry.y - 16) / incDir.y);
    else if (incDir.y < -1e-3) L = Math.min(L, (H - 16 - entry.y) / -incDir.y);
    return Math.max(46, L);
  })();
  const src: P = add(entry, incDir, -srcLen);

  const dMoy = dMoy0;
  const dirOf = (D: number) => {
    const a = incAng + toRad(dMoy + (D - dMoy) * exag);   // écart entre couleurs amplifié, jamais la déviation
    return { x: Math.cos(a), y: Math.sin(a) };
  };
  /* écran vertical, à droite : dans ce repère le spectre sort à l'horizontale */
  const screenX = 596;

  function trace(n: number, D: number) {
    const d1 = refractV(incDir, nAB, 1 / n);
    if (!d1) return null;
    let best: { t: number; p: P; f: [P, P] } | null = null;
    for (const f of faces) {
      if (f[0] === apexP && f[1] === Bp) continue;
      const h = hitSeg(entry, d1, f[0], f[1]);
      if (h && (!best || h.t < best.t)) best = { ...h, f };
    }
    if (!best) return null;
    const d2 = refractV(d1, outNof(best.f, cen), n);
    if (!d2) return { entry, exit: best.p, dir: null as P | null, end: null as P | null };
    const d3 = dirOf(D);
    if (d3.x <= 0.02) return { entry, exit: best.p, dir: d2, end: null as P | null };
    const tt = (screenX - best.p.x) / d3.x;
    const end = add(best.p, d3, tt);
    return { entry, exit: best.p, dir: d2, end: tt > 0 && end.y > 20 && end.y < H - 20 ? end : null };
  }

  /* Traversée générique d'un prisme quelconque : on cherche la face d'entrée
     (la première rencontrée), on réfracte, on cherche la face de sortie, on
     réfracte à nouveau. Sert au SECOND prisme du montage de recomposition. */
  function throughPrism(P0: P, d0: P, tri: [P, P, P], n: number) {
    const [X, Y, Z] = tri;
    const c: P = { x: (X.x + Y.x + Z.x) / 3, y: (X.y + Y.y + Z.y) / 3 };
    const fs: [P, P][] = [[X, Y], [Y, Z], [Z, X]];
    let e: { t: number; p: P; f: [P, P] } | null = null;
    for (const f of fs) { const h = hitSeg(P0, d0, f[0], f[1]); if (h && (!e || h.t < e.t)) e = { ...h, f }; }
    if (!e) return null;
    const d1 = refractV(d0, outNof(e.f, c), 1 / n);
    if (!d1) return null;
    let x2: { t: number; p: P; f: [P, P] } | null = null;
    for (const f of fs) {
      if (f[0] === e.f[0] && f[1] === e.f[1]) continue;
      const h = hitSeg(e.p, d1, f[0], f[1]); if (h && (!x2 || h.t < x2.t)) x2 = { ...h, f };
    }
    if (!x2) return null;
    const d2 = refractV(d1, outNof(x2.f, c), n);
    if (!d2) return null;
    return { a: e.p, b: x2.p, dir: d2, fIn: e.f };
  }

  const shown = mode === "blanc" ? okRays
    : mode === "crucis" ? okRays.filter((r) => r.nm === isole)
    : okRays;

  /* — Montage « experimentum crucis » —
     La couleur isolée par la fente entre dans un SECOND prisme, identique au
     premier et tourné de D pour le recevoir sous la même incidence i₁. Il la
     dévie donc une seconde fois, à peu près autant — mais il ne la décompose
     pas : il n'y a plus rien à trier. Le trajet est calculé, pas dessiné. */
  const crucisScene = (() => {
    if (mode !== "crucis" || !shown.length) return null;
    const r = shown[0];
    const g = trace(r.n, r.t.D);
    if (!g || !g.dir) return null;
    const room = (p0: P, d: P) => {
      let L = 320;
      if (d.x > 1e-3) L = Math.min(L, (W - 26 - p0.x) / d.x); else if (d.x < -1e-3) L = Math.min(L, (p0.x - 26) / -d.x);
      if (d.y > 1e-3) L = Math.min(L, (H - 26 - p0.y) / d.y); else if (d.y < -1e-3) L = Math.min(L, (p0.y - 26) / -d.y);
      return Math.max(24, L);
    };
    const S2 = 0.6, rotAng = toRad(r.t.D);
    const adv = Math.min(112, room(g.exit, g.dir) * 0.52);
    const E2 = add(g.exit, g.dir, adv);
    const shape = [apexP, Bp, Cp].map((v) => add(cen, sub(v, cen), S2));
    const w = sub(rot(add(cen, sub(entry, cen), S2), rotAng, cen), cen);
    const cen2 = sub(E2, w);
    let tri2 = shape.map((v) => add(cen2, sub(rot(v, rotAng, cen), cen))) as [P, P, P];
    const perp: P = { x: -g.dir.y, y: g.dir.x };
    const probe = throughPrism(g.exit, g.dir, tri2, r.n);
    if (probe) {
      const m0 = scl(add(probe.fIn[0], probe.fIn[1]), 0.5);
      tri2 = tri2.map((q) => add(q, scl(perp, dot(sub(probe.a, m0), perp)))) as [P, P, P];
    }
    const th = throughPrism(g.exit, g.dir, tri2, r.n);
    if (!th) return null;
    const slitC = add(g.exit, g.dir, adv * 0.44);
    const scrC2 = add(th.b, th.dir, Math.min(84, room(th.b, th.dir)));
    const scrPerp: P = { x: -th.dir.y, y: th.dir.x };
    const D2 = toDeg(Math.atan2(th.dir.y, th.dir.x)) - toDeg(Math.atan2(g.dir.y, g.dir.x));
    return { r, g, tri2, th, slitC, slitPerp: perp, scrC2, scrPerp, D2 };
  })();

  /* — Montage « recomposer le blanc » —
     Le second prisme est le PREMIER tourné de 180° (et réduit : une similitude
     ne change aucun angle). Par réversibilité du trajet lumineux, chaque rayon y
     refait à l'envers le chemin qu'il a fait dans le premier : il en ressort
     PARALLÈLE au faisceau incident — toutes les couleurs, exactement. Elles ne
     sont plus dispersées en direction, seulement décalées latéralement ; une
     lentille convergente les superpose alors en un seul point, qui est blanc.
     Tout est tracé, rien n'est dessiné à la main. */
  const recombScene = (() => {
    if (mode !== "recomb" || !okRays.length) return null;
    const midR = okRays[Math.floor(okRays.length / 2)];
    const g0 = trace(midR.n, midR.t.D);
    if (!g0 || !g0.dir || g0.dir.x < 0.15) return null;
    const S = 0.78;                                   // facteur d'échelle du second prisme
    const E2 = add(g0.exit, g0.dir, 88 / g0.dir.x);  // point d'entrée visé sur le prisme 2
    const cen2 = add(E2, sub(g0.exit, cen), S);
    let tri2 = ([apexP, Bp, Cp].map((v) => add(cen2, sub(v, cen), -S)) as [P, P, P]);
    /* Recentrage : le prisme est translaté perpendiculairement au faisceau pour que
       celui-ci entre au MILIEU de la face, et non sur un sommet. Une translation ne
       change aucune direction — la recomposition reste exacte. */
    const probe = throughPrism(g0.exit, g0.dir, tri2, midR.n);
    if (probe) {
      const m0 = scl(add(probe.fIn[0], probe.fIn[1]), 0.5);
      const w = sub(probe.a, m0);
      const perp: P = { x: -g0.dir.y, y: g0.dir.x };
      const v = scl(perp, dot(w, perp));
      tri2 = tri2.map((q) => add(q, v)) as [P, P, P];
    }
    const paths = shown.map((r) => {
      const g = trace(r.n, r.t.D);
      if (!g || !g.dir) return null;
      const th = throughPrism(g.exit, g.dir, tri2, r.n);
      if (!th || th.dir.x < 0.15) return null;
      return { r, g, th };
    }).filter(Boolean) as { r: typeof okRays[number]; g: NonNullable<ReturnType<typeof trace>>; th: NonNullable<ReturnType<typeof throughPrism>> }[];
    if (paths.length < 2) return null;
    const lensX = Math.min(screenX - 40, Math.max(...paths.map((q) => q.th.b.x)) + 22);
    if (paths.some((q) => q.th.b.x > lensX)) return null;
    const hits = paths.map((q) => add(q.th.b, q.th.dir, (lensX - q.th.b.x) / q.th.dir.x));
    const yc = hits.reduce((a, h) => a + h.y, 0) / hits.length;
    const dpar = paths[Math.floor(paths.length / 2)].th.dir;
    const f = screenX - lensX;                        // écran placé dans le plan focal
    const F: P = { x: screenX, y: yc + (f * dpar.y) / dpar.x };
    if (!isFinite(F.y) || F.y < 24 || F.y > H - 34) return null;
    const half = Math.max(26, ...hits.map((h) => Math.abs(h.y - yc))) + 14;
    /* écart résiduel de direction entre les couleurs extrêmes, en degrés :
       c'est la mesure de la recomposition, affichée telle qu'elle sort du calcul */
    const angs = paths.map((q) => toDeg(Math.atan2(q.th.dir.y, q.th.dir.x)));
    const residu = Math.max(...angs) - Math.min(...angs);
    return { tri2, paths, hits, lensX, yc, half, F, residu };
  })();
  const { ref, p, bind } = useSvgPointer(300, 190);
  const xs = mk(380, 720, 44, 282), ys = mk(Math.min(...RAIES.map((nm) => nOf(nm))) - 0.004, Math.max(...RAIES.map((nm) => nOf(nm))) + 0.004, 150, 26);
  const xd = mk(Math.max(1, iMin(nD) - 42), 88, 44, 282);
  const dAll = RAIES.map((nm) => through(inc, nOf(nm))).filter((t) => t && !t.total).map((t) => t!.D);
  const yd = mk(Math.min(...dAll) - 6, Math.max(...dAll) + 14, 150, 26);

  const R0 = fresnel(1, nD, toRad(inc));

  return (
    <VizFrame
      id="L5"
      title="Le prisme de Newton"
      question={mode === "crucis"
        ? "Isolez une couleur et envoyez-la seule dans le prisme : se décompose-t-elle encore ?"
        : mode === "recomb"
        ? "Un second prisme retourné rassemble le spectre. Que reste-t-il au bout ?"
        : "Faites tourner le prisme : à quel angle d'incidence la déviation passe-t-elle par un minimum — et pourquoi ce minimum existe-t-il ?"}
      reading={mode === "crucis"
        ? <>La couleur isolée est <b>déviée mais pas décomposée</b> : elle ressort telle quelle, avec la déviation exacte que prédit son indice n = {fmt(nOf(isole), 4)}. Si le prisme <em>fabriquait</em> la couleur, le second prisme en fabriquerait encore. C'est l'<em>experimentum crucis</em> : une expérience dont les deux hypothèses concurrentes prédisent des résultats différents.</>
        : mode === "recomb"
        ? <>Le second prisme est le premier <b>tourné de 180°</b>. Chaque couleur y refait à l'envers le chemin qu'elle vient de faire, donc en ressort <b>parallèle au faisceau de départ</b> : l'écart de direction entre le violet et le rouge retombe à {recombScene ? <>{fmt(recombScene.residu, 3)}°</> : <>zéro</>}. Les couleurs ne sont plus séparées <em>en direction</em>, seulement décalées côte à côte ; la lentille les <b>superpose</b> et le point redevient blanc. Rien n'a été perdu ni ajouté par le premier prisme — seulement trié, et le tri est réversible.</>
        : <>La déviation passe par un <b>minimum</b> à {fmt(iMin(nD), 1)}°, là où le rayon traverse le prisme symétriquement (i₁ = i₂). C'est la position où l'image est la plus stable — celle qu'on cherche pour mesurer un indice, puisque n = sin((A+D<sub>min</sub>)/2) / sin(A/2). Le {V.label} sépare ici le violet du rouge de <b>{fmt(dispersion, 2)}°</b>.</>}
      caveat={`déviation et angles calculés exactement (Snell aux deux faces, dispersion de Cauchy pour le ${V.label}) ; ${mode === "recomb" ? "le second prisme et sa traversée sont tracés sans aucune amplification, et la lentille est idéalisée (mince, sans aberration ni épaisseur)" : `seules les positions à l'écran sont amplifiées ×${fmt(exag, 1)} pour rester lisibles`}. Les couleurs sont calculées depuis les fonctions colorimétriques CIE 1931 : les bords du spectre sont réellement sombres, ce n'est pas un défaut d'affichage. Les réflexions partielles aux faces ne sont pas tracées.`}
      controls={<>
        <Choice label="Montage" value={mode} options={MODES} onChange={setMode} />
        <Range label="Angle au sommet A" value={apex} min={20} max={75} step={1} unit="°" onChange={setApex} />
        <Range label="Incidence i₁" value={inc} min={5} max={85} step={0.5} unit="°" onChange={setInc} />
        <Choice label="Matériau" value={verre} options={VERRES} onChange={setVerre} />
        {mode === "crucis" ? <Choice label="Couleur isolée" value={String(isole)}
          options={[436, 500, 532, 589, 656].map((v) => ({ value: String(v), label: `${v} nm` }))}
          onChange={(v) => setIsole(Number(v))} /> : null}
        {mode === "recomb" ? null : <Range label="Amplification à l'écran" value={exag} min={1} max={6} step={0.5} unit="×" onChange={setExag} />}
      </>}
      stats={<>
        <Metric label="n (405 nm)" value={fmt(nV, 4)} />
        <Metric label="n (700 nm)" value={fmt(nR, 4)} />
        <Metric label="Dispersion" value={fmt(dispersion, 2)} unit="°" />
        <Metric label="D minimale" value={isFinite(dMin(nD)) ? fmt(dMin(nD), 2) : "—"} unit={isFinite(dMin(nD)) ? "°" : ""} />
        <Metric label="Réfléchi à l'entrée" value={fmt(R0.R * 100, 1)} unit="%" />
      </>}
    >
      <div>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Un faisceau traverse un prisme : la marche des rayons est calculée face par face, et chaque couleur atteint l'écran à sa propre hauteur.">
          <defs>
            <linearGradient id="l5glass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="rgba(127,211,255,.24)" /><stop offset=".5" stopColor="rgba(244,236,216,.06)" /><stop offset="1" stopColor="rgba(214,172,85,.14)" />
            </linearGradient>
          </defs>
          <rect width={W} height={H} fill="#050811" />
          {mode !== "crucis" && <rect x={screenX} y="18" width="8" height={H - 48} fill="rgba(244,236,216,.06)" stroke="rgba(214,172,85,.35)" />}
          {mode !== "crucis" && <text x={screenX + 4} y={H - 12} textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">ÉCRAN</text>}

          {/* prisme */}
          <polygon points={`${apexP.x},${apexP.y} ${Cp.x},${Cp.y} ${Bp.x},${Bp.y}`} fill="url(#l5glass)" stroke="rgba(244,236,216,.55)" />
          <text x={apexP.x} y={apexP.y - 10} textAnchor="middle" fill="#d6ac55" fontSize="10">A = {apex}°</text>

          {/* normale à la face d'entrée + angle d'incidence */}
          <line x1={entry.x} y1={entry.y} x2={entry.x + nAB.x * 74} y2={entry.y + nAB.y * 74} stroke="rgba(244,236,216,.25)" strokeDasharray="4 4" />
          <text x={entry.x + nAB.x * 86} y={entry.y + nAB.y * 86} textAnchor="middle" fill="#8f8c78" fontSize="8">normale</text>

          {/* faisceau incident */}
          <line x1={src.x} y1={src.y} x2={entry.x} y2={entry.y}
            stroke={mode === "crucis" ? wavelengthCss(isole, 1.1) : "#ffffff"} strokeWidth="2.8" />
          <text x={src.x + 4} y={src.y - 12} fill="#8f8c78" fontSize="9">i₁ = {fmt(inc, 1)}°</text>

          {anyTotal && (
            <g>
              <rect x="10" y="10" width="322" height="34" rx="2" fill="rgba(13,26,44,.94)" stroke="rgba(255,154,110,.45)" />
              <text x="22" y="26" fill="#ff9a6e" fontSize="10">Réflexion totale sur la face de sortie&nbsp;:</text>
              <text x="22" y="39" fill="#8f8c78" fontSize="9">une partie du spectre ne sort plus du prisme.</text>
            </g>
          )}

          {shown.map((r) => {
            const g = trace(r.n, r.t.D);
            if (!g) return null;
            return (
              <g key={r.nm}>
                <line x1={g.entry.x} y1={g.entry.y} x2={g.exit.x} y2={g.exit.y} stroke={r.col} strokeWidth="1.5" opacity=".8" />
                {g.end && mode === "blanc" && <line x1={g.exit.x} y1={g.exit.y} x2={g.end.x} y2={g.end.y} stroke={r.col} strokeWidth="2.2" />}
                {g.end && mode === "blanc" && <circle cx={g.end.x} cy={g.end.y} r="4.6" fill={r.col} />}
              </g>
            );
          })}

          {/* lecture des deux extrêmes, dans le coin vide : sous les rayons, elle était illisible */}
          {mode === "blanc" && okRays.length > 1 && (() => {
            const ex = [okRays[0], okRays[okRays.length - 1]];
            return (
              <g>
                <rect x="12" y={H - 56} width="214" height="44" rx="2" fill="rgba(13,26,44,.88)" stroke="rgba(214,172,85,.22)" />
                {ex.map((r, i) => (
                  <g key={r.nm}>
                    <circle cx="26" cy={H - 41 + i * 17} r="4.2" fill={r.col} stroke="rgba(244,236,216,.35)" strokeWidth=".8" />
                    <text x="38" y={H - 38 + i * 17} fill="#c0b59a" fontSize="9.5">{r.nm} nm · D = {fmt(r.t.D, 1)}°</text>
                  </g>
                ))}
              </g>
            );
          })()}
          {/* second prisme, retourné : trajet réellement calculé, puis lentille */}
          {recombScene && (() => {
            const { tri2, paths, hits, lensX, yc, half, F, residu } = recombScene;
            return (
              <g>
                <polygon points={tri2.map((v) => `${v.x},${v.y}`).join(" ")}
                  fill="url(#l5glass)" stroke="rgba(244,236,216,.55)" />
                {/* lentille convergente : superpose des rayons parallèles en un point */}
                <path d={`M ${lensX} ${yc - half} Q ${lensX + 11} ${yc} ${lensX} ${yc + half} Q ${lensX - 11} ${yc} ${lensX} ${yc - half} Z`}
                  fill="rgba(127,211,255,.10)" stroke="rgba(127,211,255,.55)" />
                {paths.map((q, i) => (
                  <g key={q.r.nm}>
                    <line x1={q.g.exit.x} y1={q.g.exit.y} x2={q.th.a.x} y2={q.th.a.y} stroke={q.r.col} strokeWidth="2" />
                    <line x1={q.th.a.x} y1={q.th.a.y} x2={q.th.b.x} y2={q.th.b.y} stroke={q.r.col} strokeWidth="1.4" opacity=".8" />
                    <line x1={q.th.b.x} y1={q.th.b.y} x2={hits[i].x} y2={hits[i].y} stroke={q.r.col} strokeWidth="2" />
                    <line x1={hits[i].x} y1={hits[i].y} x2={F.x} y2={F.y} stroke={q.r.col} strokeWidth="1.6" opacity=".92" />
                  </g>
                ))}
                <circle cx={F.x} cy={F.y} r="11" fill="#ffffff" opacity=".16" />
                <circle cx={F.x} cy={F.y} r="5.4" fill="#ffffff" />
                <text x={lensX + 6} y={yc - half - 6} fill="#7fd3ff" fontSize="8" letterSpacing="1.4">LENTILLE</text>
                <text x={F.x - 14} y={F.y - 16} textAnchor="end" fill="#f4ecd8" fontSize="9">blanc</text>
                <text x={tri2[0].x} y={Math.min(...tri2.map((v) => v.y)) - 8} textAnchor="middle" fill="#5fe3ac" fontSize="9">prisme retourné</text>
                <text x={12} y={H - 12} fill="#5fe3ac" fontSize="9">
                  écart de direction restant entre le violet et le rouge&nbsp;: {fmt(residu, 3)}°
                </text>
              </g>
            );
          })()}
          {mode === "recomb" && !recombScene && (
            <g>
              <rect x="10" y="10" width="360" height="34" rx="2" fill="rgba(13,26,44,.94)" stroke="rgba(255,154,110,.45)" />
              <text x="22" y="26" fill="#ff9a6e" fontSize="10">Le second prisme ne reçoit plus le faisceau&nbsp;:</text>
              <text x="22" y="39" fill="#8f8c78" fontSize="9">réduisez l'angle au sommet ou revenez vers le minimum de déviation.</text>
            </g>
          )}
          {crucisScene && (() => {
            const { r, g, tri2, th, slitC, slitPerp, scrC2, scrPerp, D2 } = crucisScene;
            const s0 = add(slitC, slitPerp, 9), s1 = add(slitC, slitPerp, 46);
            const s2 = add(slitC, slitPerp, -9), s3 = add(slitC, slitPerp, -46);
            const e0 = add(scrC2, scrPerp, 40), e1 = add(scrC2, scrPerp, -40);
            const lab = add(scrC2, scrPerp, scrPerp.y > 0 ? 58 : -58);
            return (
              <g>
                <line x1={s0.x} y1={s0.y} x2={s1.x} y2={s1.y} stroke="rgba(214,172,85,.6)" strokeWidth="5" />
                <line x1={s2.x} y1={s2.y} x2={s3.x} y2={s3.y} stroke="rgba(214,172,85,.6)" strokeWidth="5" />
                <text x={s1.x - 7} y={s1.y + 13} textAnchor="end" fill="#8f8c78" fontSize="8.5">fente</text>
                <polygon points={tri2.map((v) => `${v.x},${v.y}`).join(" ")} fill="url(#l5glass)" stroke="rgba(244,236,216,.55)" />
                <line x1={g.exit.x} y1={g.exit.y} x2={th.a.x} y2={th.a.y} stroke={r.col} strokeWidth="2.4" />
                <line x1={th.a.x} y1={th.a.y} x2={th.b.x} y2={th.b.y} stroke={r.col} strokeWidth="1.6" opacity=".82" />
                <line x1={th.b.x} y1={th.b.y} x2={scrC2.x} y2={scrC2.y} stroke={r.col} strokeWidth="2.4" />
                <line x1={e0.x} y1={e0.y} x2={e1.x} y2={e1.y} stroke="rgba(214,172,85,.45)" strokeWidth="6" />
                <circle cx={scrC2.x} cy={scrC2.y} r="5.4" fill={r.col} />
                <text x={lab.x} y={lab.y} textAnchor="middle" fill="#8f8c78" fontSize="8.5">écran</text>
                <rect x="12" y={H - 56} width="336" height="44" rx="2" fill="rgba(13,26,44,.88)" stroke="rgba(214,172,85,.22)" />
                <circle cx="26" cy={H - 41} r="4.2" fill={r.col} stroke="rgba(244,236,216,.35)" strokeWidth=".8" />
                <text x="38" y={H - 38} fill="#c0b59a" fontSize="9.5">{r.nm} nm · déviée de {fmt(r.t.D, 1)}° par le 1ᵉʳ prisme</text>
                <text x="38" y={H - 21} fill="#5fe3ac" fontSize="9.5">puis de {fmt(D2, 1)}° par le second — et toujours pas décomposée</text>
              </g>
            );
          })()}
        </svg>

        <div className="lv__grid two">
          <div>
            <svg viewBox="0 0 300 190" ref={ref} {...bind} role="img" aria-label="Courbe de l'indice de réfraction en fonction de la longueur d'onde.">
              <rect width="300" height="190" fill="#050811" />
              <Axes x={xs} y={ys} xLabel="LONGUEUR D'ONDE (nm)" yLabel="INDICE n"
                fmtY={(v) => v.toFixed(3)} fmtX={(v) => String(Math.round(v))} />
              {RAIES.map((nm) => (
                <rect key={nm} x={px(xs, nm) - 1.6} y={26} width="3.2" height={124} fill={wavelengthCss(nm, 1)} opacity=".18" />
              ))}
              <Curve x={xs} y={ys} f={(nm) => nOf(nm)} stroke="#f3d98a" width={2} />
              {p && p.x > 44 && p.x < 282 && (() => {
                const nm = Math.round(380 + ((p.x - 44) / 238) * 340);
                return (<>
                  <line x1={px(xs, nm)} x2={px(xs, nm)} y1={26} y2={150} stroke={wavelengthCss(nm, 1)} strokeWidth="1.4" />
                  <circle cx={px(xs, nm)} cy={px(ys, nOf(nm))} r="4" fill={wavelengthCss(nm, 1.2)} />
                  <text x={px(xs, nm) < 160 ? px(xs, nm) + 8 : px(xs, nm) - 8} y="40"
                    textAnchor={px(xs, nm) < 160 ? "start" : "end"} fill="#7fd3ff" fontSize="9">{nm} nm · n = {fmt(nOf(nm), 4)}</text>
                </>);
              })()}
              <text x="150" y="16" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">DISPERSION DU {V.label.toUpperCase()}</text>
            </svg>
            <p className="lv-note">L'indice <b>décroît</b> avec la longueur d'onde : le violet est le plus dévié. Le flint SF10 disperse trois fois plus que la silice — c'est pourquoi on associe les deux dans un doublet achromatique.</p>
          </div>
          <div>
            <svg viewBox="0 0 300 190" role="img" aria-label="Déviation en fonction de l'angle d'incidence, avec son minimum.">
              <rect width="300" height="190" fill="#050811" />
              <Axes x={xd} y={yd} xLabel="INCIDENCE i₁ (°)" yLabel="DÉVIATION D (°)" fmtX={(v) => String(Math.round(v))} fmtY={(v) => v.toFixed(0)} />
              {[405, 532, 700].map((nm) => (
                <Curve key={nm} x={xd} y={yd} stroke={wavelengthCss(nm, 1.15)} width={nm === 532 ? 2 : 1.4}
                  f={(i1) => { const t = through(i1, nOf(nm)); return t && !t.total ? t.D : NaN; }} />
              ))}
              {isFinite(iMin(nD)) && (
                <g>
                  <line x1={px(xd, iMin(nD))} x2={px(xd, iMin(nD))} y1={26} y2={150} stroke="#5fe3ac" strokeDasharray="3 3" opacity=".8" />
                  <text x={px(xd, iMin(nD))} y="22" textAnchor="middle" fill="#5fe3ac" fontSize="8">D min</text>
                </g>
              )}
              {(() => { const t = through(inc, nD); return t && !t.total
                ? <Marker x={xd} y={yd} vx={inc} vy={t.D} label={`${fmt(t.D, 1)}°`} /> : null; })()}
            </svg>
            <p className="lv-note">
              {auMin
                ? <>Vous êtes <b>au minimum de déviation</b> : le trajet est symétrique, i₁ = i₂ = {fmt(iMin(nD), 1)}°. C'est la position de mesure d'un goniomètre — l'image y est stationnaire, donc insensible aux petits défauts d'orientation.</>
                : <>Approchez <b>{fmt(iMin(nD), 1)}°</b> : la courbe s'aplatit. Un minimum plat signifie qu'une erreur d'un degré sur l'orientation ne déplace presque pas l'image — c'est pour cela qu'on mesure un indice là et nulle part ailleurs.</>}
            </p>
          </div>
        </div>
        <Legend items={[{ c: "#f3d98a", l: "indice n(λ)" }, { c: "#5fe3ac", l: "minimum de déviation", dash: true }, { c: "#7fd3ff", l: "lecture au pointeur" }]} />
      </div>
    </VizFrame>
  );
}
