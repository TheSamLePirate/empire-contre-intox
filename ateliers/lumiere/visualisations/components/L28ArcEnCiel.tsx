import { useMemo, useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric, Action } from "../shared/VizFrame";
import { Axes, Curve, Marker, Legend, mk, px } from "../shared/plots";
import { fmt, toRad, toDeg, wavelengthCss, nWater, rainbowAngle, rainbowB, fresnel } from "../shared/math";
import { useSvgPointer, useRaf } from "../shared/hooks";

const VUES = [
  { value: "film", label: "Le film" },
  { value: "goutte", label: "Dans la goutte" },
  { value: "courbe", label: "Pourquoi un arc" },
  { value: "ciel", label: "Le ciel" },
] as const;
type Vue = (typeof VUES)[number]["value"];
const SPECTRE = [400, 425, 450, 475, 500, 525, 550, 575, 600, 625, 650, 675, 700];
/* Les sept couleurs suivies dans le film, du violet au rouge. */
const FILM = [410, 450, 490, 530, 570, 620, 680];
const FILM_PERIOD = 9;     // secondes pour un passage complet, pause finale comprise
const FILM_HOLD = 0.22;    // part de la période où l'image finale reste affichée

/** L28 — L'arc-en-ciel : ce que Thierry de Freiberg a vu dans une sphère d'eau
 *  en 1304, et ce que Descartes en a tiré en 1637. */
