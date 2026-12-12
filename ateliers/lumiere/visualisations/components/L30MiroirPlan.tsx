import { useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { fmt } from "../shared/math";

const VUES = [
  { value: "axes", label: "Quel axe s'inverse ?" },
  { value: "taille", label: "Quelle taille de miroir ?" },
] as const;
type Vue = (typeof VUES)[number]["value"];

/* Trois miroirs, trois plans : c'est toujours l'axe PERPENDICULAIRE qui s'inverse. */
const MIROIRS = [
  { value: "face", label: "Le mur en face" },
  { value: "sol", label: "Le sol" },
  { value: "cote", label: "Le mur de côté" },
] as const;
type Mir = (typeof MIROIRS)[number]["value"];

const GESTES = [
  { value: "vert", label: "je la tourne (axe vertical)" },
  { value: "horiz", label: "je la bascule (axe horizontal)" },
] as const;
type Geste = (typeof GESTES)[number]["value"];

type V3 = [number, number, number];   // x = droite, y = haut, p = profondeur (vers le fond)

const AXE_LABEL: Record<Mir, string> = { face: "avant-arrière", sol: "haut-bas", cote: "gauche-droite" };
const C_X = "#7fd3ff", C_Y = "#5fe3ac", C_P = "#f3d98a", C_FLIP = "#ff6e6e";

/** L30 — Le miroir plan : il n'inverse ni la gauche ni la droite, il inverse
 *  l'axe perpendiculaire à sa surface — et lui seul. Déplacez le miroir (mur,
 *  sol, mur de côté) et regardez quelle flèche se retourne. Deuxième volet :
 *  la feuille de papier, l'expérience décisive qu'on peut refaire chez soi. */
export function L30MiroirPlan() {
  const [vue, setVue] = useState<Vue>("axes");
  const [dist, setDist] = useState(120);     // distance au miroir, cm
  const [taille, setTaille] = useState(175); // taille de la personne, cm
  const [yeux, setYeux] = useState(163);     // hauteur des yeux, cm
  const [mir, setMir] = useState<Mir>("face");
  const [demi, setDemi] = useState(false);   // « je fais pivoter l'image pour la comparer à moi »
  const [geste, setGeste] = useState<Geste>("vert");

  /* ---- vue « taille » : règle du demi-miroir ---- */
  const haut = yeux + (taille - yeux) / 2;
  const bas = yeux / 2;
  const hMiroir = haut - bas;                // = taille / 2, quelle que soit la distance

  const W = 620, H = 320;
  const S = 1.35, SOL = 292, MX = 470;
  const Y = (cm: number) => SOL - cm * S;
  const px = (cm: number) => MX - cm * S * 0.9;

  /* ---- vue « axes » : projection axonométrique ---- */
  /* chaque miroir a sa propre prise de vue : l'image part vers la droite pour le
     mur du fond, sur le côté pour le mur latéral, vers le bas pour le sol — la
     projection s'ajuste pour que les deux figures ne se recouvrent jamais. */
  const V = mir === "sol" ? { S: 62, DPX: 72, DPY: -40, OX: 300, OY: 170 }
    : mir === "cote" ? { S: 86, DPX: 92, DPY: -18, OX: 165, OY: 272 }
      : { S: 86, DPX: 92, DPY: -15, OX: 170, OY: 272 };
  const OX = V.OX, OY = V.OY, SX = V.S, SY = V.S, DPX = V.DPX, DPY = V.DPY;
  const P0 = 1.6, X0 = 1.5;                  // plans du mur du fond et du mur de côté
  const pr = ([x, y, p]: V3): [number, number] => [OX + x * SX + p * DPX, OY - y * SY + p * DPY];
  const refl = ([x, y, p]: V3): V3 =>
    mir === "face" ? [x, y, 2 * P0 - p] : mir === "sol" ? [x, -y, p] : [2 * X0 - x, y, p];
  const c0 = refl([0, 0, 0]);
  /* demi-tour mental : on fait pivoter l'IMAGE de 180° autour de sa verticale */
  const spin = ([x, y, p]: V3): V3 => (demi ? [2 * c0[0] - x, y, 2 * c0[2] - p] : [x, y, p]);
  const img = (v: V3) => spin(refl(v));

  const FIG = {
    legL: [[-0.15, 0, 0], [0, 0.86, 0]] as [V3, V3],
    legR: [[0.15, 0, 0], [0, 0.86, 0]] as [V3, V3],
    trunk: [[0, 0.86, 0], [0, 1.42, 0]] as [V3, V3],
    armR: [[0, 1.33, 0], [0.54, 1.64, 0]] as [V3, V3],
    armL: [[0, 1.33, 0], [-0.46, 1.0, 0]] as [V3, V3],
    head: [0, 1.61, 0] as V3,
    nose: [[0, 1.58, 0.02], [0, 1.55, 0.38]] as [V3, V3],
    handR: [0.54, 1.64, 0] as V3,
    handL: [-0.46, 1.0, 0] as V3,
  };
  const AXES: { k: Mir; v: V3; c: string; l: string }[] = [
    { k: "cote", v: [0.72, 0, 0], c: C_X, l: "droite" },
    { k: "sol", v: [0, 0.72, 0], c: C_Y, l: "haut" },
    { k: "face", v: [0, 0, 0.72], c: C_P, l: "avant" },
  ];
  const AO: V3 = [mir === "sol" ? -2.0 : -1.6, 0.5, 0];  // trièdre posé à côté de la figure, jamais sur elle

  const Perso = ({ t, ghost }: { t: (v: V3) => V3; ghost?: boolean }) => {
    const seg = (s: [V3, V3], c: string, w = 3) => {
      const a = pr(t(s[0])), b = pr(t(s[1]));
      return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={w}
        strokeLinecap="round" strokeDasharray={ghost ? "5 4" : undefined} />;
    };
    const dot = (v: V3, c: string, r = 6.4) => { const a = pr(t(v)); return <circle cx={a[0]} cy={a[1]} r={r} fill={c} />; };
    const body = ghost ? "#b9b0a0" : "#f4ecd8";
    const h = pr(t(FIG.head));
    return (
      <g opacity={ghost ? 0.72 : 1}>
        {seg(FIG.legL, body, 3)}{seg(FIG.legR, body, 3)}{seg(FIG.trunk, body, 3.6)}
        {seg(FIG.armL, body)}{seg(FIG.armR, body)}
        <circle cx={h[0]} cy={h[1]} r="13" fill="none" stroke={body} strokeWidth="2.4"
          strokeDasharray={ghost ? "4 3" : undefined} />
        {seg(FIG.nose, ghost ? "#8f8c78" : "#c0b59a", 1.8)}
        {dot(FIG.handR, "#ff6e6e")}{dot(FIG.handL, "#6f9dff")}
      </g>
    );
  };

  const Triedre = ({ t, ghost }: { t: (v: V3) => V3; ghost?: boolean }) => (
    <g>
      {AXES.map((a) => {
        const o = pr(t(AO));
        const e = pr(t([AO[0] + a.v[0], AO[1] + a.v[1], AO[2] + a.v[2]] as V3));
        const flip = ghost && a.k === mir;
        return (
          <g key={a.k}>
            <line x1={o[0]} y1={o[1]} x2={e[0]} y2={e[1]} stroke={flip ? C_FLIP : a.c}
              strokeWidth={flip ? 3 : 2.2} strokeDasharray={ghost && !flip ? "4 3" : undefined}
              markerEnd={`url(#l30ar-${flip ? "flip" : a.k})`} />
            {!ghost && <text x={e[0] + (a.k === "cote" ? 9 : a.k === "face" ? 7 : 0)} y={e[1] + (a.k === "sol" ? -9 : a.k === "face" ? -7 : 13)}
              textAnchor={a.k === "cote" ? "start" : a.k === "face" ? "start" : "middle"} fill={a.c} fontSize="9.5">{a.l}</text>}
            {flip && <text x={e[0] + (a.k === "cote" ? 9 : 0)} y={e[1] + (a.k === "sol" ? 16 : -9)}
              textAnchor={a.k === "cote" ? "start" : "middle"} fill={C_FLIP} fontSize="9.5">inversé</text>}
          </g>
        );
      })}
    </g>
  );

  /* plan du miroir, dessiné dans les deux directions qu'il contient */
  const planPts = (): V3[] =>
    mir === "face" ? [[-1.35, 0, P0], [1.35, 0, P0], [1.35, 2.05, P0], [-1.35, 2.05, P0]]
      : mir === "sol" ? [[-1.6, 0, -0.6], [1.6, 0, -0.6], [1.6, 0, P0], [-1.6, 0, P0]]
        : [[X0, 0, -0.6], [X0, 0, P0], [X0, 2.05, P0], [X0, 2.05, -0.6]];

  const hR = pr([...FIG.handR] as V3), hRi = pr(img(FIG.handR));

  return (
    <VizFrame
      id="L30"
      title="Le miroir plan"
      question={vue === "taille"
        ? "Reculez, avancez : de quelle hauteur de miroir avez-vous besoin pour vous voir en entier ?"
        : "Déplacez le miroir : le mur en face, puis le sol, puis le mur de côté. Quelle flèche se retourne à chaque fois ?"}
      reading={vue === "taille"
        ? <>De <b>la moitié de votre taille</b> — {fmt(hMiroir, 0)} cm pour {taille} cm —, et <b>quelle que soit la distance</b>. Reculez de dix mètres : c'est toujours la moitié. La raison est purement géométrique : le rayon qui part de vos pieds et revient à vos yeux frappe le miroir exactement à mi-hauteur, parce que l'angle réfléchi égale l'angle incident.</>
        : demi
          ? <>Vous venez de faire pivoter l'image d'un demi-tour pour la mettre «&nbsp;dans le même sens&nbsp;» que vous — et c'est <b>ce geste</b> qui a déplacé la main rouge de l'autre côté. Le miroir, lui, n'a toujours inversé qu'un seul axe : <b>{AXE_LABEL[mir]}</b>. Relâchez le pivot et la main rouge revient du même côté que la vôtre.</>
          : mir === "face"
            ? <>Le miroir du mur inverse l'axe <b>avant-arrière</b>, et lui seul. Votre main droite reste <b>du même côté de l'espace</b> — le repère rouge est en face du vôtre. Ce que vous appelez «&nbsp;inversion gauche-droite&nbsp;» n'apparaît qu'au moment où vous faites pivoter l'image dans votre tête pour la comparer à vous : essayez le bouton de pivot.</>
            : mir === "sol"
              ? <>Même miroir, posé à plat : c'est maintenant l'axe <b>haut-bas</b> qui s'inverse, et la gauche comme l'avant restent intacts. Une flaque d'eau ne renverse pas la gauche et la droite&nbsp;: elle renverse le haut et le bas.</>
              : <>Miroir placé sur le côté : cette fois l'axe <b>gauche-droite</b> est bien inversé — mais l'avant-arrière ne l'est plus. Autrement dit, l'inversion gauche-droite existe, elle demande simplement un miroir <em>latéral</em>, ce qui n'est jamais la position d'un miroir de salle de bains.</>}
      caveat={vue === "taille"
        ? "miroir plan parfait, observateur ponctuel réduit à ses yeux : ni l'épaisseur du verre (qui produit une seconde image faible sur la face avant), ni le champ de vision réel ne sont modélisés."
        : "miroir plan parfait et figure schématique : la réflexion est calculée exactement (symétrie par rapport au plan choisi), mais la perspective est une projection axonométrique, sans point de fuite ni occultation."}
      controls={<>
        <Choice label="Question" value={vue} options={VUES} onChange={setVue} />
        {vue === "taille" ? <>
          <Range label="Distance au miroir" value={dist} min={30} max={300} step={5} unit="cm" onChange={setDist} />
          <Range label="Votre taille" value={taille} min={120} max={210} step={1} unit="cm" onChange={(v) => { setTaille(v); setYeux(Math.min(yeux, v - 8)); }} />
          <Range label="Hauteur des yeux" value={yeux} min={100} max={taille - 5} step={1} unit="cm" onChange={setYeux} />
        </> : <>
          <Choice label="Où est le miroir ?" value={mir} options={MIROIRS} onChange={setMir} />
          <Toggle label="Faire pivoter l'image pour la comparer à moi" on={demi} onChange={setDemi} />
          <Choice label="La feuille, je la présente en" value={geste} options={GESTES} onChange={setGeste} />
        </>}
      </>}
      stats={vue === "taille" ? <>
        <Metric label="Miroir nécessaire" value={fmt(hMiroir, 0)} unit="cm" />
        <Metric label="Soit" value={fmt((hMiroir / taille) * 100, 0)} unit="% de la taille" />
        <Metric label="Bord bas à" value={fmt(bas, 0)} unit="cm du sol" />
        <Metric label="Dépend de la distance" value="non" />
      </> : <>
        <Metric label="Miroir perpendiculaire à" value={AXE_LABEL[mir]} />
        <Metric label="Gauche-droite" value={mir === "cote" ? "inversé" : "intact"} />
        <Metric label="Haut-bas" value={mir === "sol" ? "inversé" : "intact"} />
        <Metric label="Avant-arrière" value={mir === "face" ? "inversé" : "intact"} />
      </>}
    >
      {vue === "taille" ? (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Une personne devant un miroir : les rayons qui partent de sa tête et de ses pieds reviennent à ses yeux en frappant le miroir à mi-hauteur.">
          <rect width={W} height={H} fill="#050811" />
          <line x1="0" y1={SOL} x2={W} y2={SOL} stroke="rgba(214,172,85,.4)" />
          <rect x={MX} y="16" width="7" height={SOL - 16} fill="rgba(244,236,216,.05)" stroke="rgba(244,236,216,.18)" />
          <rect x={MX} y={Y(haut)} width="7" height={(haut - bas) * S} fill="rgba(127,211,255,.3)" stroke="#7fd3ff" strokeWidth="1.4" />
          <line x1={MX + 24} y1={Y(haut)} x2={MX + 24} y2={Y(bas)} stroke="#7fd3ff" />
          <text x={MX + 30} y={(Y(haut) + Y(bas)) / 2 + 4} fill="#7fd3ff" fontSize="10">{fmt(hMiroir, 0)} cm</text>
          <text x={MX + 3} y="12" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="1">MIROIR</text>
          {(() => {
            const x = px(dist);
            return (<>
              <line x1={x} y1={SOL} x2={x} y2={Y(taille)} stroke="#f3d98a" strokeWidth="3" />
              <circle cx={x} cy={Y(taille) - 8} r="9" fill="none" stroke="#f3d98a" strokeWidth="2" />
              <circle cx={x + 5} cy={Y(yeux)} r="2.6" fill="#7fd3ff" />
              <text x={x} y={SOL + 16} textAnchor="middle" fill="#8f8c78" fontSize="9">{dist} cm</text>
              {[[0, bas], [taille, haut]].map(([src, hit], i) => (
                <g key={i}>
                  <line x1={x} y1={Y(src as number)} x2={MX} y2={Y(hit as number)} stroke="#5fe3ac" strokeWidth="1.4" />
                  <line x1={MX} y1={Y(hit as number)} x2={x + 5} y2={Y(yeux)} stroke="#5fe3ac" strokeWidth="1.4" />
                  <circle cx={MX} cy={Y(hit as number)} r="3" fill="#5fe3ac" />
                </g>
              ))}
              <g opacity=".38">
                <line x1={2 * MX - x} y1={SOL} x2={2 * MX - x} y2={Y(taille)} stroke="#b9b0a0" strokeWidth="3" strokeDasharray="5 4" />
                <circle cx={2 * MX - x} cy={Y(taille) - 8} r="9" fill="none" stroke="#b9b0a0" strokeWidth="2" strokeDasharray="4 3" />
                <text x={2 * MX - x} y={SOL + 16} textAnchor="middle" fill="#8f8c78" fontSize="9">image virtuelle</text>
              </g>
            </>);
          })()}
          <text x="16" y="28" fill="#b9b0a0" fontSize="10">Le rayon venu des pieds frappe le miroir à <tspan fill="#5fe3ac">{fmt(bas, 0)} cm</tspan> — exactement la moitié de la hauteur des yeux.</text>
          <text x="16" y="44" fill="#8f8c78" fontSize="10">Reculez, avancez : les deux points de contact ne bougent pas d'un centimètre.</text>
        </svg>
      ) : (
        <div>
          <svg viewBox="0 0 740 352" style={{ display: "block", width: "100%" }} role="img" aria-label={`Une figure et son image dans un miroir placé sur ${mir === "face" ? "le mur d'en face" : mir === "sol" ? "le sol" : "le mur de côté"} : seul l'axe ${AXE_LABEL[mir]} est inversé.`}>
            <defs>
              {[...AXES.map((a) => ({ id: a.k as string, c: a.c })), { id: "flip", c: C_FLIP }].map((m) => (
                <marker key={m.id} id={`l30ar-${m.id}`} viewBox="0 0 10 10" refX="8.5" refY="5"
                  markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                  <path d="M0 1 L9 5 L0 9 z" fill={m.c} />
                </marker>
              ))}
            </defs>
            <rect width="740" height="352" fill="#050811" />

            {/* sol de la pièce */}
            <polygon points={([[-1.6, 0, -0.6], [1.6, 0, -0.6], [1.6, 0, P0], [-1.6, 0, P0]] as V3[]).map((v) => pr(v).join(",")).join(" ")}
              fill="rgba(244,236,216,.028)" stroke="rgba(214,172,85,.16)" />

            {/* image : dessinée avant le miroir pour passer « derrière » la vitre */}
            <Triedre t={img} ghost />
            <Perso t={img} ghost />
            <text {...(() => {
              const a = pr(img(mir === "sol" ? [1.0, 1.5, 0] : [0, -0.16, 0]));
              return { x: a[0] + (mir === "sol" ? 8 : 0), y: a[1] + (mir === "sol" ? 4 : 16) };
            })()} textAnchor={mir === "sol" ? "start" : "middle"} fill="#8f8c78" fontSize="10">votre image</text>

            {/* le plan du miroir */}
            <polygon points={planPts().map((v) => pr(v).join(",")).join(" ")}
              fill="rgba(127,211,255,.055)" stroke="rgba(127,211,255,.75)" strokeWidth="1.3" />
            <text {...(() => {
              const a = pr(mir === "face" ? [-1.35, 2.05, P0] : mir === "sol" ? [-1.6, 0, -0.6] : [X0, 2.05, P0]);
              return { x: a[0] + 4, y: a[1] - 6 };
            })()} fill="#7fd3ff" fontSize="8.5" letterSpacing="1.4">MIROIR</text>

            {/* objet réel */}
            <Triedre t={(v) => v} />
            <Perso t={(v) => v} />
            <text {...(() => {
              const a = pr(mir === "sol" ? [1.0, 1.5, 0] : [0, -0.16, 0]);
              return { x: a[0] + (mir === "sol" ? 8 : 0), y: a[1] + (mir === "sol" ? 4 : 16) };
            })()} textAnchor={mir === "sol" ? "start" : "middle"} fill="#c0b59a" fontSize="10">vous</text>

            {/* le fil qui relie votre main droite à son image */}
            <line x1={hR[0]} y1={hR[1]} x2={hRi[0]} y2={hRi[1]} stroke="#ff6e6e" strokeWidth="1" strokeDasharray="3 4" opacity=".55" />

            <g fontSize="9.5">
              <circle cx="20" cy="340" r="4.6" fill="#ff6e6e" /><text x="30" y="343" fill="#b9b0a0">votre main droite</text>
              <circle cx="150" cy="340" r="4.6" fill="#6f9dff" /><text x="160" y="343" fill="#b9b0a0">votre main gauche</text>
              <text x="300" y="343" fill="#8f8c78">trait pointillé : le même point, vu par le miroir</text>
            </g>
            <text x="20" y="22" fill="#c0b59a" fontSize="10.5">Miroir perpendiculaire à l'axe <tspan fill={C_FLIP}>{AXE_LABEL[mir]}</tspan> — c'est le seul qui se retourne.</text>
            <text x="20" y="38" fill="#8f8c78" fontSize="10">Les deux autres flèches gardent exactement le même sens.</text>
          </svg>

          <div className="lv__grid two" style={{ padding: 0 }}>
            <svg viewBox="0 0 300 176" style={{ display: "block", width: "100%" }} role="img" aria-label="Une feuille portant le mot MIROIR présentée à un miroir : selon qu'on la tourne autour de la verticale ou qu'on la bascule autour de l'horizontale, le texte apparaît inversé de gauche à droite ou de haut en bas.">
              <rect width="300" height="176" fill="#050811" />
              <rect x="147" y="12" width="6" height="140" fill="rgba(127,211,255,.22)" stroke="#7fd3ff" />
              <text x="150" y="168" textAnchor="middle" fill="#8f8c78" fontSize="8.5" letterSpacing="1.2">MIROIR</text>
              {[0, 1].map((s) => {
                const cx = s ? 222 : 74, cy = 78;
                const sx = s ? (geste === "vert" ? -1 : 1) : 1;
                const sy = s ? (geste === "vert" ? 1 : -1) : 1;
                return (
                  <g key={s} opacity={s ? 0.82 : 1}>
                    <rect x={cx - 52} y={cy - 34} width="104" height="68" rx="3"
                      fill="rgba(244,236,216,.06)" stroke={s ? "#b9b0a0" : "#f3d98a"} strokeWidth="1.4"
                      strokeDasharray={s ? "5 4" : undefined} />
                    <text x={cx} y={cy + 7} textAnchor="middle" fill={s ? "#e7dcc1" : "#f3d98a"}
                      fontSize="21" letterSpacing="1.5" transform={`translate(${cx},${cy}) scale(${sx},${sy}) translate(${-cx},${-cy})`}>MIROIR</text>
                    <text x={cx} y={cy + 52} textAnchor="middle" fill="#8f8c78" fontSize="9">
                      {s ? "ce que montre le miroir" : "la feuille, face à vous"}
                    </text>
                  </g>
                );
              })}
              <text x="150" y="26" textAnchor="middle" fill="#b9b0a0" fontSize="9">
                {geste === "vert" ? "Tournée autour de la verticale → inversée gauche-droite"
                  : "Basculée autour de l'horizontale → inversée haut-bas"}
              </text>
            </svg>
            <p className="lv-note">
              L'épreuve décisive, et elle se refait chez soi avec une feuille : le miroir a
              fait <b>exactement la même chose</b> dans les deux cas — il a retourné l'axe qui
              lui est perpendiculaire. Ce qui a changé, c'est <b>votre geste</b> pour lui
              présenter la feuille. Le miroir n'a pas d'idée sur ce qui est à gauche.
            </p>
          </div>
        </div>
      )}
    </VizFrame>
  );
}
