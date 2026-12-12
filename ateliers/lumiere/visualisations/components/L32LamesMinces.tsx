import { useMemo, useState } from "react";
import { VizFrame, Range, Choice, Metric } from "../shared/VizFrame";
import { Axes, Curve, mk, px, Legend } from "../shared/plots";
import { fmt, toRad, spectrumCss, wavelengthCss, fresnel } from "../shared/math";
import { useSvgPointer } from "../shared/hooks";

const CAS = [
  { value: "savon", label: "Bulle de savon", n: 1.33, nSub: 1.0, tMax: 900 },
  { value: "huile", label: "Huile sur l'eau", n: 1.47, nSub: 1.33, tMax: 900 },
  { value: "anti", label: "Traitement antireflet", n: 1.38, nSub: 1.52, tMax: 400 },
  { value: "newton", label: "Anneaux de Newton", n: 1.0, nSub: 1.52, tMax: 2400 },
] as const;
type Cas = (typeof CAS)[number]["value"];

/** L32 — Lames minces : d'où viennent les couleurs d'une bulle de savon, et
 *  pourquoi un traitement antireflet est violet. */
export function L32LamesMinces() {
  const [cas, setCas] = useState<Cas>("savon");
  const [t, setT] = useState(420);      // épaisseur, nm
  const [inc, setInc] = useState(0);    // incidence, °
  const C = CAS.find((c) => c.value === cas)!;

  /* Réflectance d'une lame d'indice n sur un substrat nSub, dans l'air.
     Déphasage : π à chaque réflexion sur un milieu plus réfringent. */
  const r01 = (1 - C.n) / (1 + C.n);
  const r12 = (C.n - C.nSub) / (C.n + C.nSub);
  const R = (nm: number, thetaDeg = inc) => {
    const s = Math.sin(toRad(thetaDeg)) / C.n;
    const ct = Math.sqrt(Math.max(0, 1 - s * s));
    const delta = (4 * Math.PI * C.n * t * ct) / nm;
    const num = r01 * r01 + r12 * r12 + 2 * r01 * r12 * Math.cos(delta);
    const den = 1 + r01 * r01 * r12 * r12 + 2 * r01 * r12 * Math.cos(delta);
    return num / den;
  };
  /* La couleur perçue est l'intégrale du spectre réfléchi contre les fonctions
     colorimétriques CIE — elle est CALCULÉE, jamais choisie. */
  const couleur = useMemo(() => spectrumCss((nm) => R(nm), 5.2), [t, cas, inc]);
  const bande = useMemo(() => Array.from({ length: 90 }, (_, i) => {
    const tt = (i + 0.5) * (C.tMax / 90);
    const old = t;
    const f = (nm: number) => {
      const s = Math.sin(toRad(inc)) / C.n, ct = Math.sqrt(Math.max(0, 1 - s * s));
      const delta = (4 * Math.PI * C.n * tt * ct) / nm;
      const num = r01 * r01 + r12 * r12 + 2 * r01 * r12 * Math.cos(delta);
      const den = 1 + r01 * r01 * r12 * r12 + 2 * r01 * r12 * Math.cos(delta);
      return num / den;
    };
    return { t: tt, c: spectrumCss(f, 5.2) };
  }), [cas, inc]);

  /* Longueurs d'onde éteintes / renforcées à l'épaisseur courante */
  const extremes = useMemo(() => {
    const out: { nm: number; kind: "max" | "min" }[] = [];
    for (let nm = 390; nm <= 720; nm += 1) {
      const a = R(nm - 1), b = R(nm), c = R(nm + 1);
      if (b > a && b > c) out.push({ nm, kind: "max" });
      if (b < a && b < c) out.push({ nm, kind: "min" });
    }
    return out;
  }, [t, cas, inc]);
  const Rmoy = useMemo(() => { let s = 0, k = 0; for (let nm = 400; nm <= 700; nm += 5) { s += R(nm); k++; } return s / k; }, [t, cas, inc]);
  const antiOpt = (550 / (4 * C.n)); // épaisseur quart d'onde à 550 nm

  const { ref, p, bind } = useSvgPointer(300, 200);
  const xs = mk(390, 720, 44, 282), ys = mk(0, Math.max(0.06, Math.max(...[400, 500, 600, 700].map(R)) * 1.35), 168, 26);

  return (
    <VizFrame
      id="L32"
      title="Les lames minces"
      question={cas === "anti"
        ? "Quelle épaisseur faut-il déposer pour qu'un verre cesse de refléter ?"
        : cas === "newton"
        ? "Une lentille posée sur une lame de verre : d'où viennent les anneaux que Newton a décrits ?"
        : "Une bulle de savon n'a aucun pigment. D'où lui vient sa couleur ?"}
      reading={cas === "anti"
        ? <>D'un <b>quart de longueur d'onde</b> dans le matériau : {fmt(antiOpt, 0)} nm pour annuler le vert à 550 nm. Les deux réflexions reviennent alors en opposition de phase et s'effacent — la réflexion moyenne tombe à <b>{fmt(Rmoy * 100, 2)} %</b> contre 4 % pour du verre nu. Comme l'accord n'est parfait qu'à une seule longueur d'onde, il reste le bleu et le rouge : c'est pour cela qu'un objectif traité a des reflets <b>violacés</b>.</>
        : <>De l'<b>interférence entre deux réflexions</b> : celle de la face avant et celle de la face arrière, séparées d'un aller-retour de {fmt(2 * C.n * t, 0)} nm de chemin optique. Les longueurs d'onde pour lesquelles ce retard vaut un nombre entier de périodes s'annulent, les autres se renforcent. Ce qui reste — <span style={{ color: couleur }}>■</span> — n'est pas une couleur du spectre : c'est un <b>spectre à trous</b>, et la teinte affichée ici est calculée par les fonctions colorimétriques CIE à partir de ce spectre.</>}
      caveat="deux interfaces seulement, ondes planes, lame d'épaisseur uniforme et sans absorption ; les réflexions multiples sont sommées mais la cohérence partielle de la lumière du jour et la polarisation ne sont pas modélisées."
      controls={<>
        <Choice label="Cas" value={cas} options={CAS} onChange={(v) => { setCas(v); setT(Math.min(t, CAS.find((c) => c.value === v)!.tMax * 0.5)); }} />
        <Range label="Épaisseur" value={t} min={0} max={C.tMax} step={1} unit="nm" onChange={setT} />
        <Range label="Incidence" value={inc} min={0} max={80} step={1} unit="°" onChange={setInc} />
      </>}
      stats={<>
        <Metric label="Chemin optique 2nt" value={fmt(2 * C.n * t, 0)} unit="nm" />
        <Metric label="Réflexion moyenne" value={fmt(Rmoy * 100, 2)} unit="%" />
        <Metric label="Renforcé à" value={extremes.filter((e) => e.kind === "max").map((e) => e.nm).slice(0, 2).join(", ") || "—"} unit="nm" />
        <Metric label="Éteint à" value={extremes.filter((e) => e.kind === "min").map((e) => e.nm).slice(0, 2).join(", ") || "—"} unit="nm" />
      </>}
    >
      <div className="lv__grid two">
        <div>
          <svg viewBox="0 0 300 210" role="img" aria-label="Coupe d'une lame mince : deux réflexions interfèrent.">
            <rect width="300" height="210" fill="#050811" />
            <rect x="0" y="86" width="300" height="46" fill="rgba(127,211,255,.10)" stroke="rgba(127,211,255,.5)" />
            <rect x="0" y="132" width="300" height="52" fill="rgba(214,172,85,.07)" />
            <text x="8" y="80" fill="#8f8c78" fontSize="8">air · n = 1</text>
            <text x="8" y="112" fill="#7fd3ff" fontSize="9">lame · n = {C.n}   épaisseur {t} nm</text>
            <text x="8" y="152" fill="#8f8c78" fontSize="8">substrat · n = {C.nSub}</text>
            {/* rayon incident et les deux réflexions */}
            {(() => {
              const a = toRad(inc), dx = Math.tan(a);
              const P0 = { x: 118, y: 86 };
              const inside = { x: P0.x + dx * 46 * (1 / C.n) * 1.6, y: 132 };
              const P1 = { x: inside.x + (inside.x - P0.x), y: 86 };
              return (<>
                <line x1={P0.x - dx * 76 - 0} y1="10" x2={P0.x} y2="86" stroke="#f4ecd8" strokeWidth="2.2" />
                <line x1={P0.x} y1="86" x2={P0.x + dx * 76 + 40} y2="10" stroke={couleur} strokeWidth="2.6" />
                <text x={P0.x + dx * 76 + 48} y="16" fill="#b9b0a0" fontSize="9">réflexion 1</text>
                <line x1={P0.x} y1="86" x2={inside.x} y2="132" stroke="#7fd3ff" strokeWidth="1.4" opacity=".75" />
                <line x1={inside.x} y1="132" x2={P1.x} y2="86" stroke="#7fd3ff" strokeWidth="1.4" opacity=".75" />
                <line x1={P1.x} y1="86" x2={P1.x + dx * 76 + 40} y2="10" stroke={couleur} strokeWidth="2.2" opacity=".8" />
                <text x={P1.x + dx * 76 + 48} y="30" fill="#8f8c78" fontSize="9">réflexion 2</text>
                <circle cx={P0.x} cy="86" r="3" fill="#f3d98a" />
                <circle cx={inside.x} cy="132" r="3" fill="#f3d98a" />
              </>);
            })()}
            <rect x="0" y="184" width="300" height="26" fill={couleur} />
            <text x="150" y="201" textAnchor="middle" fill="#050811" fontSize="9" letterSpacing="2">COULEUR CALCULÉE</text>
          </svg>
          {/* échelle des couleurs en fonction de l'épaisseur */}
          <svg viewBox="0 0 300 62" role="img" aria-label="Teinte de la lame en fonction de son épaisseur.">
            <rect width="300" height="62" fill="#050811" />
            {bande.map((b, i) => (
              <rect key={i} x={14 + (i / 90) * 272} y="10" width={272 / 90 + 0.6} height="30" fill={b.c} />
            ))}
            <line x1={14 + (t / C.tMax) * 272} y1="6" x2={14 + (t / C.tMax) * 272} y2="44" stroke="#f4ecd8" strokeWidth="2" />
            <text x="14" y="54" fill="#8f8c78" fontSize="8">0</text>
            <text x="286" y="54" textAnchor="end" fill="#8f8c78" fontSize="8">{C.tMax} nm</text>
            <text x="150" y="54" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">ÉPAISSEUR</text>
          </svg>
        </div>
        <div>
          <svg viewBox="0 0 300 200" ref={ref} {...bind} role="img" aria-label="Spectre réfléchi par la lame : des maxima et des minima régulièrement espacés.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="LONGUEUR D'ONDE (nm)" yLabel="RÉFLEXION"
              fmtX={(v) => String(Math.round(v))} fmtY={(v) => (v * 100).toFixed(0) + "%"} />
            {Array.from({ length: 66 }, (_, i) => 390 + i * 5).map((nm) => (
              <rect key={nm} x={px(xs, nm) - 1.9} y={26} width="3.8" height={142} fill={wavelengthCss(nm, 1)} opacity=".13" />
            ))}
            <Curve x={xs} y={ys} f={(nm) => R(nm)} stroke="#f3d98a" width={2.2} fill="#f3d98a" />
            {extremes.map((e, i) => (
              <circle key={i} cx={px(xs, e.nm)} cy={px(ys, R(e.nm))} r="3"
                fill={e.kind === "max" ? "#5fe3ac" : "#ff9a6e"} />
            ))}
            {p && p.x > 44 && p.x < 282 && (() => {
              const nm = Math.round(390 + ((p.x - 44) / 238) * 330);
              return (<>
                <line x1={px(xs, nm)} x2={px(xs, nm)} y1={26} y2={168} stroke={wavelengthCss(nm, 1)} strokeWidth="1.2" />
                <text x={px(xs, nm) < 160 ? px(xs, nm) + 8 : px(xs, nm) - 8} y="40"
                  textAnchor={px(xs, nm) < 160 ? "start" : "end"} fill="#7fd3ff" fontSize="9">{nm} nm · {fmt(R(nm) * 100, 1)} %</text>
              </>);
            })()}
          </svg>
          <Legend items={[{ c: "#5fe3ac", l: "renforcé" }, { c: "#ff9a6e", l: "éteint" }, { c: "#f3d98a", l: "spectre réfléchi" }]} />
          <p className="lv-note">
            {cas === "savon"
              ? <>Inclinez le regard : la couleur change, parce que le chemin optique dépend de l'angle. C'est pourquoi une bulle est irisée <b>en bandes</b> — chaque zone a son épaisseur et son angle. Juste avant d'éclater, la pellicule descend sous 30 nm : toutes les longueurs d'onde s'annulent ensemble, et elle devient <b>noire</b>.</>
              : cas === "newton"
              ? <>Newton a décrit ces anneaux en 1704 sans admettre qu'ils venaient d'ondes — c'était incompatible avec ses corpuscules. Il a pourtant mesuré leurs diamètres avec une précision remarquable ; il aura fallu Young, un siècle plus tard, pour dire ce qu'ils signifiaient.</>
              : cas === "anti"
              ? <>Un quart d'onde, et un indice intermédiaire entre l'air et le verre : n ≈ √1,52 = 1,23 serait idéal. Le fluorure de magnésium (1,38) est le meilleur compromis pratique — d'où les 0,5 % de reflet résiduel plutôt que zéro.</>
              : <>Une flaque d'essence : l'huile flotte sur l'eau en couche d'épaisseur variable, et chaque épaisseur donne sa teinte. Le motif suit l'épaisseur, pas la composition chimique.</>}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