export function L28ArcEnCiel() {
  const [b, setB] = useState(0.86);        // paramètre d'impact, en rayons
  const [k, setK] = useState(1);           // nombre de réflexions internes
  const [nm, setNm] = useState(589);       // longueur d'onde tracée
  const [vue, setVue] = useState<Vue>("film");
  const [rayons, setRayons] = useState(true);
  const [blanc, setBlanc] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [offset, setOffset] = useState(0);       // décalage du curseur « instant » quand on pilote à la main
  const [disp, setDisp] = useState(4);            // amplification VISUELLE de la dispersion (les angles affichés restent réels)
  const [fuites, setFuites] = useState(true);
  const tFilm = useRaf(vue === "film" && playing, 1);
  const n = nWater(nm / 1000);

  const bMin = rainbowB(n, k);
  const angle = rainbowAngle(b, n, k);
  const angleMin = rainbowAngle(bMin, n, k);
  const ti = toDeg(Math.asin(Math.min(1, b)));
  const tr = toDeg(Math.asin(Math.min(1, b / n)));
  const F = fresnel(1, n, toRad(ti));

  /* Intensité relative renvoyée : Fresnel à l'entrée (transmis), à chaque
     réflexion interne (réfléchi), puis à la sortie (transmis). */
  const Fin = fresnel(1, n, toRad(ti));
  const Fint = fresnel(n, 1, toRad(tr));
  const throughput = Fin.T * Math.pow(Fint.R, k) * (1 - Fint.R);

  const arcs = useMemo(() => SPECTRE.map((w) => {
    const nn = nWater(w / 1000);
    return { nm: w, n: nn, a1: rainbowAngle(rainbowB(nn, 1), nn, 1)!, a2: rainbowAngle(rainbowB(nn, 2), nn, 2)!, col: wavelengthCss(w, 1.15) };
  }), []);
  const p1 = { rouge: arcs[arcs.length - 1].a1, violet: arcs[0].a1 };
  const p2 = { rouge: arcs[arcs.length - 1].a2, violet: arcs[0].a2 };

  /* ---- géométrie exacte : réfraction et réflexions vectorielles dans la sphère ---- */
  const R = 104, C = { x: 322, y: 158 };
  type P = { x: number; y: number };
  const dot = (a: P, b: P) => a.x * b.x + a.y * b.y;
  const add = (a: P, b: P, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });
  const scl = (a: P, k: number) => ({ x: a.x * k, y: a.y * k });
  const nrm = (a: P) => scl(a, 1 / Math.hypot(a.x, a.y));
  const reflect = (d: P, n: P) => add(d, n, -2 * dot(d, n));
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

  /** Trajet complet : entrée → k réflexions internes → sortie. */
  function path(bb: number, nn: number, kk: number) {
    const s = Math.min(0.99999, bb);
    // le rayon arrive horizontalement, à la hauteur b·R au-dessus du centre
    const P0 = { x: C.x - R * Math.sqrt(1 - s * s), y: C.y - s * R };
    const dIn = { x: 1, y: 0 };
    let n = scl(add(P0, C, -1), 1 / R);              // normale sortante au point d'entrée
    let d = refractV(dIn, n, 1 / nn);
    if (!d) return null;
    const pts: P[] = [{ x: P0.x - 120, y: P0.y }, P0];
    let cur = P0;
    for (let i = 0; i <= kk; i++) {
      // seconde intersection de la demi-droite avec le cercle : t = −2 (cur−C)·d
      const t = -2 * dot(add(cur, C, -1), d);
      if (!(t > 1e-6)) return null;
      cur = add(cur, d, t);
      pts.push(cur);
      n = scl(add(cur, C, -1), 1 / R);
      if (i < kk) { d = reflect(d, n); }
      else {
        const out = refractV(d, n, nn);              // n → 1 : sortie vers l'air
        if (!out) return null;
        d = out;
      }
    }
    pts.push(add(cur, nrm(d), 210));
    return pts;
  }
  const trail = path(b, n, k);

  /* ---------------- LE FILM : un rayon blanc entre, se sépare, se réfléchit, ressort ---------------- */
  const FC = { x: 424, y: 232 }, FR = 110, FX0 = 22;
  const nRef = nWater(0.589);
  const nGeom = (w: number) => nRef + (nWater(w / 1000) - nRef) * disp;   // seulement pour le tracé
  type Leak = { p: P; d: P; T: number; at: number };
  type Film = { nm: number; col: string; pts: P[]; cum: number[]; total: number; leaks: Leak[]; exitDir: P; exitPt: P; hits: P[]; angle: number };
  const film: { entry: P; lAir: number; rays: Film[] } | null = useMemo(() => {
    const sb = Math.min(0.99999, b);
    const entry = { x: FC.x - FR * Math.sqrt(1 - sb * sb), y: FC.y - sb * FR };
    const dIn = { x: 1, y: 0 };
    const rays: Film[] = [];
    for (const w of FILM) {
      const nn = nGeom(w);
      let nrm0 = scl(add(entry, FC, -1), 1 / FR);
      let d = refractV(dIn, nrm0, 1 / nn);
      if (!d) continue;
      const pts: P[] = [entry]; const leaks: Leak[] = []; const hits: P[] = [];
      let cur = entry, acc = 0;
      for (let i = 0; i <= k; i++) {
        const t = -2 * dot(add(cur, FC, -1), d);
        if (!(t > 1e-6)) break;
        cur = add(cur, d, t); acc += t; pts.push(cur);
        const nOut = scl(add(cur, FC, -1), 1 / FR);
        if (i < k) {
          hits.push(cur);
          const cosI = Math.abs(dot(d, nOut));
          const Fi = fresnel(nn, 1, Math.acos(Math.min(1, cosI)));
          const leakD = refractV(d, nOut, nn);
          if (leakD && !Fi.total) leaks.push({ p: cur, d: leakD, T: Fi.T, at: acc });
          d = reflect(d, nOut);
        } else {
          const out = refractV(d, nOut, nn);
          if (!out) break;
          d = out;
        }
      }
      const exitPt = pts[pts.length - 1];
      const exitDir = nrm(d);
      pts.push(add(exitPt, exitDir, 206));
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      rays.push({ nm: w, col: wavelengthCss(w, 1.35), pts, cum, total: cum[cum.length - 1], leaks, exitDir, exitPt, hits,
        angle: rainbowAngle(sb, nWater(w / 1000), k) ?? NaN });
    }
    return rays.length ? { entry, lAir: entry.x - FX0, rays } : null;
  }, [b, k, disp]);

  const mid = film ? Math.floor(film.rays.length / 2) : 0;
  const filmLen = film ? film.lAir + Math.max(...film.rays.map((r) => r.total)) : 1;
  const uRaf = ((tFilm / FILM_PERIOD) % 1);
  const u = (((uRaf + offset) % 1) + 1) % 1;                 // 0 → 1, pause finale comprise
  const sNow = Math.min(1, u / (1 - FILM_HOLD)) * filmLen;    // abscisse curviligne parcourue, en px
  const partial = (pts: P[], cum: number[], sv: number): P[] => {
    if (sv <= 0) return [pts[0]];
    const out: P[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      if (cum[i] <= sv) out.push(pts[i]);
      else { const f = (sv - cum[i - 1]) / (cum[i] - cum[i - 1]); out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f }); return out; }
    }
    return out;
  };
  const poly = (pts: P[]) => pts.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ");
  const sIn = sNow - (film ? film.lAir : 0);                  // abscisse depuis le point d'entrée
  const filmPhase = !film ? 0 : sNow < film.lAir ? 1 : sIn < film.rays[mid].cum[1] ? 2 : sIn < film.rays[mid].cum[k + 1] ? 3 : 4;
  const arcK = { violet: rainbowAngle(rainbowB(nWater(0.41), k), nWater(0.41), k) ?? NaN, rouge: rainbowAngle(rainbowB(nWater(0.68), k), nWater(0.68), k) ?? NaN };
  const leakT = film && film.rays[mid].leaks.length ? film.rays[mid].leaks[0].T : NaN;
  const d = trail ? trail.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ") : "";

  const { ref, p, bind } = useSvgPointer(300, 200);
  const xb = mk(0, 1, 44, 282);
  const yA = k === 1 ? mk(0, 44, 168, 26) : mk(44, 62, 168, 26);

  return (
    <VizFrame
      id="L28"
      title="L'arc-en-ciel"
      question={vue === "film"
        ? "Regardez un rayon blanc entrer dans la goutte : où le blanc se sépare-t-il, que devient chaque couleur sur la face interne, et à quel angle ressort-elle ?"
        : vue === "courbe"
        ? "La déviation passe par un extrémum. Pourquoi cela suffit-il à créer un arc brillant, plutôt qu'un fond uniforme ?"
        : vue === "ciel"
        ? "Pourquoi le ciel est-il plus sombre entre les deux arcs qu'en dessous du premier ?"
        : "Déplacez le point d'entrée du rayon sur la goutte : où ressort-il, et à quel angle ?"}
      reading={vue === "film"
        ? <>Le blanc entre d'un seul trait. Dès la première surface, l'eau lui impose <b>un indice par couleur</b> ({fmt(nWater(0.41), 4)} à 410 nm, {fmt(nWater(0.68), 4)} à 680 nm) : le rayon s'ouvre. Sur la face interne, chaque couleur se réfléchit — <b>partiellement</b> : {Number.isFinite(leakT) ? fmt(leakT * 100, 0) : "—"} % s'échappent par l'arrière, seuls {Number.isFinite(leakT) ? fmt((1 - leakT) * 100, 0) : "—"} % reviennent. Puis chacune ressort <b>à son propre angle</b> : au rayon de Descartes, le violet à <b>{fmt(arcK.violet, 1)}°</b>, le rouge à <b>{fmt(arcK.rouge, 1)}°</b>. Cet éventail de {fmt(Math.abs(arcK.rouge - arcK.violet), 1)}°, c'est l'arc-en-ciel — et de chaque goutte, votre œil ne reçoit qu'une seule de ces couleurs.</>
        : vue === "courbe"
        ? <>Parce que près du minimum, <b>la déviation ne dépend presque plus du point d'entrée</b> : une large tranche de la goutte renvoie la lumière dans la même direction. Les rayons s'y <em>entassent</em> — c'est une caustique. À {fmt(angleMin!, 2)}° pour {nm} nm, le ciel devient brillant ; ailleurs, la lumière s'étale et rien ne se voit.</>
        : vue === "ciel"
        ? <>Parce qu'aucune goutte ne renvoie de lumière entre <b>{fmt(p1.rouge, 1)}°</b> et <b>{fmt(p2.rouge, 1)}°</b> : c'est la <b>bande sombre d'Alexandre</b>, décrite dès 200 après J.-C. L'arc primaire (une réflexion interne) borne le domaine par le haut, le secondaire (deux réflexions) par le bas — et il a ses couleurs <em>inversées</em>, parce que la seconde réflexion retourne l'ordre.</>
        : blanc
        ? <>Chaque rayon blanc se sépare dès l'entrée : l'eau a un indice différent pour chaque couleur ({fmt(nWater(0.41), 4)} à 410 nm contre {fmt(nWater(0.68), 4)} à 680 nm), donc chacune ressort à son propre angle. Les rayons brillants — ceux qui s'entassent près de la déviation minimale — sortent entre <b>{fmt(p1.violet, 1)}°</b> et <b>{fmt(p1.rouge, 1)}°</b>. C'est <b>cet éventail-là, et rien d'autre, qui est l'arc-en-ciel</b> : une seule goutte les produit toutes, mais votre œil ne reçoit d'elle qu'une seule couleur, celle dont l'angle tombe juste sur vous.</>
        : <>Une réfraction en entrant, {k === 1 ? "une réflexion" : `${k} réflexions`} sur la face interne, une réfraction en sortant. À b = {fmt(b, 3)}, le rayon ressort à <b>{angle !== null ? fmt(angle, 2) : "—"}°</b> du point antisolaire. La réflexion interne est <b>partielle</b>, pas totale : il n'en revient que {fmt(throughput * 100, 2)} % — et c'est exactement pourquoi l'arc secondaire est plus pâle.</>}
      caveat={(vue === "film" && disp !== 1 ? `dans le film, la dispersion est amplifiée ×${disp} pour que l'éventail se voie — les angles écrits sont les vrais. Sinon : ` : "") + "optique géométrique dans une goutte parfaitement sphérique, un rayon à la fois : ni la taille des gouttes (qui produit les arcs surnuméraires par interférence), ni la polarisation, ni la diffusion multiple ne sont modélisées. Les intensités viennent des coefficients de Fresnel, sans absorption."}
      controls={<>
        <Choice label="Vue" value={vue} options={VUES} onChange={setVue} />
        <Range label="Point d'entrée b" value={b} min={0} max={0.999} step={0.001} onChange={setB} format={(v) => fmt(v, 3)} />
        <Choice label="Réflexions internes" value={String(k)} options={[{ value: "1", label: "1 · arc primaire" }, { value: "2", label: "2 · arc secondaire" }, { value: "3", label: "3 · tertiaire" }]} onChange={(v) => setK(Number(v))} />
        {vue === "film" ? (<>
          <Range label="Instant" value={u} min={0} max={0.999} step={0.001} onChange={(v) => { setOffset(v - uRaf); setPlaying(false); }} format={(v) => `${fmt(v * 100, 0)} %`} />
          <Action label={playing ? "❚❚ Pause" : "▶ Lecture"} onClick={() => setPlaying((p) => !p)} />
          <Choice label="Dispersion" value={String(disp)} options={[{ value: "1", label: "×1 · réelle" }, { value: "4", label: "×4 · lisible" }, { value: "8", label: "×8" }]} onChange={(v) => setDisp(Number(v))} />
          <Toggle label="Fuites par l'arrière" on={fuites} onChange={setFuites} />
        </>) : (<>
          <Range label="Longueur d'onde" value={nm} min={400} max={700} step={1} unit="nm" onChange={setNm} />
          <Toggle label={blanc ? "Lumière blanche" : "Une seule couleur"} on={blanc} onChange={setBlanc} />
          <Toggle label="Faisceau complet" on={rayons} onChange={setRayons} />
        </>)}
      </>}
      stats={<>
        <Metric label="n de l'eau" value={fmt(n, 4)} />
        <Metric label="Angle de sortie" value={angle !== null ? fmt(angle, 2) : "—"} unit={angle !== null ? "°" : ""} />
        <Metric label="Angle de l'arc" value={fmt(angleMin!, 2)} unit="°" />
        <Metric label="b optimal" value={fmt(bMin, 3)} />
        <Metric label="Intensité restituée" value={fmt(throughput * 100, 2)} unit="%" />
      </>}
    >
      {vue === "film" && film && (
        <svg viewBox="0 0 620 500" role="img" aria-label="Film : un rayon blanc entre dans une goutte d'eau, se sépare en couleurs à l'entrée, chaque couleur se réfléchit partiellement sur la face interne puis ressort à son propre angle.">
          <rect width="620" height="500" fill="#050811" />
          <defs>
            <radialGradient id="l28fdrop" cx=".36" cy=".30" r=".74">
              <stop offset="0" stopColor="rgba(127,211,255,.22)" /><stop offset=".72" stopColor="rgba(42,127,184,.10)" /><stop offset="1" stopColor="rgba(5,8,17,0)" />
            </radialGradient>
            <filter id="l28fglow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.6" /></filter>
            <filter id="l28fsoft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="1" /></filter>
            <clipPath id="l28fclip"><rect x="0" y="0" width="620" height="500" /></clipPath>
          </defs>

          {/* la goutte */}
          <circle cx={FC.x} cy={FC.y} r={FR} fill="url(#l28fdrop)" stroke="rgba(127,211,255,.62)" strokeWidth="1.5" />
          <circle cx={FC.x} cy={FC.y} r="2.4" fill="rgba(244,236,216,.35)" />
          <line x1={FC.x - FR - 8} y1={FC.y} x2={FC.x + FR + 8} y2={FC.y} stroke="rgba(244,236,216,.12)" strokeDasharray="4 4" />
          <text x={FC.x} y={FC.y + FR + 18} textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">GOUTTE D'EAU · n(λ)</text>

          <g clipPath="url(#l28fclip)">
            {/* fuites par l'arrière : à chaque réflexion interne, la plus grande part de la lumière s'échappe */}
            {fuites && film.rays.map((r) => r.leaks.map((lk, j) => {
              const grown = Math.max(0, Math.min(90, sIn - lk.at));
              if (grown <= 0) return null;
              const e = add(lk.p, lk.d, grown);
              return <line key={`lk${r.nm}-${j}`} x1={lk.p.x} y1={lk.p.y} x2={e.x} y2={e.y} stroke={r.col} strokeWidth="1.1" opacity={0.42 * lk.T} strokeLinecap="round" />;
            }))}

            {/* le rayon blanc, du Soleil jusqu'à la goutte */}
            {(() => {
              const w = partial([{ x: FX0, y: film.entry.y }, film.entry], [0, film.lAir], sNow);
              const head = w[w.length - 1];
              return (<>
                <path d={poly(w)} fill="none" stroke="#ffffff" strokeWidth="7" opacity=".16" filter="url(#l28fglow)" />
                <path d={poly(w)} fill="none" stroke="#f4ecd8" strokeWidth="2.6" strokeLinecap="round" />
                {sNow < film.lAir && <circle cx={head.x} cy={head.y} r="4.5" fill="#ffffff" filter="url(#l28fsoft)" />}
              </>);
            })()}

            {/* chaque couleur : son trajet parcouru jusqu'à l'instant, sa tête lumineuse */}
            {sIn > 0 && film.rays.map((r) => {
              const pts = partial(r.pts, r.cum, sIn);
              const head = pts[pts.length - 1];
              const done = sIn >= r.total;
              return (
                <g key={r.nm}>
                  <path d={poly(pts)} fill="none" stroke={r.col} strokeWidth="5.5" opacity=".22" filter="url(#l28fglow)" strokeLinejoin="round" />
                  <path d={poly(pts)} fill="none" stroke={r.col} strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" />
                  {!done && <circle cx={head.x} cy={head.y} r="3.6" fill={r.col} filter="url(#l28fsoft)" />}
                  {!done && <circle cx={head.x} cy={head.y} r="1.6" fill="#ffffff" />}
                </g>
              );
            })}

            {/* points de réflexion : allumés au passage */}
            {film.rays[mid].hits.map((h, i) => sIn >= film.rays[mid].cum[i + 1] ? (
              <g key={"h" + i}>
                <circle cx={h.x} cy={h.y} r="9" fill="none" stroke="rgba(243,217,138,.55)" strokeWidth="1" />
                <circle cx={h.x} cy={h.y} r="3.2" fill="#f3d98a" />
              </g>) : null)}
            {sIn >= 0 && (<>
              <circle cx={film.entry.x} cy={film.entry.y} r="9" fill="none" stroke="rgba(243,217,138,.55)" strokeWidth="1" />
              <circle cx={film.entry.x} cy={film.entry.y} r="3.2" fill="#f3d98a" />
            </>)}

            {/* l'œil, au bout du rayon médian ; les angles réels des deux extrêmes à côté */}
            {filmPhase === 4 && (() => {
              const m = film.rays[mid]; const e = add(m.exitPt, m.exitDir, 188);
              const ex = Math.max(30, Math.min(590, e.x)), ey = Math.max(e.x < 330 ? 86 : 30, Math.min(462, e.y));   // sous le bandeau de phase
              const left = ex < 310; const tx = left ? ex + 16 : ex - 16; const anchor = left ? "start" : "end";
              const v = film.rays[0], r = film.rays[film.rays.length - 1];
              return (<g>
                <circle cx={ex} cy={ey} r="8" fill="none" stroke="rgba(244,236,216,.7)" strokeWidth="1.3" />
                <circle cx={ex} cy={ey} r="2.6" fill="#f4ecd8" />
                <text x={tx} y={ey - 8} textAnchor={anchor} fill={v.col} fontSize="9">violet · {fmt(v.angle, 1)}°</text>
                <text x={tx} y={ey + 5} textAnchor={anchor} fill={r.col} fontSize="9">rouge · {fmt(r.angle, 1)}°</text>
                <text x={tx} y={ey + 19} textAnchor={anchor} fill="#8f8c78" fontSize="8">l'œil ne reçoit qu'une couleur par goutte</text>
              </g>);
            })()}
          </g>

          {/* bandeau de phase */}
          <rect x="10" y="12" width="298" height="52" rx="2" fill="rgba(13,26,44,.92)" stroke="rgba(214,172,85,.25)" />
          <text x="22" y="30" fill="#f3d98a" fontSize="8" letterSpacing="2">
            {filmPhase === 1 ? "1 · SOLEIL → GOUTTE" : filmPhase === 2 ? "2 · RÉFRACTION À L'ENTRÉE" : filmPhase === 3 ? `3 · RÉFLEXION INTERNE ${k > 1 ? "(" + k + " fois)" : ""}` : "4 · RÉFRACTION À LA SORTIE"}
          </text>
          <text x="22" y="48" fill="#e7dcc1" fontSize="9.5">
            {filmPhase === 1 ? "un rayon blanc, toutes les couleurs ensemble"
              : filmPhase === 2 ? "l'eau a un indice par couleur : le blanc s'ouvre"
              : filmPhase === 3 ? `partielle : ${Number.isFinite(leakT) ? fmt(leakT * 100, 0) : "—"} % s'échappent par l'arrière`
              : `chaque couleur ressort à son angle : ${fmt(arcK.violet, 1)}° → ${fmt(arcK.rouge, 1)}°`}
          </text>
          <text x="610" y="30" textAnchor="end" fill="#8f8c78" fontSize="8" letterSpacing="2">
            {k === 1 ? "ARC PRIMAIRE" : k === 2 ? "ARC SECONDAIRE" : "ARC TERTIAIRE"} · b = {fmt(b, 3)}
          </text>
          <text x="610" y="44" textAnchor="end" fill="#8f8c78" fontSize="8">
            {disp === 1 ? "dispersion réelle" : `dispersion ×${disp} pour la lisibilité · angles réels`}
          </text>
          {/* barre de temps */}
          <rect x="10" y="488" width="600" height="3" fill="rgba(244,236,216,.08)" />
          <rect x="10" y="488" width={600 * u} height="3" fill="#d6ac55" />
        </svg>
      )}

      {vue === "goutte" && (
        <svg viewBox="0 0 620 400" role="img" aria-label="Coupe d'une goutte d'eau sphérique : un rayon de soleil entre, se réfracte, se réfléchit sur la face interne et ressort dévié vers l'observateur.">
          <rect width="620" height="400" fill="#050811" />
          <defs>
            <radialGradient id="l28drop" cx=".36" cy=".30" r=".74">
              <stop offset="0" stopColor="rgba(127,211,255,.20)" /><stop offset=".72" stopColor="rgba(42,127,184,.09)" /><stop offset="1" stopColor="rgba(5,8,17,0)" />
            </radialGradient>
            <clipPath id="l28clip"><rect x="150" y="14" width="470" height="330" /></clipPath>
          </defs>

          {/* Le faisceau parallèle du Soleil. En lumière blanche, chaque rayon est
              tracé pour sept longueurs d'onde : c'est cette superposition, et le
              fait que chacune ait son propre angle d'arc, qui FAIT l'arc-en-ciel. */}
          <g clipPath="url(#l28clip)">
            {rayons && Array.from({ length: blanc ? 17 : 25 }, (_, i) => {
              const bb = (i + 0.5) / (blanc ? 17 : 25);
              const lams = blanc ? [410, 460, 490, 530, 570, 620, 680] : [nm];
              return lams.map((w) => {
                const nn = blanc ? nWater(w / 1000) : n;
                const tt = path(bb, nn, k);
                if (!tt) return null;
                const near = Math.abs(bb - rainbowB(nn, k)) < (blanc ? 0.06 : 0.05);
                return <path key={`${i}-${w}`} d={tt.map((q, j) => `${j ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ")}
                  fill="none" stroke={wavelengthCss(w, blanc ? 1.7 : 1.05)}
                  strokeWidth={near ? (blanc ? 1.3 : 1.4) : (blanc ? 0.8 : 0.62)}
                  opacity={near ? 0.92 : (blanc ? 0.3 : 0.18)} strokeLinejoin="round" />;
              });
            })}
          </g>

          <circle cx={C.x} cy={C.y} r={R} fill="url(#l28drop)" stroke="rgba(127,211,255,.6)" strokeWidth="1.5" />
          <circle cx={C.x} cy={C.y} r="2.5" fill="rgba(244,236,216,.35)" />
          <line x1={C.x - R - 6} y1={C.y} x2={C.x + R + 34} y2={C.y} stroke="rgba(244,236,216,.16)" strokeDasharray="4 4" />

          {/* le rayon suivi, par-dessus le faisceau */}
          <g clipPath="url(#l28clip)">
            {d && <path d={d} fill="none" stroke={wavelengthCss(nm, 1.35)} strokeWidth="2.8" strokeLinejoin="round" />}
          </g>
          {trail && trail.slice(1, -1).map((q, i) => <circle key={i} cx={q.x} cy={q.y} r="3.4" fill="#f3d98a" />)}
          {trail && (() => { const e = trail[trail.length - 1], a = trail[trail.length - 2];
            const u = nrm({ x: e.x - a.x, y: e.y - a.y });
            const q = add(a, u, 132);
            return (q.x > 150 && q.x < 606 && q.y > 20 && q.y < 336) ? (
              <g>
                <circle cx={q.x} cy={q.y} r="7" fill="none" stroke={wavelengthCss(nm, 1.2)} strokeWidth="1.4" />
                <text x={q.x} y={q.y + 20} textAnchor="middle" fill="#8f8c78" fontSize="8">vers l'œil</text>
              </g>) : null; })()}

          {/* poignée du paramètre d'impact, à gauche du faisceau */}
          <line x1="164" y1={C.y} x2="164" y2={C.y - R} stroke="rgba(214,172,85,.45)" />
          <line x1="164" y1={C.y - bMin * R} x2="182" y2={C.y - bMin * R} stroke="#5fe3ac" strokeWidth="1.8" />
          <circle cx="164" cy={C.y - b * R} r="5.5" fill="#f3d98a" stroke="#050811" strokeWidth="1.5" />
          {Math.abs(b - bMin) < 0.035 ? (<>
            <rect x="184" y={C.y - bMin * R - 8} width="126" height="14" rx="2" fill="rgba(5,8,17,.86)" />
            <text x="190" y={C.y - bMin * R + 3} fill="#5fe3ac" fontSize="9">b = {fmt(b, 3)} · vous y êtes</text>
          </>) : (<>
            <rect x="184" y={C.y - bMin * R - 8} width="94" height="14" rx="2" fill="rgba(5,8,17,.86)" />
            <text x="190" y={C.y - bMin * R + 3} fill="#5fe3ac" fontSize="8">b de l'arc {fmt(bMin, 3)}</text>
            <rect x="90" y={C.y - b * R - 8} width="62" height="14" rx="2" fill="rgba(5,8,17,.86)" />
            <text x="148" y={C.y - b * R + 3} textAnchor="end" fill="#f3d98a" fontSize="9">b = {fmt(b, 3)}</text>
          </>)}

          {/* bandeau de lecture, hors du faisceau */}
          <rect x="10" y="16" width="132" height="108" rx="2" fill="rgba(13,26,44,.92)" stroke="rgba(214,172,85,.25)" />
          <text x="22" y="34" fill="#8f8c78" fontSize="8" letterSpacing="2">SOLEIL →</text>
          <text x="22" y="52" fill="#b9b0a0" fontSize="9">θᵢ = {fmt(ti, 1)}°</text>
          <text x="22" y="68" fill="#b9b0a0" fontSize="9">θᵣ = {fmt(tr, 1)}°</text>
          <text x="22" y="84" fill="#b9b0a0" fontSize="9">n = {fmt(n, 4)}</text>
          <text x="22" y="100" fill="#b9b0a0" fontSize="9">{k} réflexion{k > 1 ? "s" : ""}</text>
          <text x="22" y="116" fill={blanc ? "#f4ecd8" : wavelengthCss(nm, 1.3)} fontSize="9">
            {blanc ? "lumière blanche" : `${nm} nm`}
          </text>

          <rect x="10" y="342" width="286" height="46" rx="2" fill="rgba(13,26,44,.92)" stroke="rgba(214,172,85,.25)" />
          <text x="22" y="362" fill={wavelengthCss(nm, 1.25)} fontSize="11">
            sortie à {angle !== null ? fmt(angle, 2) : "—"}° du point antisolaire
          </text>
          <text x="22" y="379" fill="#8f8c78" fontSize="9">
            {Math.abs(b - bMin) < 0.015
              ? "rayon de Descartes : c'est celui qui fait l'arc"
              : `l'arc se forme à ${fmt(angleMin!, 2)}° — déplacez b vers ${b < bMin ? "le haut" : "le bas"}`}
          </text>

          <text x="610" y="30" textAnchor="end" fill="#8f8c78" fontSize="8" letterSpacing="2">
            {k === 1 ? "ARC PRIMAIRE" : k === 2 ? "ARC SECONDAIRE" : "ARC TERTIAIRE"}
          </text>
          <text x="610" y="46" textAnchor="end" fill="#8f8c78" fontSize="8">
            intensité restituée {fmt(throughput * 100, 2)} %
          </text>
        </svg>
      )}

      {vue === "courbe" && (
        <div className="lv__grid two">
          <div>
            <svg viewBox="0 0 300 200" ref={ref} {...bind} role="img" aria-label="Angle de sortie en fonction du point d'entrée sur la goutte, pour trois couleurs, avec l'extrémum qui fait l'arc.">
              <rect width="300" height="200" fill="#050811" />
              <Axes x={xb} y={yA} xLabel="POINT D'ENTRÉE b (rayons)" yLabel="ANGLE DE SORTIE (°)"
                fmtX={(v) => v.toFixed(1)} fmtY={(v) => v.toFixed(0)} />
              {[400, 550, 700].map((w) => {
                const nn = nWater(w / 1000);
                return <Curve key={w} x={xb} y={yA} stroke={wavelengthCss(w, 1.15)} width={w === 550 ? 2.2 : 1.5}
                  f={(bb) => { const a = rainbowAngle(bb, nn, k); return a === null ? NaN : a; }} />;
              })}
              <line x1={px(xb, bMin)} x2={px(xb, bMin)} y1={26} y2={168} stroke="#5fe3ac" strokeDasharray="3 3" opacity=".8" />
              {angle !== null && <Marker x={xb} y={yA} vx={b} vy={angle} label={`${fmt(angle, 1)}°`} />}
              <text x={px(xb, bMin)} y="20" textAnchor="middle" fill="#5fe3ac" fontSize="8">extrémum</text>
            </svg>
            <p className="lv-note">La courbe est <b>plate</b> près de son extrémum : entre b = {fmt(Math.max(0, bMin - 0.06), 2)} et {fmt(Math.min(1, bMin + 0.06), 2)}, l'angle ne varie que de quelques centièmes de degré. Toute cette tranche de goutte renvoie donc au même endroit.</p>
          </div>
          <div>
            <svg viewBox="0 0 300 200" role="img" aria-label="Densité de lumière renvoyée en fonction de l'angle : un pic étroit à l'angle de l'arc.">
              <rect width="300" height="200" fill="#050811" />
              {(() => {
                const xs = mk(k === 1 ? 34 : 44, k === 1 ? 46 : 62, 44, 282);
                const ys = mk(0, 1, 168, 26);
                // densité : histogramme des angles de sortie pour un faisceau uniforme
                const bins = new Array(120).fill(0);
                for (let i = 0; i < 4000; i++) {
                  const bb = (i + 0.5) / 4000;
                  const a = rainbowAngle(bb, n, k);
                  if (a === null) continue;
                  const u = (a - xs.d0) / (xs.d1 - xs.d0);
                  if (u < 0 || u >= 1) continue;
                  bins[Math.floor(u * 120)] += 1;
                }
                const mx = Math.max(...bins, 1);
                return (<>
                  <Axes x={xs} y={ys} xLabel="ANGLE DEPUIS L'ANTISOLAIRE (°)" yLabel="LUMIÈRE RENVOYÉE"
                    fmtX={(v) => v.toFixed(0)} fmtY={() => ""} />
                  {bins.map((v, i) => {
                    const a = xs.d0 + ((i + 0.5) / 120) * (xs.d1 - xs.d0);
                    return v > 0 ? <rect key={i} x={44 + (i / 120) * 238} y={px(ys, v / mx)}
                      width={238 / 120 + 0.6} height={168 - px(ys, v / mx)} fill={wavelengthCss(nm, 1)} opacity=".85" /> : null;
                  })}
                  <line x1={px(xs, angleMin!)} x2={px(xs, angleMin!)} y1={26} y2={168} stroke="#5fe3ac" strokeDasharray="3 3" />
                  <text x={px(xs, angleMin!)} y="20" textAnchor="middle" fill="#5fe3ac" fontSize="8">{fmt(angleMin!, 1)}°</text>
                </>);
              })()}
            </svg>
            <p className="lv-note">Voilà l'arc-en-ciel : un <b>pic de densité</b>. Ce n'est pas que la goutte renvoie <em>plus</em> de lumière à cet angle — c'est qu'elle y renvoie la lumière de <em>beaucoup</em> de points d'entrée à la fois. Descartes a calculé cet angle en 1637 ; Thierry de Freiberg avait vu le trajet dans une sphère d'eau vers 1304.</p>
          </div>
        </div>
      )}

      {vue === "ciel" && (
        <div>
          <svg viewBox="0 0 620 320" role="img" aria-label="Le ciel vu depuis le sol : l'arc primaire à 42 degrés, la bande sombre d'Alexandre, et l'arc secondaire à 51 degrés aux couleurs inversées.">
            <rect width="620" height="320" fill="#050811" />
            <defs>
              <radialGradient id="l28sky" cx="50%" cy="100%" r="90%">
                <stop offset="0" stopColor="#0e1a2e" /><stop offset="1" stopColor="#050811" />
              </radialGradient>
            </defs>
            <rect width="620" height="320" fill="url(#l28sky)" />
            {(() => {
              const O = { x: 310, y: 306 }, S = 4.7;  // px par degré
              return (<>
                {/* bande d'Alexandre : entre l'arc primaire et le secondaire */}
                <path d={`M ${O.x - p2.rouge * S} ${O.y} A ${p2.rouge * S} ${p2.rouge * S} 0 0 1 ${O.x + p2.rouge * S} ${O.y}
                          L ${O.x + p1.rouge * S} ${O.y} A ${p1.rouge * S} ${p1.rouge * S} 0 0 0 ${O.x - p1.rouge * S} ${O.y} Z`}
                  fill="#050811" opacity=".55" />
                {/* arc primaire : rouge à l'extérieur */}
                {arcs.map((a) => (
                  <path key={"p" + a.nm} d={`M ${O.x - a.a1 * S} ${O.y} A ${a.a1 * S} ${a.a1 * S} 0 0 1 ${O.x + a.a1 * S} ${O.y}`}
                    fill="none" stroke={a.col} strokeWidth="5.5" opacity=".8" />
                ))}
                {/* arc secondaire : plus pâle, couleurs inversées */}
                {arcs.map((a) => (
                  <path key={"s" + a.nm} d={`M ${O.x - a.a2 * S} ${O.y} A ${a.a2 * S} ${a.a2 * S} 0 0 1 ${O.x + a.a2 * S} ${O.y}`}
                    fill="none" stroke={a.col} strokeWidth="5" opacity=".28" />
                ))}
                {/* repères angulaires */}
                {[p1.violet, p1.rouge, p2.rouge, p2.violet].map((a, i) => (
                  <g key={i}>
                    <line x1={O.x} y1={O.y} x2={O.x + Math.cos(toRad(180 - 34 - i * 6)) * a * S} y2={O.y + Math.sin(toRad(180 - 34 - i * 6)) * a * S}
                      stroke="rgba(244,236,216,.14)" />
                    <text x={O.x + Math.cos(toRad(180 - 34 - i * 6)) * (a * S + 16)} y={O.y + Math.sin(toRad(180 - 34 - i * 6)) * (a * S + 16)}
                      textAnchor="middle" fill="#8f8c78" fontSize="8">{fmt(a, 1)}°</text>
                  </g>
                ))}
                <circle cx={O.x} cy={O.y} r="4" fill="#8f8c78" />
                <text x={O.x} y={O.y - 10} textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="1">POINT ANTISOLAIRE</text>
                <text x="18" y="26" fill="#b9b0a0" fontSize="10">Arc primaire {fmt(p1.violet, 1)}° → {fmt(p1.rouge, 1)}° · rouge à l'extérieur</text>
                <text x="18" y="42" fill="#8f8c78" fontSize="10">Bande d'Alexandre {fmt(p1.rouge, 1)}° → {fmt(p2.rouge, 1)}° · aucune goutte n'y renvoie rien</text>
                <text x="18" y="58" fill="#8f8c78" fontSize="10">Arc secondaire {fmt(p2.rouge, 1)}° → {fmt(p2.violet, 1)}° · couleurs inversées, ~10× plus pâle</text>
              </>);
            })()}
          </svg>
          <Legend items={[{ c: "#ff6e6e", l: "rouge · n le plus faible, le plus dévié vers l'extérieur" }, { c: "#7a4fd6", l: "violet · n le plus fort" }, { c: "#8f8c78", l: "bande d'Alexandre" }]} />
          <p className="lv-note">
            L'arc est <b>un cercle</b>, pas une courbe posée sur le paysage : son centre est le point antisolaire, exactement à l'opposé du Soleil, sous l'horizon quand le Soleil est levé. Depuis un avion, on en voit le cercle entier. Et il n'y a <b>pas deux personnes qui voient le même arc-en-ciel</b> : chacun voit celui que forment les gouttes situées sur son propre cône à {fmt(p1.rouge, 0)}°.
          </p>
        </div>
      )}
    </VizFrame>
  );
}
