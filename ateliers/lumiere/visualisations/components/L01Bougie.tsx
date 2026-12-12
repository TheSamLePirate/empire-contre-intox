import { useMemo, useState } from "react";
import { VizFrame, Range, Toggle, Choice, Metric } from "../shared/VizFrame";
import { rng, fmt, fmtExp, luminousEfficiency, wavelengthCss } from "../shared/math";
import { useRaf } from "../shared/hooks";
import type { VizProps } from "../shared/types";

/** L1 — La bougie (ou le laser) : source → propagation → détection, et pourquoi
 *  on ne voit jamais un faisceau « de côté » sans particules pour le diffuser.
 *  La source et l'observateur sont du même côté que l'objet : l'objet est
 *  opaque, il renvoie la lumière vers l'avant et projette une ombre derrière lui.
 *  Avec de la brume, seul le LASER laisse voir un trajet : il n'émet que dans une
 *  direction. La bougie émet dans toutes les directions, la brume ne révèle donc
 *  qu'un halo autour de la flamme — pas de trait. */
type Kind = "bougie" | "laser";
const KINDS = [{ value: "bougie", label: "Bougie" }, { value: "laser", label: "Laser" }] as const;

const LASER_NM = 532;                 // pointeur vert
const LASER_W = 1e-3;                 // 1 mW
const LASER_DIV = 1e-3;               // divergence, rad
const LASER_D0 = 1.5e-3;              // diamètre en sortie, m

