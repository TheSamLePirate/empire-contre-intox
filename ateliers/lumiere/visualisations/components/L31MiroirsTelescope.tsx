import { useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { fmt, wavelengthCss } from "../shared/math";

const MODES = [
  { value: "concave", label: "Miroir concave" },
  { value: "convexe", label: "Miroir convexe" },
  { value: "telescope", label: "Lunette ou télescope ?" },
] as const;
type Mode = (typeof MODES)[number]["value"];

/** L31 — Miroirs sphériques et télescopes : pourquoi Newton, en 1668, a remplacé
 *  la lentille par un miroir. Les trois rayons sont construits exactement. */
export function L31MiroirsTelescope() {
  const [mode, setMode] = useState<Mode>("concave");
  const [R, setR] = useState(240);
  const [d0, setD0] = useState(340);
  const [h0, setH0] = useState(32);
  const [dia, setDia] = useState(120);
  const [aberr, setAberr] = useState(true);

  const sign = mode === "convexe" ? -1 : 1;
  const f = (sign * R) / 2;
  const di = Math.abs(d0 - f) < 1e-6 ? Infinity : (f * d0) / (d0 - f);
  const m = isFinite(di) ? -di / d0 : Infinity;
  const hi = isFinite(m) ? m * h0 : Infinity;
  const reelle = isFinite(di) && di > 0 && sign > 0;

  const theta = (1.22 * 550e-9) / (dia / 1000);
  const arcsec = (theta * 180 * 3600) / Math.PI;
  const collecte = Math.pow(dia / 7, 2);

  const W = 620, H = 320, AX = 158, MX = 512, S = 0.58;
  const X = (mm: number) => MX - mm * S;        // mm positifs = à gauche du miroir
  const Y = (mm: number) => AX - mm * S;

  const rr = R * S;
  const Ccen = { x: X(sign * R), y: AX };
  const Fpt = { x: X(f), y: AX };
  const P0 = { x: X(d0), y: Y(h0) };
  const IMG = isFinite(di) ? { x: X(di), y: Y(hi) } : null;

  /* Arc du miroir : échantillonné sur le vrai cercle de centre C et de rayon R. */
  const halfPx = Math.min(rr * 0.86, 100);
  const alpha = Math.asin(Math.min(0.999, halfPx / rr));
  const arc = (() => {
    const pts: string[] = [];
    const base = sign > 0 ? 0 : Math.PI;        // le sommet du miroir est en (MX, AX)
    for (let i = 0; i <= 40; i++) {
      const th = base + (-1 + (2 * i) / 40) * alpha;
      pts.push(`${(Ccen.x + rr * Math.cos(th)).toFixed(1)},${(Ccen.y + rr * Math.sin(th)).toFixed(1)}`);
    }
    return pts.join(" ");
  })();

  const toEdge = (p: { x: number; y: number }, d: { x: number; y: number }) => {
    const k = d.x < 0 ? (8 - p.x) / d.x : d.x > 0 ? (W - 8 - p.x) / d.x : 1e9;
    return { x: p.x + d.x * k, y: p.y + d.y * k };
  };
  /* Un rayon réfléchi est tracé jusqu'au bord du cadre, sauf quand l'image est
     réelle : on s'arrête alors peu après le croisement, sinon la construction se
     tasse dans un coin et le point de convergence devient illisible. */
  const stopAt = (p: { x: number; y: number }, d: { x: number; y: number }) => {
    const e = toEdge(p, d);
    if (!reelle || !IMG || Math.abs(d.x) < 1e-6) return e;
    const k = (IMG.x - p.x) / d.x;
    if (!(k > 0)) return e;
    const q = { x: p.x + d.x * k * 1.5, y: p.y + d.y * k * 1.5 };
    return q.x > 8 && q.x < W - 8 && q.y > 8 && q.y < H - 8 ? q : e;
  };


  /* Rayon 1 — parallèle à l'axe : réfléchi par le foyer (concave), ou en semblant
     venir du foyer situé derrière (convexe). Dans les deux cas il repart à gauche. */
  const M1 = { x: MX, y: P0.y };
  const r1raw = { x: Fpt.x - M1.x, y: Fpt.y - M1.y };
  const r1 = sign > 0 ? r1raw : { x: -r1raw.x, y: -r1raw.y };
  const E1 = stopAt(M1, r1);

  /* Rayon 2 — vers le sommet : la normale y est l'axe, la réflexion est donc
     symétrique par rapport à lui. */
  const V = { x: MX, y: AX };
  const din = { x: V.x - P0.x, y: V.y - P0.y };
  const r2 = { x: -din.x, y: din.y };
  const E2 = stopAt(V, r2);

  /* Rayon 3 — passant par le centre de courbure : incidence normale, il repart
     exactement sur lui-même. */
  const M3 = (() => {
    const d = { x: Ccen.x - P0.x, y: Ccen.y - P0.y }, L = Math.hypot(d.x, d.y);
    if (L < 1e-6) return null;
    const u = { x: d.x / L, y: d.y / L };
    const oc = { x: P0.x - Ccen.x, y: P0.y - Ccen.y };
    const b = 2 * (oc.x * u.x + oc.y * u.y), c2 = oc.x * oc.x + oc.y * oc.y - rr * rr;
    const disc = b * b - 4 * c2;
    if (disc < 0) return null;
    const t1 = (-b - Math.sqrt(disc)) / 2, t2 = (-b + Math.sqrt(disc)) / 2;
    const t = t1 > 2 ? t1 : t2 > 2 ? t2 : null;
    if (t === null) return null;
    const P = { x: P0.x + u.x * t, y: P0.y + u.y * t };
    /* on ne garde le point que s'il tombe sur la portion de miroir réellement dessinée */
    const th = Math.atan2(P.y - Ccen.y, P.x - Ccen.x);
    const base = sign > 0 ? 0 : Math.PI;
    let dth = Math.abs(((th - base + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    dth = Math.PI - dth;
    return dth <= alpha * 1.02 ? P : null;
  })();

  return (
    <VizFrame
      id="L31"
      title="Miroirs sphériques et télescopes"
      question={mode === "telescope"
        ? "Un miroir et une lentille de même diamètre : lequel donne une image bordée de couleurs ?"
        : mode === "convexe"
        ? "Un miroir bombé : où se forme l'image, et pourquoi le champ est-il si large ?"
        : "Déplacez l'objet de part et d'autre du foyer : où l'image bascule-t-elle du réel au virtuel ?"}
      reading={mode === "telescope"
        ? <>La lentille. Son indice dépend de la longueur d'onde (atelier L5), donc <b>chaque couleur focalise à une distance différente</b> : c'est l'aberration chromatique, et elle borde toutes les images d'un liseré violacé. Un miroir, lui, réfléchit <b>toutes les couleurs sous le même angle</b> — la loi de la réflexion ne contient pas n. C'est exactement pour cela que Newton a construit un télescope à miroir en 1668, et que presque tous les grands instruments actuels en sont.</>
        : mode === "convexe"
        ? <>Toujours <b>virtuelle, droite et plus petite</b>, quelle que soit la position de l'objet — et toujours entre le miroir et son foyer, qui est <em>derrière</em> la surface. Regardez les rayons : ils <b>divergent réellement</b> après réflexion ; ce sont leurs prolongements derrière le miroir qui se croisent. En échange, le champ couvert est énorme : c'est le miroir des sorties de parking, avec la mention « les objets sont plus proches qu'ils ne paraissent ».</>
        : <>Au foyer, à {fmt(f, 0)} mm. Au-delà, l'image est <b>réelle et renversée</b> : elle se forme dans l'air, devant le miroir, et un capteur peut la recueillir. En deçà, elle devient <b>virtuelle et grandie</b> — c'est le miroir de rasage. Le foyer d'un miroir sphérique vaut R/2, sans aucune dépendance à la couleur.</>}
      caveat="miroirs sphériques dans l'approximation de Gauss : l'aberration sphérique réelle (les rayons marginaux focalisent plus près que les rayons paraxiaux) n'est pas simulée, et les vrais télescopes emploient des paraboles pour l'annuler."
      controls={<>
        <Choice label="Montage" value={mode} options={MODES} onChange={setMode} />
        {mode === "telescope" ? <>
          <Range label="Diamètre de l'instrument" value={dia} min={20} max={800} step={10} unit="mm" onChange={setDia} />
          <Toggle label="Montrer l'aberration" on={aberr} onChange={setAberr} />
        </> : <>
          <Range label="Rayon de courbure R" value={R} min={120} max={420} step={5} unit="mm" onChange={setR} />
          <Range label="Distance de l'objet" value={d0} min={30} max={560} step={5} unit="mm" onChange={setD0} />
          <Range label="Hauteur de l'objet" value={h0} min={10} max={50} step={1} unit="mm" onChange={setH0} />
        </>}
      </>}
      stats={mode === "telescope" ? <>
        <Metric label="Diamètre" value={dia} unit="mm" />
        <Metric label="Résolution" value={fmt(arcsec, 2)} unit="″" />
        <Metric label="Lumière collectée" value={collecte > 999 ? fmt(collecte / 1000, 1) + " k" : fmt(collecte, 0)} unit="× l'œil" />
        <Metric label="Chromatisme du miroir" value="aucun" />
      </> : <>
        <Metric label="Foyer f = R/2" value={fmt(f, 0)} unit="mm" />
        <Metric label="Position image" value={isFinite(di) ? fmt(di, 0) : "∞"} unit={isFinite(di) ? "mm" : ""} />
        <Metric label="Grandissement" value={isFinite(m) ? fmt(m, 2) : "∞"} unit="×" />
        <Metric label="Nature" value={!isFinite(di) ? "aucune" : reelle ? "réelle" : "virtuelle"} />
      </>}
    >
      {mode !== "telescope" ? (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Un miroir sphérique et la construction de l'image d'un objet par trois rayons particuliers.">
          <rect width={W} height={H} fill="#050811" />
          <line x1="0" y1={AX} x2={W} y2={AX} stroke="rgba(244,236,216,.25)" />
          <text x="8" y={AX - 8} fill="#8f8c78" fontSize="8" letterSpacing="1">AXE OPTIQUE</text>

          <circle cx={Ccen.x} cy={Ccen.y} r={rr} fill="none" stroke="rgba(244,236,216,.07)" strokeDasharray="3 5" />
          <polyline points={arc} fill="none" stroke="#7fd3ff" strokeWidth="3.6" />
          <circle cx={Ccen.x} cy={Ccen.y} r="3.4" fill="rgba(244,236,216,.5)" />
          <rect x={Ccen.x - 6} y={AX + 9} width="12" height="13" rx="2" fill="rgba(5,8,17,.86)" />
          <text x={Ccen.x} y={AX + 19} textAnchor="middle" fill="#8f8c78" fontSize="9">C</text>
          <circle cx={Fpt.x} cy={AX} r="3.4" fill="#5fe3ac" />
          <rect x={Fpt.x - 6} y={AX + 9} width="12" height="13" rx="2" fill="rgba(5,8,17,.86)" />
          <text x={Fpt.x} y={AX + 19} textAnchor="middle" fill="#5fe3ac" fontSize="9">F</text>
          <text x={(Fpt.x + MX) / 2} y={AX + 54} textAnchor="middle" fill="#5fe3ac" fontSize="8">f = R/2 = {fmt(f, 0)} mm</text>

          <line x1={P0.x} y1={AX} x2={P0.x} y2={P0.y} stroke="#f3d98a" strokeWidth="2.8" />
          <polygon points={`${P0.x},${P0.y} ${P0.x - 4.8},${P0.y + 11} ${P0.x + 4.8},${P0.y + 11}`} fill="#f3d98a" />
          <text x={P0.x} y={P0.y - 9} textAnchor="middle" fill="#f3d98a" fontSize="9">objet</text>

          <line x1={P0.x} y1={P0.y} x2={M1.x} y2={M1.y} stroke="#7fd3ff" strokeWidth="1.6" />
          <line x1={M1.x} y1={M1.y} x2={E1.x} y2={E1.y} stroke="#7fd3ff" strokeWidth="1.6" />
          {!reelle && IMG && <line x1={M1.x} y1={M1.y} x2={IMG.x} y2={IMG.y} stroke="#7fd3ff" strokeWidth="1.1" strokeDasharray="5 4" opacity=".75" />}

          <line x1={P0.x} y1={P0.y} x2={V.x} y2={V.y} stroke="#ff9a6e" strokeWidth="1.5" />
          <line x1={V.x} y1={V.y} x2={E2.x} y2={E2.y} stroke="#ff9a6e" strokeWidth="1.5" />
          {!reelle && IMG && <line x1={V.x} y1={V.y} x2={IMG.x} y2={IMG.y} stroke="#ff9a6e" strokeWidth="1.1" strokeDasharray="5 4" opacity=".75" />}

          {M3 && (<>
            <line x1={P0.x} y1={P0.y} x2={M3.x} y2={M3.y} stroke="#5fe3ac" strokeWidth="1.2" opacity=".85" />
            <circle cx={M3.x} cy={M3.y} r="3" fill="#5fe3ac" />
            <text x={M3.x - 6} y={M3.y - 8} textAnchor="end" fill="#5fe3ac" fontSize="8">par C : repart sur lui-même</text>
          </>)}

          {IMG && IMG.x > -160 && IMG.x < W + 160 && (
            <g opacity={reelle ? 1 : 0.85}>
              <line x1={IMG.x} y1={AX} x2={IMG.x} y2={IMG.y}
                stroke={reelle ? "#5fe3ac" : "#b9b0a0"} strokeWidth="2.8" strokeDasharray={reelle ? undefined : "5 3"} />
              <polygon points={`${IMG.x},${IMG.y} ${IMG.x - 4.8},${IMG.y + (hi > 0 ? 11 : -11)} ${IMG.x + 4.8},${IMG.y + (hi > 0 ? 11 : -11)}`}
                fill={reelle ? "#5fe3ac" : "#b9b0a0"} />
              {(() => {
                const lbl = `image ${reelle ? "réelle" : "virtuelle"}`;
                const lw = lbl.length * 4.9 + 10, ly = IMG.y + (hi > 0 ? -11 : 22);
                const lx = Math.min(W - lw / 2 - 6, Math.max(lw / 2 + 6, IMG.x));
                return (<>
                  <rect x={lx - lw / 2} y={ly - 9} width={lw} height="13" rx="2" fill="rgba(5,8,17,.86)" />
                  <text x={lx} y={ly} textAnchor="middle" fill={reelle ? "#5fe3ac" : "#b9b0a0"} fontSize="9">{lbl}</text>
                </>);
              })()}
            </g>
          )}
          {!isFinite(di) && <text x="20" y="44" fill="#5fe3ac" fontSize="11">objet au foyer : les rayons repartent parallèles, aucune image</text>}
          <text x="14" y="24" fill="#8f8c78" fontSize="9">
            {sign > 0 ? "MIROIR CONCAVE · C et F devant le miroir" : "MIROIR CONVEXE · C et F derrière le miroir, donc virtuels"}
          </text>
          <text x="14" y={H - 14} fill="#b9b0a0" fontSize="9">
            {sign > 0
              ? "Le foyer ne dépend pas de la couleur : la loi de la réflexion ne contient pas n."
              : "Image toujours virtuelle, droite et réduite — quelle que soit la position de l'objet."}
          </text>
        </svg>
      ) : (
        <div className="lv__grid two">
          <div>
            <svg viewBox="0 0 300 240" role="img" aria-label="Une lentille : chaque couleur focalise à une distance différente.">
              <rect width="300" height="240" fill="#050811" />
              <text x="150" y="18" textAnchor="middle" fill="#ff9a6e" fontSize="9" letterSpacing="2">LUNETTE · LENTILLE</text>
              <line x1="0" y1="120" x2="300" y2="120" stroke="rgba(244,236,216,.2)" />
              <path d="M 96 56 Q 116 120 96 184 Q 76 120 96 56 Z" fill="rgba(127,211,255,.13)" stroke="rgba(127,211,255,.6)" />
              {[[405, 176], [500, 192], [589, 206], [700, 222]].map(([nm, fx]) => (
                <g key={nm}>
                  {[-1, 1].map((s2) => (
                    <g key={s2}>
                      <line x1="0" y1={120 + s2 * (aberr ? 46 : 34)} x2="96" y2={120 + s2 * (aberr ? 46 : 34)} stroke={wavelengthCss(nm as number, 1.1)} strokeWidth="1.2" opacity=".55" />
                      <line x1="96" y1={120 + s2 * (aberr ? 46 : 34)} x2={fx as number} y2="120" stroke={wavelengthCss(nm as number, 1.1)} strokeWidth="1.4" />
                    </g>
                  ))}
                  {aberr && <circle cx={fx as number} cy="120" r="3" fill={wavelengthCss(nm as number, 1.3)} />}
                </g>
              ))}
              {aberr && <>
                <line x1="176" y1="134" x2="222" y2="134" stroke="#ff9a6e" strokeWidth="1.4" />
                <text x="199" y="148" textAnchor="middle" fill="#ff9a6e" fontSize="9">46 mm d'écart</text>
                <rect x="196" y="60" width="6" height="120" fill="rgba(244,236,216,.06)" stroke="rgba(214,172,85,.3)" />
                <circle cx="199" cy="120" r="13" fill="none" stroke="#7a4fd6" strokeWidth="2.5" opacity=".7" />
                <circle cx="199" cy="120" r="4" fill="#f6df2c" opacity=".8" />
                <text x="199" y="204" textAnchor="middle" fill="#8f8c78" fontSize="9">liseré coloré</text>
              </>}
            </svg>
          </div>
          <div>
            <svg viewBox="0 0 300 240" role="img" aria-label="Un miroir : toutes les couleurs focalisent au même point.">
              <rect width="300" height="240" fill="#050811" />
              <text x="150" y="18" textAnchor="middle" fill="#5fe3ac" fontSize="9" letterSpacing="2">TÉLESCOPE · MIROIR</text>
              <line x1="0" y1="120" x2="300" y2="120" stroke="rgba(244,236,216,.2)" />
              <path d="M 250 46 A 150 150 0 0 0 250 194" fill="none" stroke="#7fd3ff" strokeWidth="3.4" />
              {[405, 500, 589, 700].map((nm) => [-1, 1].map((s2) => (
                <g key={nm + "" + s2}>
                  <line x1="300" y1={120 + s2 * 44} x2="248" y2={120 + s2 * 44} stroke={wavelengthCss(nm, 1.1)} strokeWidth="1.2" opacity=".5" />
                  <line x1="248" y1={120 + s2 * 44} x2="132" y2="120" stroke={wavelengthCss(nm, 1.1)} strokeWidth="1.3" />
                </g>
              )))}
              <circle cx="132" cy="120" r="4.5" fill="#f4ecd8" />
              <text x="132" y="142" textAnchor="middle" fill="#5fe3ac" fontSize="9">un seul foyer</text>
              <rect x="129" y="60" width="6" height="120" fill="rgba(244,236,216,.06)" stroke="rgba(95,227,172,.35)" />
              <text x="132" y="200" textAnchor="middle" fill="#8f8c78" fontSize="9">image nette</text>
            </svg>
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <p className="lv-note">
              À {dia} mm d'ouverture, l'instrument sépare <b>{fmt(arcsec, 2)} seconde d'arc</b> (critère de Rayleigh, atelier L14) et collecte <b>{collecte > 999 ? fmt(collecte / 1000, 1) + " mille" : fmt(collecte, 0)} fois</b> plus de lumière qu'une pupille de 7 mm. C'est pour la <em>seconde</em> raison, bien plus que pour le grossissement, que les télescopes sont grands — et un télescope ne rapproche rien : il augmente l'angle apparent et récolte des photons.
            </p>
          </div>
        </div>
      )}
    </VizFrame>
  );
}
