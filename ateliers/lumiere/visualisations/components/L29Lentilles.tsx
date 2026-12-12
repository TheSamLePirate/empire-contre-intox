import { useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { fmt } from "../shared/math";

const TYPES = [
  { value: "conv", label: "Convergente (f > 0)" },
  { value: "div", label: "Divergente (f < 0)" },
] as const;
type T = (typeof TYPES)[number]["value"];

/** L29 — Lentilles minces : 1/f = 1/d₀ + 1/dᵢ. Les trois rayons de construction
 *  sont tracés pour ce qu'ils sont — des rayons réels, prolongés en pointillés
 *  seulement là où l'image est virtuelle. */
export function L29Lentilles() {
  const [type, setType] = useState<T>("conv");
  const [f0, setF0] = useState(60);
  const [d0, setD0] = useState(150);
  const [h0, setH0] = useState(34);
  const [aides, setAides] = useState(true);
  const f = type === "conv" ? f0 : -f0;

  const di = Math.abs(d0 - f) < 1e-6 ? Infinity : (f * d0) / (d0 - f);
  const m = isFinite(di) ? -di / d0 : Infinity;
  const hi = isFinite(m) ? m * h0 : Infinity;
  const reelle = isFinite(di) && di > 0;
  const droite = isFinite(m) && m > 0;

  /* La lentille est décalée à droite pour la divergente : toute la construction
     (objet, F′, image virtuelle) se tient du côté gauche, et l'image y est
     toujours petite — il lui faut donc de la place. */
  const W = 620, H = 300, AX = 158, O = type === "div" ? 408 : 306, S = type === "div" ? 1.02 : 0.86;
  const X = (mm: number) => O + mm * S;
  const Y = (mm: number) => AX - mm * S;

  const P0 = { x: X(-d0), y: Y(h0) };              // sommet de l'objet
  const Fp = { x: X(f), y: AX };                    // foyer image F′
  const Fo = { x: X(-f), y: AX };                   // foyer objet F
  const IMG = isFinite(di) ? { x: X(di), y: Y(hi) } : null;

  /* Prolongement d'une demi-droite jusqu'au bord du cadre. */
  const toEdge = (p: { x: number; y: number }, d: { x: number; y: number }) => {
    const k = d.x > 0 ? (W - 6 - p.x) / d.x : d.x < 0 ? (6 - p.x) / d.x : 1e9;
    return { x: p.x + d.x * k, y: p.y + d.y * k };
  };

  /* Prolongement arrière d'un rayon, poussé un peu au-delà de l'image virtuelle :
     sans ce dépassement, les trois pointillés s'arrêtent pile au croisement et on
     ne voit plus qu'ils s'y croisent. */
  const beyond = (L: { x: number; y: number }, I: { x: number; y: number }) =>
    ({ x: I.x + (I.x - L.x) * 0.42, y: I.y + (I.y - L.y) * 0.42 });

  /* Rayon 1 — parallèle à l'axe, puis par le foyer image. */
  const L1 = { x: O, y: P0.y };
  const d1raw = { x: Fp.x - L1.x, y: Fp.y - L1.y };
  const d1 = f > 0 ? d1raw : { x: -d1raw.x, y: -d1raw.y };   // divergente : le rayon FUIT F′
  const E1 = toEdge(L1, d1);

  /* Rayon 2 — par le centre optique, non dévié. */
  const d2 = { x: O - P0.x, y: AX - P0.y };
  const E2 = toEdge({ x: O, y: AX }, d2);

  /* Rayon 3 — dirigé vers le foyer objet, ressort parallèle à l'axe. */
  const t3 = Math.abs(Fo.x - P0.x) < 1e-6 ? null : (O - P0.x) / (Fo.x - P0.x);
  const L3 = t3 === null ? null : { x: O, y: P0.y + t3 * (Fo.y - P0.y) };
  const E3 = L3 ? { x: W - 6, y: L3.y } : null;

  return (
    <VizFrame
      id="L29"
      title="Lentilles minces"
      question={type === "div"
        ? "Une lentille divergente : où l'image se forme-t-elle, et pourquoi aucun écran ne peut la recueillir ?"
        : "Rapprochez l'objet du foyer, puis passez-le en deçà : à quel moment l'image cesse-t-elle d'exister sur un écran ?"}
      reading={!isFinite(di)
        ? <>L'objet est <b>exactement au foyer</b> : les rayons ressortent parallèles et ne se croisent nulle part. Il n'y a pas d'image — c'est ainsi qu'on fabrique un faisceau collimaté, et c'est ce que fait un phare.</>
        : type === "div"
        ? <>Toujours <b>virtuelle, droite et plus petite</b>, quelle que soit la position de l'objet — et toujours entre la lentille et son foyer image, qui se trouve <em>du côté de l'objet</em>. Regardez les rayons : ils <b>divergent réellement</b> après la lentille ; ce sont leurs prolongements en arrière qui se croisent, à {fmt(Math.abs(di), 0)} mm. Aucun écran n'y recueille rien, mais votre œil, lui, sait les prolonger.</>
        : reelle
        ? <>Image <b>réelle</b> à {fmt(di, 0)} mm derrière la lentille, <b>renversée</b>, de grandissement {fmt(m, 2)}. Réelle veut dire qu'elle se forme <em>dans l'espace</em> : mettez-y un écran, elle s'y peint. C'est ce que fait un objectif sur un capteur, et la cornée sur votre rétine.</>
        : <>Image <b>virtuelle</b> à {fmt(Math.abs(di), 0)} mm du même côté que l'objet, droite, grandie {fmt(Math.abs(m), 2)} fois. Les rayons divergent après la lentille : c'est une loupe, et c'est votre œil qui les prolonge en arrière.</>}
      caveat="approximation des lentilles minces et des petits angles : ni l'épaisseur du verre, ni l'aberration sphérique, ni l'aberration chromatique (l'atelier L5 montre que n dépend de λ) ne sont prises en compte."
      controls={<>
        <Choice label="Type de lentille" value={type} options={TYPES} onChange={setType} />
        <Range label="Distance focale |f|" value={f0} min={25} max={140} step={1} unit="mm" onChange={setF0} />
        <Range label="Distance de l'objet" value={d0} min={20} max={300} step={1} unit="mm" onChange={setD0} />
        <Range label="Hauteur de l'objet" value={h0} min={10} max={60} step={1} unit="mm" onChange={setH0} />
        <Toggle label="Rayons de construction" on={aides} onChange={setAides} />
      </>}
      stats={<>
        <Metric label="Position image" value={isFinite(di) ? fmt(di, 0) : "∞"} unit={isFinite(di) ? "mm" : ""} />
        <Metric label="Grandissement" value={isFinite(m) ? fmt(m, 2) : "∞"} unit="×" />
        <Metric label="Nature" value={!isFinite(di) ? "aucune" : reelle ? "réelle" : "virtuelle"} />
        <Metric label="Sens" value={!isFinite(m) ? "—" : droite ? "droite" : "renversée"} />
        <Metric label="Vergence" value={fmt(1000 / f, 1)} unit="δ" />
      </>}
    >
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Une lentille mince et la construction de l'image d'un objet par trois rayons particuliers.">
        <rect width={W} height={H} fill="#050811" />
        <line x1="0" y1={AX} x2={W} y2={AX} stroke="rgba(244,236,216,.25)" />
        <text x="8" y={AX - 8} fill="#8f8c78" fontSize="8" letterSpacing="1">AXE OPTIQUE</text>

        {type === "conv" ? (
          <path d={`M ${O} ${AX - 94} Q ${O + 21} ${AX} ${O} ${AX + 94} Q ${O - 21} ${AX} ${O} ${AX - 94} Z`}
            fill="rgba(127,211,255,.13)" stroke="rgba(127,211,255,.7)" strokeWidth="1.5" />
        ) : (
          <path d={`M ${O - 14} ${AX - 94} Q ${O} ${AX} ${O - 14} ${AX + 94} L ${O + 14} ${AX + 94} Q ${O} ${AX} ${O + 14} ${AX - 94} Z`}
            fill="rgba(127,211,255,.13)" stroke="rgba(127,211,255,.7)" strokeWidth="1.5" />
        )}

        {/* foyers : F′ est du côté de l'objet pour une divergente */}
        {[["F", Fo], ["F′", Fp]].map(([lbl, P]) => (
          <g key={lbl as string}>
            <circle cx={(P as { x: number }).x} cy={AX} r="3.4" fill="#5fe3ac" />
            <text x={(P as { x: number }).x} y={AX + 19} textAnchor="middle" fill="#5fe3ac" fontSize="9">{lbl as string}</text>
          </g>
        ))}
        <line x1={O} y1={AX + 34} x2={Fp.x} y2={AX + 34} stroke="rgba(95,227,172,.4)" />
        <text x={(O + Fp.x) / 2} y={AX + 46} textAnchor="middle" fill="#5fe3ac" fontSize="8">f = {fmt(f, 0)} mm</text>

        {/* objet */}
        <line x1={P0.x} y1={AX} x2={P0.x} y2={P0.y} stroke="#f3d98a" strokeWidth="2.8" />
        <polygon points={`${P0.x},${P0.y} ${P0.x - 4.8},${P0.y + 11} ${P0.x + 4.8},${P0.y + 11}`} fill="#f3d98a" />
        <text x={P0.x} y={P0.y - 9} textAnchor="middle" fill="#f3d98a" fontSize="9">objet</text>

        {aides && (<>
          {/* rayon 1 : parallèle puis par F′ — réel en trait plein, prolongé en pointillés si virtuel */}
          <line x1={P0.x} y1={P0.y} x2={L1.x} y2={L1.y} stroke="#7fd3ff" strokeWidth="1.6" />
          <line x1={L1.x} y1={L1.y} x2={E1.x} y2={E1.y} stroke="#7fd3ff" strokeWidth="1.6" />
          {!reelle && IMG && <line x1={L1.x} y1={L1.y} x2={beyond(L1, IMG).x} y2={beyond(L1, IMG).y} stroke="#7fd3ff" strokeWidth="1.1" strokeDasharray="5 4" opacity=".75" />}
          {/* rayon 2 : par le centre optique */}
          <line x1={P0.x} y1={P0.y} x2={E2.x} y2={E2.y} stroke="#ff9a6e" strokeWidth="1.5" />
          {!reelle && IMG && <line x1={O} y1={AX} x2={beyond({ x: O, y: AX }, IMG).x} y2={beyond({ x: O, y: AX }, IMG).y} stroke="#ff9a6e" strokeWidth="1.1" strokeDasharray="5 4" opacity=".75" />}
          {/* rayon 3 : visant F, ressort parallèle */}
          {L3 && E3 && Math.abs(L3.y - AX) < 120 && (<>
            <line x1={P0.x} y1={P0.y} x2={L3.x} y2={L3.y} stroke="#5fe3ac" strokeWidth="1.3" opacity=".9" />
            <line x1={L3.x} y1={L3.y} x2={E3.x} y2={E3.y} stroke="#5fe3ac" strokeWidth="1.3" opacity=".9" />
            {!reelle && IMG && <line x1={L3.x} y1={L3.y} x2={beyond(L3, IMG).x} y2={beyond(L3, IMG).y} stroke="#5fe3ac" strokeWidth="1" strokeDasharray="5 4" opacity=".6" />}
          </>)}
        </>)}

        {/* image */}
        {IMG && IMG.x > -200 && IMG.x < W + 200 && (
          <g opacity={reelle ? 1 : 0.85}>
            <line x1={IMG.x} y1={AX} x2={IMG.x} y2={IMG.y}
              stroke={reelle ? "#5fe3ac" : "#b9b0a0"} strokeWidth="2.8" strokeDasharray={reelle ? undefined : "5 3"} />
            <polygon points={`${IMG.x},${IMG.y} ${IMG.x - 4.8},${IMG.y + (hi > 0 ? 11 : -11)} ${IMG.x + 4.8},${IMG.y + (hi > 0 ? 11 : -11)}`}
              fill={reelle ? "#5fe3ac" : "#b9b0a0"} />
            {(() => {
              const lbl = `image ${reelle ? "réelle" : "virtuelle"}`;
              const lw = lbl.length * 4.9 + 10;
              /* image réelle : au-dessus, centrée. Image virtuelle : à gauche de la
                 flèche, où le faisceau ne passe pas. */
              const ly = reelle ? IMG.y + (hi > 0 ? -11 : 23) : IMG.y + (hi > 0 ? -3 : 12);
              const lx = reelle
                ? Math.min(W - lw / 2 - 6, Math.max(lw / 2 + 6, IMG.x))
                : Math.max(lw / 2 + 6, IMG.x - 14 - lw / 2);
              return (<>
                {!reelle && <circle cx={IMG.x} cy={(IMG.y + AX) / 2} r={Math.max(16, Math.abs(IMG.y - AX) * 0.9 + 9)}
                  fill="none" stroke="rgba(185,176,160,.28)" strokeDasharray="2 3" />}
                <rect x={lx - lw / 2} y={ly - 9} width={lw} height="13" rx="2" fill="rgba(5,8,17,.86)" />
                <text x={lx} y={ly} textAnchor="middle" fill={reelle ? "#5fe3ac" : "#b9b0a0"} fontSize="9">{lbl}</text>
              </>);
            })()}
            {reelle && <>
              <rect x={IMG.x - 3} y="26" width="6" height={H - 62} fill="rgba(244,236,216,.05)" stroke="rgba(95,227,172,.35)" />
              <text x={IMG.x} y="20" textAnchor="middle" fill="#5fe3ac" fontSize="8" letterSpacing="1">ÉCRAN</text>
            </>}
          </g>
        )}
        {!isFinite(di) && <text x={W - 14} y="30" textAnchor="end" fill="#5fe3ac" fontSize="11">faisceau parallèle — aucune image</text>}
        <text x="14" y="26" fill="#8f8c78" fontSize="9">1/f = 1/d₀ + 1/dᵢ · grandissement m = −dᵢ/d₀</text>
        {type === "div" && <text x="14" y="42" fill="#b9b0a0" fontSize="9">Divergente : F′ est du côté de l'objet, et les rayons s'écartent réellement.</text>}
      </svg>
      <p className="lv-note">
        <b>Trois rayons, et un seul suffirait.</b> Le rayon parallèle ressort par le foyer image ; celui qui passe par le centre optique n'est pas dévié ; celui qui vise le foyer objet ressort parallèle. Ils se croisent forcément au même point — sinon la lentille ne formerait pas d'image. Kepler l'a compris en 1611, sept ans après avoir montré que l'œil fait la même chose sur la rétine.
      </p>
    </VizFrame>
  );
}