export function L01Bougie({ seed = 7 }: VizProps) {
  const [kind, setKind] = useState<Kind>("bougie");
  const [lit, setLit] = useState(true);
  const [mist, setMist] = useState(0);
  const [dist, setDist] = useState(1.0);        // distance de l'objet, m
  const t = useRaf(lit, 1);
  const laser = kind === "laser";
  const green = wavelengthCss(LASER_NM, 1.15);

  const r = useMemo(() => rng(seed), [seed]);
  const motes = useMemo(() => Array.from({ length: 260 }, () => ({
    x: r(), y: r(), s: 0.5 + r() * 1.4, ph: r() * 6.28,
  })), [r]);

  /* Géométrie : la source et l'œil à gauche, l'objet à droite. Tout ce qui
   *  est renvoyé par l'objet repart vers la gauche, du côté d'où vient la lumière. */
  const eye = { x: 64, y: 62 };
  const obj = { x: 226 + dist * 140, y: 168 };  // x = face éclairée (avant)
  const objW = 14, objH = 108;
  const src = laser ? { x: 118, y: obj.y } : { x: 118, y: 178 };
  const hit = laser ? { x: obj.x, y: obj.y } : { x: obj.x, y: obj.y - 10 }; // point qui renvoie vers l'œil
  const eyeIn = { x: eye.x + 24, y: eye.y + 6 }; // entrée de l'œil (côté objet)
  const flame = { x: src.x, y: src.y - 22 };

  /* Ombre portée (bougie) : la face avant vue depuis la source, prolongée derrière l'objet. */
  const far = 660;
  const shadowY = (cornerY: number, X: number) => src.y + (cornerY - src.y) * (X - src.x) / (obj.x - src.x);
  const shTop = shadowY(obj.y - objH / 2, far), shBot = shadowY(obj.y + objH / 2, far);
  const inShadow = (X: number, Y: number) => X > obj.x + objW && Y > shadowY(obj.y - objH / 2, X) && Y < shadowY(obj.y + objH / 2, X);

  /* Bougie : ~1 cd, éclairement en 1/d². Laser : tout le flux sur une tache de
   *  quelques millimètres, qui ne grossit qu'avec la divergence. */
  const eclB = 1 / (dist * dist);                                       // lx, source de 1 cd
  const lmL = 683 * luminousEfficiency(LASER_NM) * LASER_W;             // lm
  const spotD = LASER_D0 + LASER_DIV * dist;                            // m
  const eclL = lmL / (Math.PI * (spotD / 2) ** 2);                      // lx
  const ecl = lit ? (laser ? eclL : eclB) : 0;
  const diffuse = (mist / 100) * 0.45;
  const recu = lit ? (laser ? Math.min(1, eclL / 1.2e5) : eclB) * (0.04 + diffuse * 0.5) : 0;
  const brume = mist > 12;
  const trajet = lit && laser && brume;

  const reading = !lit
    ? <>Pièce noire : aucune source, donc rien à détecter — ni objet, ni trajet, ni halo.</>
    : laser
      ? brume
        ? <>Maintenant, le faisceau est visible — mais ce que vous voyez n'est <b>pas le rayon</b> : ce sont les gouttelettes qui en renvoient une part vers votre œil. Le laser n'envoie sa lumière que <b>dans une direction</b> : il y a un trajet à révéler, et la brume le révèle.</>
        : <>Le laser met tout son flux dans une seule direction, sur une tache de {fmt(spotD * 1e3, 1)} mm : environ {fmtExp(eclL, 1)} lux, qui ne dépendent presque pas de la distance. Et pourtant, dans l'air propre, <b>rien n'est visible entre le laser et la tache</b>. La lumière ne se voit pas : elle se <em>reçoit</em>.</>
      : brume
        ? <>Un <b>halo</b> autour de la flamme, mais toujours <b>pas de trajet</b>. La bougie émet dans toutes les directions : les gouttelettes renvoient de la lumière depuis tout autour d'elle, de moins en moins loin de la flamme. Sans direction privilégiée, il n'y a pas de faisceau à révéler — pas de trait, seulement un halo. Passez au laser pour comparer.</>
        : <>Dans l'air propre, vous ne voyez que <b>la flamme et l'objet éclairé</b>. Jamais le trajet. L'objet est opaque : il renvoie une part de la lumière <b>vers l'avant</b>, du côté de la bougie et de l'œil, et laisse une ombre derrière lui. Et l'éclairement de l'objet chute en <b>1/d²</b> — à {fmt(dist, 2)} m, il reçoit {fmt(eclB, 2)} lux d'une bougie d'une candela.</>;

  return (
    <VizFrame
      id="L1"
      title="La bougie"
      question="Allumez la bougie ou le laser, puis ajoutez de la brume : lequel des deux laisse voir le trajet de sa lumière, et pourquoi l'autre ne montre qu'un halo ?"
      reading={reading}
      caveat="ordres de grandeur photométriques (bougie : source ponctuelle isotrope de 1 cd ; laser : pointeur de 1 mW à 532 nm, tache de 1,5 mm, divergence 1 mrad) et rayons schématiques : la diffusion par les gouttelettes est représentée, non calculée."
      controls={<>
        <Choice label="Source" value={kind} options={KINDS} onChange={setKind} />
        <Toggle label={lit ? (laser ? "Éteindre le laser" : "Éteindre la bougie") : (laser ? "Allumer le laser" : "Allumer la bougie")} on={lit} onChange={setLit} />
        <Range label="Brume" value={mist} min={0} max={100} step={1} unit="%" onChange={setMist} />
        <Range label="Distance de l'objet" value={dist} min={0.4} max={2.2} step={0.05} unit="m" onChange={setDist} />
      </>}
      stats={<>
        <Metric label="Source" value={!lit ? "éteinte" : laser ? "laser 1 mW · 532 nm" : "bougie · 1 candela"} />
        <Metric label={laser ? "Éclairement de la tache" : "Éclairement de l'objet"} value={laser && lit ? fmtExp(ecl, 1) : fmt(ecl, 2)} unit="lx" />
        <Metric label="Trajet visible" value={trajet ? "oui" : lit && !laser && brume ? "non · halo" : "non"} />
        <Metric label="Reçu par l'œil" value={fmt(recu * 100, 2)} unit="u. a." />
      </>}
    >
      <svg viewBox="0 0 620 300" role="img" aria-label="Une bougie ou un laser éclaire la face avant d'un objet opaque ; la lumière renvoyée revient vers l'œil placé du même côté que la source. Avec de la brume, le trajet du laser devient visible, tandis que la bougie ne montre qu'un halo autour de sa flamme.">
        <defs>
          <radialGradient id="l1flame" cx=".5" cy=".55" r=".5">
            <stop offset="0" stopColor="#fff8e0" /><stop offset=".38" stopColor="#f3d98a" /><stop offset="1" stopColor="#d6ac55" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="l1halo" cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#fff8e0" stopOpacity=".95" /><stop offset=".25" stopColor="#f3d98a" stopOpacity=".45" /><stop offset=".6" stopColor="#d6ac55" stopOpacity=".12" /><stop offset="1" stopColor="#d6ac55" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="l1spot" cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#ffffff" /><stop offset=".35" stopColor={green} /><stop offset="1" stopColor={green} stopOpacity="0" />
          </radialGradient>
          <clipPath id="l1clip"><rect width="620" height="300" /></clipPath>
        </defs>
        <rect width="620" height="300" fill="#050811" />

        {/* la bougie éclaire toute la pièce ; le laser, seulement sa tache */}
        {lit && !laser && <ellipse cx={src.x} cy={src.y} rx={220 - mist * 0.5} ry={160 - mist * 0.4} fill="url(#l1flame)" opacity={0.15} />}
        {lit && !laser && <polygon clipPath="url(#l1clip)"
          points={`${obj.x + objW},${obj.y - objH / 2} ${far},${shTop} ${far},${shBot} ${obj.x + objW},${obj.y + objH / 2}`}
          fill="#050811" opacity=".82" />}

        {/* brume : bougie → halo autour de la flamme (en 1/r²) ; laser → gouttelettes sur le faisceau */}
        {lit && !laser && mist > 0 && <circle cx={flame.x} cy={flame.y} r={26 + mist * 1.15} fill="url(#l1halo)" opacity={0.15 + (mist / 100) * 0.6} />}
        {lit && motes.map((m, i) => {
          const X = 30 + m.x * 560, Y = 24 + m.y * 250;
          const tw = 0.6 + 0.4 * Math.sin(t * 2.1 + m.ph);
          let a: number;
          if (laser) {
            const u = (X - src.x) / (obj.x - src.x);
            const onBeam = u > 0 && u < 1 && Math.abs(Y - (src.y + u * (obj.y - src.y))) < 7 + mist * 0.07;
            a = (mist / 100) * (onBeam ? 0.95 * tw : 0.03);
          } else {
            const d2 = (X - flame.x) ** 2 + (Y - flame.y) ** 2;
            const halo = Math.min(0.9, (2600 + mist * 40) / Math.max(d2, 400));
            a = (mist / 100) * Math.max(inShadow(X, Y) ? 0.02 : 0.08, halo * tw);
          }
          return a > 0.02 ? <circle key={i} cx={X} cy={Y} r={m.s} fill={laser && a > 0.1 ? green : "#f3d98a"} opacity={a} /> : null;
        })}

        {/* 1 · source */}
        {laser ? <>
          <rect x={src.x - 34} y={src.y - 6} width="38" height="12" rx="3" fill="#1c2330" stroke="#8f8c78" strokeWidth="1" />
          <rect x={src.x - 2} y={src.y - 4} width="6" height="8" rx="1" fill={lit ? green : "#12233a"} opacity={lit ? 1 : 0.6} />
          <rect x={src.x - 26} y={src.y - 9} width="6" height="3" rx="1" fill="#8f8c78" />
        </> : <>
          <rect x={src.x - 9} y={src.y + 8} width="18" height="52" fill="#e7dcc1" opacity=".8" rx="2" />
          {lit && <>
            <path d={`M${src.x} ${src.y - 26 - Math.sin(t * 5) * 2} q10 16 0 30 q-10 -14 0 -30`} fill="#f3d98a" />
            <path d={`M${src.x} ${src.y - 15} q5 9 0 17 q-5 -8 0 -17`} fill="#fff8e0" />
          </>}
        </>}
        <text x={src.x} y={258} textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="2">1 · SOURCE</text>

        {/* propagation : la bougie envoie ses paquets dans toutes les directions,
            le laser les aligne tous sur un seul trait */}
        {lit && laser && <>
          <line x1={src.x + 4} y1={src.y} x2={obj.x} y2={obj.y} stroke={green} strokeWidth={brume ? 1.6 + mist * 0.01 : 1.2} opacity={brume ? 0.28 + mist * 0.004 : 0.16} />
          {Array.from({ length: 7 }, (_, i) => {
            const u = ((t * 0.7 + i / 7) % 1);
            return <circle key={i} cx={src.x + 4 + u * (obj.x - src.x - 4)} cy={src.y + u * (obj.y - src.y)} r="2.2" fill="#eaffea" opacity=".9" />;
          })}
        </>}
        {lit && !laser && Array.from({ length: 10 }, (_, i) => {
          /* dix directions ; celle qui vise l'objet va jusqu'à lui, les autres s'éteignent en chemin */
          const toObj = Math.atan2(obj.y - flame.y, obj.x - flame.x);
          const ang = i === 0 ? toObj : toObj + (i - 5) * 0.62 + (i > 5 ? 0.62 : 0);
          const reach = i === 0 ? Math.hypot(obj.x - flame.x, obj.y - flame.y) : 70 + (i % 3) * 22;
          const u = ((t * 0.5 + i / 10) % 1);
          return <circle key={i} cx={flame.x + Math.cos(ang) * u * reach} cy={flame.y + Math.sin(ang) * u * reach}
            r={i === 0 ? 2.6 : 1.8} fill="#fff8e0" opacity={(i === 0 ? 0.85 : 0.5) * (1 - u * (i === 0 ? 0.3 : 0.9))} />;
        })}

        {/* 2 · objet opaque : face avant éclairée (ou une simple tache verte), dos dans l'ombre */}
        <rect x={obj.x} y={obj.y - objH / 2} width={objW} height={objH} fill="#2a7fb8" opacity={lit && !laser ? 0.35 + Math.min(0.5, eclB * 0.4) : 0.14} rx="2" />
        <rect x={obj.x} y={obj.y - objH / 2} width="3.5" height={objH} fill="#bfe7ff" opacity={lit && !laser ? 0.35 + Math.min(0.55, eclB * 0.45) : 0} rx="1" />
        <rect x={obj.x + objW - 4} y={obj.y - objH / 2} width="4" height={objH} fill="#050811" opacity={lit && !laser ? 0.55 : 0.2} rx="1" />
        {lit && laser && <circle cx={obj.x + 1} cy={obj.y} r={5 + spotD * 1500} fill="url(#l1spot)" />}
        <text x={obj.x + objW / 2} y={obj.y + objH / 2 + 18} textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="2">2 · PROPAGATION</text>
        <line x1={src.x} y1={264} x2={obj.x} y2={264} stroke="rgba(214,172,85,.3)" />
        <line x1={src.x} y1={260} x2={src.x} y2={268} stroke="rgba(214,172,85,.4)" />
        <line x1={obj.x} y1={260} x2={obj.x} y2={268} stroke="rgba(214,172,85,.4)" />
        <text x={(src.x + obj.x) / 2} y={276} textAnchor="middle" fill="#8f8c78" fontSize="8">{fmt(dist, 2)} m · {laser ? `tache ${fmt(spotD * 1e3, 1)} mm · ${fmtExp(eclL, 1)} lx` : `${fmt(eclB, 2)} lx`}</text>

        {/* réflexion diffuse depuis la face éclairée : dans toutes les directions
            du demi-espace avant (vers la gauche), une seule atteint l'œil */}
        {lit && Array.from({ length: 9 }, (_, i) => {
          const ang = Math.PI - 1.15 + i * 0.2875;
          return <line key={i} x1={hit.x} y1={hit.y} x2={hit.x + Math.cos(ang) * 92} y2={hit.y + Math.sin(ang) * 92}
            stroke={laser ? green : "#7fd3ff"} strokeWidth="1" opacity={laser ? 0.28 : 0.22} />;
        })}
        {lit && <>
          <line x1={hit.x} y1={hit.y} x2={eyeIn.x} y2={eyeIn.y} stroke={laser ? green : "#7fd3ff"} strokeWidth="1.8" opacity=".9" />
          {Array.from({ length: 3 }, (_, i) => {
            const u = ((t * 0.7 + i / 3) % 1);
            return <circle key={i} cx={hit.x + u * (eyeIn.x - hit.x)} cy={hit.y + u * (eyeIn.y - hit.y)} r="2.2" fill={laser ? "#eaffea" : "#bfe7ff"} opacity=".9" />;
          })}
        </>}

        {/* 3 · œil — du même côté que la source, il regarde vers l'objet */}
        <g transform={`translate(${eye.x},${eye.y})`}>
          <path d="M-27 0 q27 -21 54 0 q-27 21 -54 0" fill="none" stroke="#e7dcc1" strokeWidth="1.4" />
          <circle cx="5" cy="0" r="8.5" fill={lit ? (laser ? green : "#7fd3ff") : "#12233a"} opacity={lit ? 0.55 + Math.min(0.45, recu * 3) : 1} />
          <circle cx="6" cy="0" r="3.4" fill="#050811" />
        </g>
        <text x={eye.x + 6} y={eye.y + 44} textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="2">3 · DÉTECTION</text>

        <text x="310" y="295" textAnchor="middle" fill={brume ? "#b9b0a0" : "#8f8c78"} fontSize="11">
          {!lit ? "Pièce noire : aucune source, donc rien à détecter."
            : laser
              ? brume ? "Brume : les gouttelettes renvoient une part du faisceau vers l'œil, le trajet apparaît."
                      : "Air propre : on voit le laser et sa tache, jamais le trajet."
              : brume ? "La bougie éclaire dans toutes les directions : la brume fait un halo, pas un trait."
                      : "Air propre : on voit la flamme et l'objet, jamais le trajet."}
        </text>
      </svg>
    </VizFrame>
  );
}
