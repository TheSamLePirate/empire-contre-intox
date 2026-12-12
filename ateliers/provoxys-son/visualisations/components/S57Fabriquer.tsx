// S57 — Fabriquer un son (audit F41) : ce qui vibre, d'où vient l'énergie, comment le son part dans l'air.
// Dix scènes, un même écran : les trois rôles nommés (énergie → vibration → rayonnement), le système en
// mouvement ralenti (facteur écrit), la vibration et la pression au récepteur (deux grandeurs distinctes),
// le spectre, la courbe d'énergie calculée, puis des comparaisons A/B et cinq défis corrigés.
// Modèles : shared/s57-models.ts (schéma modal, guides d'onde, oscillateurs concentrés) ; le son joué est le
// signal calculé par ces modèles, au même pas de 48 kHz que l'animation, qui en rejoue une seconde instance.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, prefersReducedMotion } from "../shared/hooks";
import { audioCtx, out, glide } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import * as M from "../shared/s57-models";
import {
  SCENES, DEFAULTS, makeSim, duration, fChar, quantities, roles, APPORT_LABEL, P_REF, refKey, JET_DELAY,
  type SceneId, type Params,
} from "../shared/s57-scenes";
import { drawScene, drawTags, extent, round2, fitText, type Role } from "../shared/s57-draw";
import { VOWELS, tract, tractDb, vowelById, type VowelId } from "../shared/s41-formants";
import { CSS } from "../shared/s57-style";
import { useMidi, midiToHz } from "../shared/midi";
import { notePatch } from "../shared/s57-midi";
import type { VizProps } from "../shared/types";

type AnyP = Params[SceneId];
type Listen = "commun" | "norm";
type Speed = "fort" | "leger";
const F_VIS: Record<Speed, number> = { fort: 0.5, leger: 3 };
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sameP = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const fmtS = (s: number) => (s < 0.1 ? `${fmt(s * 1000, 1)} ms` : `${fmt(s, 2)} s`);
const fmtJ = (e: number) => (!Number.isFinite(e) || e <= 0 ? "—" : e >= 1 ? `${fmt(e, 2)} J` : e >= 1e-3 ? `${fmt(e * 1e3, 2)} mJ` : e >= 1e-6 ? `${fmt(e * 1e6, 2)} µJ` : `${fmt(e * 1e9, 1)} nJ`);
const fmtPa = (p: number) => (p >= 1 ? `${fmt(p, 1)} Pa` : p >= 0.01 ? `${fmt(p * 1000, 0)} mPa` : `${fmt(p * 1000, 2)} mPa`);
const db = (x: number) => 20 * Math.log10(Math.max(1e-12, x));
const fmtDb = (v: number) => `${v > 0.05 ? "+" : v < -0.05 ? "−" : ""}${fmt(Math.abs(v), 1)} dB`;
const fmtT60 = (t: number) => (!Number.isFinite(t) ? (t > 0 ? "> durée" : "—") : fmtS(t));
const ORD = ["", "1er", "2e", "3e", "4e", "5e", "6e", "7e", "8e"];

// ------------------------------------------------------------------ rendu asynchrone (par tranches)

function renderAsync(sim: M.Sim, dur: number, stale: () => boolean): Promise<M.Render | null> {
  return new Promise((res) => {
    const gen = M.renderGen(sim, dur, 960);
    const tick = () => {
      if (stale()) { res(null); return; }
      const t0 = performance.now();
      let r = gen.next();
      while (!r.done && performance.now() - t0 < 10) r = gen.next();
      if (r.done) res(r.value); else setTimeout(tick, 0);
    };
    setTimeout(tick, 0);
  });
}

// ------------------------------------------------------------------ analyse d'un rendu

type Analysis = { amp: number; amp2: number; f0: number; fpk: number; t60: number; Ein: number; E0: number; tMeas: number };
function isSustained(id: SceneId, P: AnyP): boolean {
  const r = roles(id, P as never);
  return r.apport === "entretenu" || r.apport === "commande";
}
function analyse(id: SceneId, P: AnyP, R: M.Render): Analysis {
  let amp = R.vibPk, amp2 = R.vib2Pk;
  if (id === "corde" || id === "table" || id === "membrane" || id === "lame" || id === "air") {
    const s = makeSim(id, P as never); amp = 0; amp2 = 0;
    for (const sn of R.snaps) { s.restore(sn); const [a, b] = extent(id, s); if (a > amp) amp = a; if (b > amp2) amp2 = b; }
  }
  const sus = isSustained(id, P);
  const dEnd = Number.isNaN(R.driveEnd) ? 0 : R.driveEnd;
  const tMeas = sus ? Math.max(0.05, Math.min(dEnd * 0.55, dEnd - 0.2)) : 0.06;
  const i0 = Math.floor(tMeas * R.fs);
  const inharm = id === "membrane" || id === "lame" || id === "bulle" || id === "souffle" || id === "hp";
  const f0 = inharm ? 0 : M.measureF0(R.p, i0, 8192, 30, 5000);
  const fpk = M.peakFreq(R.p, i0, 16384, 25, 16000);
  const E = Number.isFinite(R.E[0]!) && R.Emax > 0 ? R.E : M.blockPower(R.p, R.blk);
  const bStart = sus || !Number.isNaN(R.driveEnd) ? Math.ceil((dEnd * R.fs) / R.blk) + 2 : 1;
  const t60 = M.t60FromBlocks(E, Math.min(E.length - 2, bStart), R.blk / R.fs);
  return { amp: amp || 1e-12, amp2: amp2 || 1e-12, f0, fpk, t60, Ein: R.Win[R.Win.length - 1] ?? 0, E0: Number.isFinite(R.E[0]!) ? R.E[0]! : NaN, tMeas };
}

type Res = { key: string; id: SceneId; P: AnyP; R: M.Render; an: Analysis };
/** Instant de départ de l'animation : 0 pour un apport bref ou initial ; pour un apport entretenu, le régime établi
 *  (la mise en route se revoit en ramenant la frise au début). */
function startT(r: Res): number { return isSustained(r.id, r.P) ? r.an.tMeas : 0; }
function seekIn(A: { sim: M.Sim; pos: number }, res: Res, pos: number) {
  const R = res.R, target = clamp(Math.floor(pos), 0, R.n - 1);
  A.pos = target;
  if (target < A.sim.n || target - A.sim.n > 6000) { const k = Math.min(R.snaps.length - 1, Math.floor(target / R.snapEvery)); A.sim.restore(R.snaps[k]!); }
  while (A.sim.n < target) A.sim.step();
}

// ------------------------------------------------------------------ mesures affichées et équivalent textuel

type Readout = { label: string; value: string; tone?: "phos" | "gold" | "warn" };
function readouts(res: Res, comp: CompRes | null): Readout[] {
  const { id, an, R } = res, P = res.P as never;
  switch (id) {
    case "corde": case "table": {
      const s = P as M.StringP, sm = M.stringModes(s);
      const t60f = 6.91 / sm.sig[0]!;
      const out: Readout[] = [
        { label: "f₁ = (1/2L)√(T/µ)", value: fmtHz(sm.f1) },
        { label: "Mesurée sur le son", value: an.f0 > 0 ? fmtHz(an.f0) : "—", tone: "phos" },
      ];
      if (id === "table") {
        out.push({ label: "T60 du fondamental", value: fmtT60(t60f) });
        out.push({ label: s.table ? "Gain de la table" : "Sans la table", value: comp && comp.pk > 0 ? fmtDb(db(R.pk / comp.pk)) : "calcul…", tone: "gold" });
      } else {
        out.push({ label: "T60 du fondamental", value: fmtT60(t60f) });
        out.push({ label: s.gesture === "pincer" ? "Énergie de départ" : "Énergie fournie", value: fmtJ(s.gesture === "pincer" ? an.E0 : an.Ein), tone: "gold" });
      }
      return out;
    }
    case "membrane": {
      const m = M.membraneModes(P as M.MembraneP, 99999, 3);
      return [
        { label: "f₀₁ = 2,405·c/(2πa)", value: fmtHz(m[0]!.f) },
        { label: "Rapport f₁₁ / f₀₁", value: fmt(m[1]!.ratio, 3), tone: "gold" },
        { label: "Pic le plus fort", value: an.fpk > 0 ? fmtHz(an.fpk) : "—", tone: "phos" },
        { label: "Énergie fournie", value: fmtJ(an.Ein) },
      ];
    }
    case "lame": {
      const b = P as M.BarP;
      if (b.kind === "cloche") return [
        { label: "Nominale (note)", value: fmtHz(b.bellF) },
        { label: "Bourdon (0,5 × prime)", value: fmtHz(b.bellF / 4) },
        { label: "Pic le plus fort", value: an.fpk > 0 ? fmtHz(an.fpk) : "—", tone: "phos" },
        { label: "Durée (T60)", value: fmtT60(an.t60) },
      ];
      const s = new M.BarSim(b);
      return [
        { label: "f₁ (poutre libre)", value: fmtHz(s.f[0]!) },
        { label: "Rapport f₂ / f₁", value: fmt(s.f[1]! / s.f[0]!, 3), tone: "gold" },
        { label: "Pic le plus fort", value: an.fpk > 0 ? fmtHz(an.fpk) : "—", tone: "phos" },
        { label: "Énergie fournie", value: fmtJ(an.Ein) },
      ];
    }
    case "air": {
      const a = P as M.PipeP, fi = M.pipeIdeal(a), reg = an.f0 > 0 ? Math.round(an.f0 / fi) : 0;
      return [
        { label: "Mesurée sur le son", value: an.f0 > 0 ? fmtHz(an.f0) : "pas d'oscillation", tone: "phos" },
        { label: a.ex === "jet" ? "Tuyau idéal c/2L_eff" : "Tuyau idéal c/4L_eff", value: fmtHz(fi) },
        { label: "Régime", value: reg > 0 ? (a.ex === "anche" ? (reg <= 1 ? "fondamental" : `${ORD[reg] ?? reg} harm.`) : `${ORD[reg] ?? reg} registre`) : "silence", tone: reg === 1 ? "gold" : reg > 1 ? "warn" : undefined },
        a.ex === "jet"
          ? { label: "Retard du jet / période", value: fmt(JET_DELAY(a) * fi, 2) }
          : { label: "γ = P_bouche / p_M", value: fmt(a.Pm / M.REED.pM, 2) },
      ].filter(Boolean) as Readout[];
    }
    case "bouteille": {
      const h = M.helmholtz(P as M.BottleP);
      return [
        { label: "f = (c/2π)√(S/VL_eff)", value: fmtHz(h.f) },
        { label: "Mesurée sur le son", value: an.f0 > 0 ? fmtHz(an.f0) : "pas d'oscillation", tone: "phos" },
        { label: "Volume d'air", value: `${fmt(h.V * 1000, 2)} L` },
        { label: "k·ℓ (validité < 0,5)", value: fmt(h.kl, 2), tone: h.kl < 0.5 ? "gold" : "warn" },
      ];
    }
    case "voix": {
      const v = P as M.VoiceP, vw = vowelById(v.vowel);
      return [
        { label: "Source", value: v.src === "voisee" ? `f₀ = ${fmtHz(v.f0)}` : "souffle, sans f₀" },
        { label: "Mesurée sur le son", value: an.f0 > 0 && v.src === "voisee" ? fmtHz(an.f0) : "—", tone: "phos" },
        { label: "Formant F1", value: fmtHz(vw.F[0]), tone: "gold" },
        { label: "Formant F2", value: fmtHz(vw.F[1]), tone: "gold" },
      ];
    }
    case "hp": {
      const s = P as M.SpeakerP, x = R.vibPk;
      return [
        { label: "Résonance f_s", value: fmtHz(M.lsFs()) },
        { label: "Excursion crête", value: `${fmt(x * 1000, 2)} mm`, tone: x > M.LS.Xmax ? "warn" : "phos" },
        { label: "Pression crête (1 m)", value: fmtPa(R.pk) },
        s.sig === "sinus"
          ? { label: "Réponse (réf. 1 kHz)", value: fmtDb(db(M.lsResponse(s.f) / M.lsResponse(1000))), tone: "gold" }
          : { label: "Énergie électrique", value: fmtJ(an.Ein), tone: "gold" },
      ];
    }
    case "souffle": {
      const f = P as M.FlowP;
      return [
        { label: "Pic St·U/d (représ.)", value: fmtHz(M.flowPeak(f.U)) },
        { label: "Niveau ∝ U⁴", value: fmtDb(80 * Math.log10(f.U / M.FLOW0.U)) },
        { label: "Composante tonale", value: f.mode === "sifflement" && f.U > M.FLOW.Uth ? `oui, ${fmtHz(an.fpk)}` : f.mode === "sifflement" ? "sous le seuil" : "non", tone: "phos" },
        { label: "Seuil du sifflement", value: `${fmt(M.FLOW.Uth, 0)} m/s` },
      ];
    }
    default: {
      const b = P as M.PopP;
      if (b.mode === "impulsion") return [
        { label: "Durée de la poussée", value: fmtS(b.tau) },
        { label: "Pression crête (1 m)", value: fmtPa(R.pk), tone: "phos" },
        { label: "Bande ≈ 1/τ", value: fmtHz(1 / b.tau), tone: "gold" },
        { label: "Oscillation propre", value: "aucune" },
      ];
      const mn = M.minnaert(b.R0);
      return [
        { label: "Minnaert (1/2πR₀)√(3γP₀/ρ)", value: fmtHz(mn.f) },
        { label: "Mesurée sur le son", value: an.fpk > 0 ? fmtHz(an.fpk) : "—", tone: "phos" },
        { label: "Amortissement δ", value: fmt(mn.delta, 3), tone: "gold" },
        { label: "Durée (T60)", value: fmtT60(an.t60) },
      ];
    }
  }
}
function observation(res: Res, comp: CompRes | null): string {
  const { id, an, R } = res, P = res.P as never;
  const q = quantities(id, P);
  const lvl = `Pression crête au récepteur : ${q.pArb ? `${fmt(R.pk / (P_REF[refKey(id, P)] ?? R.pk), 2)} × le réglage de départ (unités arbitraires)` : fmtPa(R.pk)}.`;
  switch (id) {
    case "corde": case "table": {
      const s = P as M.StringP, sm = M.stringModes(s);
      const miss: number[] = []; for (let n = 1; n <= Math.min(16, sm.N); n++) if (Math.abs(Math.sin(n * Math.PI * s.xe)) < 0.02) miss.push(n);
      const g = s.gesture === "pincer" ? `Corde pincée à ${fmt(s.xe * 100, 0)} % de sa longueur : l'énergie (${fmtJ(an.E0)}) est donnée d'un coup, puis la corde oscille librement.`
        : s.gesture === "frapper" ? `Corde frappée à ${fmt(s.xe * 100, 0)} % : le marteau lui transmet ${fmtJ(an.Ein)} en ${fmt(s.tc * 1000, 1)} ms.`
          : `Corde frottée à ${fmt(s.xe * 100, 0)} % : l'archet fournit ${fmtJ(an.Ein)} en ${fmt(s.D, 1)} s ; après son départ, la vibration décroît librement.`;
      const f = `Fondamental calculé ${fmtHz(sm.f1)}, mesuré sur le son ${an.f0 > 0 ? fmtHz(an.f0) : "—"}.`;
      const m = miss.length ? `Modes absents (nœud au point d'attaque) : n = ${miss.slice(0, 5).join(", ")}.` : "Aucun des 16 premiers modes n'a de nœud au point d'attaque.";
      const t = s.table ? (comp && comp.pk > 0 ? `Avec la table, le son reçu est ${fmtDb(db(R.pk / comp.pk))} plus fort que sans, et la corde s'éteint plus vite (T60 ${fmtT60(6.91 / sm.sig[0]!)} au lieu de ${fmtT60(comp.t60f)}).` : "La table rayonne l'essentiel du son.")
        : (comp && comp.pk > 0 ? `Sans la table, le son reçu est ${fmtDb(db(R.pk / comp.pk))} par rapport au montage avec table ; la corde vibre plus longtemps (T60 ${fmtT60(6.91 / sm.sig[0]!)}).` : "Sans table, la corde seule rayonne très peu.");
      return `${g} ${f} ${id === "table" ? t : m} ${lvl}`;
    }
    case "membrane": {
      const m = M.membraneModes(P as M.MembraneP, 99999, 6), b = P as M.MembraneP;
      const where = b.r0 < 0.03 ? "au centre : seuls les modes symétriques (m = 0) sont excités" : `à ${fmt(b.r0 * 100, 0)} % du rayon : des modes à diamètres nodaux (m ≥ 1) s'ajoutent`;
      return `Frappe ${where}. Fréquences en rapport à f₀₁ = ${fmtHz(m[0]!.f)} : ${m.slice(1, 5).map((x) => fmt(x.ratio, 2)).join(" ; ")} — non harmoniques, et identiques quelle que soit la tension. Pic le plus fort : ${fmtHz(an.fpk)}. Énergie transmise : ${fmtJ(an.Ein)}. ${lvl}`;
    }
    case "lame": {
      const b = P as M.BarP;
      if (b.kind === "cloche") return `Cloche de nominale ${fmtHz(b.bellF)} : partiels aux rapports 0,5 ; 1 ; 1,2 ; 1,5 ; 2 ; 2,5 ; 3 ; 4 de la prime (${fmtHz(b.bellF / 2)}). La tierce mineure (1,2) donne sa couleur au son. Les partiels aigus s'éteignent d'abord, le bourdon dure le plus. ${lvl}`;
      const s = new M.BarSim(b);
      return `Lame frappée à ${fmt(b.xe * 100, 0)} % de sa longueur. Modes à ${s.f.slice(0, 4).map((f) => fmtHz(f)).join(", ")} : rapports 1 ; ${s.f.slice(1, 4).map((f) => fmt(f / s.f[0]!, 2)).join(" ; ")}, pas la série 1, 2, 3 d'une corde.${Math.abs(b.xe - 0.5) < 0.01 ? " Au milieu, les modes antisymétriques (2, 4…) ne sont pas excités." : ""} Pic le plus fort : ${fmtHz(an.fpk)}. ${lvl}`;
    }
    case "air": {
      const a = P as M.PipeP, fi = M.pipeIdeal(a);
      const reg = an.f0 > 0 ? Math.round(an.f0 / fi) : 0;
      const hole = a.hole ? ` Trou ouvert à ${fmt(a.xh * 100, 0)} % : ${fmtHz(an.f0)} mesurés, contre ${fmtHz(M.pipeIdeal(a, a.L * a.xh))} si le tuyau était coupé net au trou.` : "";
      const st = an.f0 > 0 ? `Le tuyau oscille à ${fmtHz(an.f0)} (${reg <= 1 ? "régime fondamental" : `${ORD[reg] ?? reg} ${a.ex === "jet" ? "registre" : "harmonique"}`}), près de ${fmtHz(fi)} prévus pour un tuyau idéal ${a.ex === "jet" ? "ouvert aux deux bouts" : "fermé par l'anche"}.` : `Pas d'oscillation : ${a.ex === "jet" ? "le jet n'est pas dans la bonne plage de vitesse pour ce tuyau" : "la pression de bouche est sous le seuil"}.`;
      return `${st}${hole} Après l'arrêt du souffle (${fmt(a.D, 1)} s), l'énergie acoustique du tuyau décroît en ${fmtT60(an.t60)} (T60). ${lvl}`;
    }
    case "bouteille": {
      const b = P as M.BottleP, h = M.helmholtz(b);
      return `${b.mode === "souffler" ? "Bouteille soufflée" : "Bouteille tapotée"} : ${fmt(h.V * 1000, 2)} L d'air, col de ${fmt(b.Ln * 100, 1)} cm et ${fmt(b.r * 200, 1)} cm de diamètre. Formule de Helmholtz : ${fmtHz(h.f)} ; mesuré : ${an.f0 > 0 ? fmtHz(an.f0) : "pas d'oscillation"}. ${h.kl < 0.5 ? "Les dimensions restent petites devant la longueur d'onde (kℓ < 0,5) : le modèle concentré s'applique." : "Attention : kℓ dépasse 0,5, le modèle concentré devient approximatif."} ${lvl}`;
    }
    case "voix": {
      const v = P as M.VoiceP, vw = vowelById(v.vowel);
      return v.src === "voisee" ? `Voyelle [${vw.ipa.replace(/[[\]]/g, "")}] voisée : la source donne des harmoniques de ${fmtHz(v.f0)} ; le conduit renforce ceux proches de F1 = ${fmtHz(vw.F[0])} et F2 = ${fmtHz(vw.F[1])}. Changer f₀ déplace les harmoniques, pas les formants. ${lvl}`
        : `Voyelle [${vw.ipa.replace(/[[\]]/g, "")}] chuchotée : aucune vibration périodique, un souffle filtré par le même conduit. Les formants restent (F1 = ${fmtHz(vw.F[0])}, F2 = ${fmtHz(vw.F[1])}), mais il n'y a plus de hauteur. ${lvl}`;
    }
    case "hp": {
      const s = P as M.SpeakerP;
      const sat = R.vibPk > M.LS.Xmax ? ` L'excursion (${fmt(R.vibPk * 1000, 1)} mm) dépasse la course linéaire (${fmt(M.LS.Xmax * 1000, 0)} mm) : la force et la suspension ne sont plus proportionnelles, des harmoniques apparaissent.` : "";
      const sig = s.sig === "sinus" ? `Sinus de ${fmtHz(s.f)} à ${fmt(s.V, 1)} V : réponse ${fmtDb(db(M.lsResponse(s.f) / M.lsResponse(1000)))} par rapport à 1 kHz.` : s.sig === "impulsion" ? "Impulsion électrique de 0,4 ms : la membrane répond par une oscillation amortie autour de sa résonance, plus longue que la commande." : "Signal à trois composantes (55, 220 et 1 760 Hz) : la composante grave demande de loin le plus grand déplacement.";
      return `${sig} Excursion crête ${fmt(R.vibPk * 1000, 2)} mm, pression crête à 1 m ${fmtPa(R.pk)}.${sat} Énergie électrique fournie : ${fmtJ(an.Ein)} ; presque tout part en chaleur dans la bobine.`;
    }
    case "souffle": {
      const f = P as M.FlowP;
      return f.mode === "souffle" ? `Écoulement libre à ${fmt(f.U, 0)} m/s : un bruit large bande, sans hauteur ; son maximum suit St·U/d ≈ ${fmtHz(M.flowPeak(f.U))} et son niveau croît comme U⁴ (représentation, pas une simulation de turbulence). ${lvl}`
        : `Écoulement près d'une cavité accordée à ${fmtHz(f.fr)} : ${f.U > M.FLOW.Uth ? `au-delà du seuil (${fmt(M.FLOW.Uth, 0)} m/s), l'oscillation s'entretient et une raie apparaît à ${fmtHz(an.fpk)}` : "sous le seuil, le bruit est seulement coloré par la cavité"}. ${lvl}`;
    }
    default: {
      const b = P as M.PopP;
      if (b.mode === "impulsion") return `Variation de volume de ${fmt(b.dV * 1e6, 1)} cm³ en ${fmtS(b.tau)} : une impulsion de ${fmtPa(R.pk)} à 1 m, sans oscillation ensuite, et sans note ; son spectre s'étale jusque vers 1/τ ≈ ${fmtHz(1 / b.tau)}.`;
      const mn = M.minnaert(b.R0);
      return `Bulle de ${fmt(b.R0 * 2000, 1)} mm de diamètre : la formule de Minnaert donne ${fmtHz(mn.f)}, le son calculé ${fmtHz(an.fpk)}. Amortissement δ ≈ ${fmt(mn.delta, 3)} : le « plic » s'éteint en ${fmtT60(an.t60)}. Pression dans l'eau à 1 m : ${fmtPa(R.pk)}.`;
    }
  }
}
/** Fréquences de modèle marquées sur le spectre. */
function markers(id: SceneId, P: AnyP): { f: number; l: string }[] {
  const p = P as never;
  switch (id) {
    case "corde": case "table": { const sm = M.stringModes(p); return sm.f.slice(0, 16).map((f, i) => ({ f, l: i < 6 ? `${i + 1}` : "" })); }
    case "membrane": return M.membraneModes(p, 99999, 12).map((m, i) => ({ f: m.f, l: i < 5 ? `(${m.m},${m.n})` : "" }));
    case "lame": { const b = P as M.BarP; if (b.kind === "cloche") return M.BELL.map((x) => ({ f: (b.bellF / 2) * x.r, l: fmt(x.r, 1) })); const s = new M.BarSim(b); return s.f.map((f, i) => ({ f, l: i < 4 ? `${i + 1}` : "" })); }
    case "air": { const a = P as M.PipeP, fi = M.pipeIdeal(a); return Array.from({ length: 12 }, (_, i) => ({ f: a.ex === "jet" ? fi * (i + 1) : fi * (2 * i + 1), l: i < 4 ? String(a.ex === "jet" ? i + 1 : 2 * i + 1) : "" })); }
    case "bouteille": return [{ f: M.helmholtz(p).f, l: "f_H" }];
    case "voix": { const v = vowelById((P as M.VoiceP).vowel); return v.F.slice(0, 3).map((f, i) => ({ f, l: `F${i + 1}` })); }
    case "hp": return [{ f: M.lsFs(), l: "f_s" }];
    case "souffle": { const f = P as M.FlowP; return f.mode === "sifflement" ? [{ f: f.fr, l: "cavité" }] : [{ f: M.flowPeak(f.U), l: "St·U/d" }]; }
    default: { const b = P as M.PopP; return b.mode === "bulle" ? [{ f: M.minnaert(b.R0).f, l: "Minnaert" }] : [{ f: 1 / b.tau, l: "1/τ" }]; }
  }
}
function limitsText(id: SceneId, P: AnyP): string {
  switch (id) {
    case "corde": case "table": return "Corde idéale (souple, sans raideur), calculée mode par mode par un schéma aux différences centrées. Pertes internes : loi empirique. Table : dix modes schématiques (fréquences, masses, facteurs de qualité d'une guitare en ordre de grandeur), couplée faiblement par l'admittance au chevalet, qui ajoute des pertes et décale un peu les fréquences. Archet : frottement d'adhérence et de glissement (μs = 0,8, μd = 0,3) avec la règle d'hystérésis de McIntyre et Woodhouse. Frappe : force imposée en un point, sans modèle du feutre ; une frappe étendue répartirait la force et changerait les poids des modes.";
    case "membrane": return "Membrane idéale uniforme fixée au bord, dans le vide : modes de Bessel exacts, amortissement empirique croissant avec la fréquence. Une vraie timbale est accordée par la charge de l'air et du fût, que ce modèle ignore. Rayonnement : intégrale de Rayleigh (peau supposée dans un écran infini), récepteur à 1 m et 45°.";
    case "lame": return (P as M.BarP).kind === "cloche" ? "Cloche : rapports des partiels d'une cloche d'église bien accordée (Rossing) ; amplitudes et durées choisies pour l'écoute, niveau en unités arbitraires. La forme de la bordure montre seulement le nombre de diamètres nodaux de chaque partiel." : "Lame d'aluminium uniforme (théorie des poutres d'Euler-Bernoulli, extrémités libres) : une lame de xylophone réelle est creusée en dessous pour accorder ses partiels. Rayonnement : dipôles compacts le long de la lame, sans tube résonateur.";
    case "air": return (P as M.PipeP).ex === "jet" ? "Guide d'onde (tuyau cylindrique ouvert aux deux bouts, pertes réunies dans un filtre aux extrémités) et jet simplifié : déviation proportionnelle au déplacement acoustique, retard de convection τ = W/(0,35 U_j), profil en tanh, source de pression dipolaire. Gains choisis pour que l'oscillation démarre : ce modèle montre les régimes, il ne prédit pas le seuil d'une vraie flûte. Trou : masse acoustique en dérivation, sans pertes." : "Guide d'onde et anche sans masse (débit de Bernoulli, fermeture à p_M = 6 kPa, ζ = 0,32). Pas de résonance propre de l'anche, ni d'effets de lèvre. Trou : masse acoustique en dérivation, sans pertes.";
    case "bouteille": return "Oscillateur concentré de Helmholtz : valable si les dimensions restent petites devant la longueur d'onde. Correction de col : 0,85 r à l'intérieur + 0,61 r à l'extérieur. Pertes visqueuses : facteur de qualité 40 (estimation). Souffle : jet simplifié qui entretient l'oscillation au-delà d'un seuil ; turbulence représentée par un bruit filtré.";
    case "voix": return "Modèle source-filtre de S41 : impulsion glottique de Rosenberg (avec micro-variations) ou souffle, puis cinq formants de Klatt. La source est imposée : le mécanisme d'oscillation des plis vocaux n'est pas calculé. Niveau en unités arbitraires. Le dessin du conduit est un schéma.";
    case "hp": return "Modèle électromécanique de Thiele et Small (haut-parleur de 13 cm, écran infini) avec deux non-linéarités : facteur de force Bl et raideur qui varient avec le déplacement. Non modélisés : fractionnement de la membrane et directivité au-dessus de 1 à 2 kHz, échauffement de la bobine, boîte.";
    case "souffle": return "Représentation, pas une simulation d'écoulement : bruit filtré dont le maximum suit une loi de Strouhal (St = 0,25, d = 3 mm) et dont le niveau suit U⁴ (Lighthill). Le sifflement est un oscillateur auto-entretenu générique (van der Pol) ; les tourbillons dessinés sont décoratifs.";
    default: return (P as M.PopP).mode === "bulle" ? "Bulle sphérique d'air dans l'eau, petites oscillations, loin de la surface (une surface proche ajoute une source image et change la fréquence), tension de surface négligée. Amortissement : rayonnement et viscosité calculés, thermique fixé à 0,03 (ordre de grandeur). Le son est la pression dans l'eau, comme à l'hydrophone." : "Variation de volume imposée (cosinus surélevé) : un monopôle compact dans l'air libre. Ce n'est pas une onde de choc : l'amplitude reste acoustique.";
  }
}

// ------------------------------------------------------------------ comparaisons A/B

type CmpItem = { label: string; id: SceneId; P: AnyP };
type Cmp = { key: string; title: string; kicker: string; constant: string; varies: string; items: CmpItem[] };
const STRIKE = { Fp: 4, tc: 0.001 };
function comparisons(sub: "corde" | "membrane" | "bouteille"): Cmp[] {
  const cord = { ...DEFAULTS.corde, xe: 0.12, D: 1.6 };
  const param: Cmp = sub === "corde"
    ? { key: "param", title: "Même famille, paramètre différent", kicker: "4 · Paramètre", constant: "Corde (tension, masse), table, pincement à 20 %.", varies: "La longueur : 0,65 m puis 0,40 m.", items: [{ label: "L = 0,65 m", id: "corde", P: { ...DEFAULTS.corde } }, { label: "L = 0,40 m", id: "corde", P: { ...DEFAULTS.corde, L: 0.4 } }] }
    : sub === "membrane"
      ? { key: "param", title: "Même famille, paramètre différent", kicker: "4 · Paramètre", constant: "Peau (rayon, masse), frappe à 55 % du rayon.", varies: "La tension : 3 000 puis 6 000 N/m. Les rapports entre modes ne changent pas.", items: [{ label: "T = 3 000 N/m", id: "membrane", P: { ...DEFAULTS.membrane } }, { label: "T = 6 000 N/m", id: "membrane", P: { ...DEFAULTS.membrane, T: 6000 } }] }
      : { key: "param", title: "Même famille, paramètre différent", kicker: "4 · Paramètre", constant: "Col (diamètre 1,9 cm, longueur 8 cm), même tapotement.", varies: "Le volume d'air : 0,75 L puis 0,1875 L (quatre fois moins).", items: [{ label: "V = 0,75 L", id: "bouteille", P: { ...DEFAULTS.bouteille, mode: "tapoter" } }, { label: "V = 0,19 L", id: "bouteille", P: { ...DEFAULTS.bouteille, mode: "tapoter", V: 0.1875e-3 } }] };
  return [
    { key: "geste", title: "Même système, excitation différente", kicker: "1 · Geste", constant: "La corde (0,65 m, 73 N, 2 g/m), la table, le point d'attaque à 12 % de L.", varies: "Le geste : pincement de 2 mm, frappe de 2 N pendant 1 ms, archet pendant 1,6 s.", items: [
      { label: "Pincée", id: "corde", P: { ...cord, gesture: "pincer" } }, { label: "Frappée", id: "corde", P: { ...cord, gesture: "frapper" } }, { label: "Frottée", id: "corde", P: { ...cord, gesture: "frotter" } }] },
    { key: "systeme", title: "Même geste, système différent", kicker: "2 · Système", constant: "La force imposée : une demi-sinusoïde de 4 N de crête pendant 1 ms. L'énergie transmise, elle, dépend de l'objet : elle est calculée.", varies: "L'objet frappé : corde sur table (à 12 %), membrane (à 55 % du rayon), lame (au milieu).", items: [
      { label: "Corde", id: "corde", P: { ...cord, gesture: "frapper", Fp: STRIKE.Fp, tc: STRIKE.tc } }, { label: "Membrane", id: "membrane", P: { ...DEFAULTS.membrane, Fp: STRIKE.Fp, tc: STRIKE.tc } }, { label: "Lame", id: "lame", P: { ...DEFAULTS.lame, Fp: STRIKE.Fp, tc: STRIKE.tc } }] },
    { key: "table", title: "Même source, rayonnement différent", kicker: "3 · Rayonnement", constant: "La corde et le pincement (2 mm à 20 % de L) : même énergie de départ.", varies: "Le couplage : corde montée sur une table, ou corde seule entre deux appuis rigides.", items: [
      { label: "Avec table", id: "table", P: { ...DEFAULTS.table, table: true } }, { label: "Corde seule", id: "table", P: { ...DEFAULTS.table, table: false } }] },
    param,
  ];
}
type CmpRow = { R: M.Render; an: Analysis; item: CmpItem };
type CompRes = { key: string; pk: number; t60f: number };
const CMP_COL = [C.goldB, C.phos, C.parch];

// ------------------------------------------------------------------ défis

type DefiState = { status: "idle" | "ok" | "partial" | "no"; msg: string; pick?: number; base?: Record<string, number> };
const DEFIS = [
  { k: "timbre", title: "Change le timbre de la corde sans changer sa longueur ni sa tension.", corr: "Déplacer le point d'attaque change la répartition de l'énergie entre les modes : un mode qui a un nœud au point d'attaque n'est pas excité (dans l'idéalisation d'une excitation ponctuelle). Les fréquences propres, elles, ne dépendent que de L, T et µ : dans ce modèle linéaire, elles ne bougent pas." },
  { k: "durer", title: "Fais durer le son sans lui fournir d'énergie après le départ.", corr: "Il faut réduire les pertes : pertes internes plus faibles, ou moins d'énergie cédée à la table (au prix d'un son plus faible). La décroissance s'allonge, mais elle ne disparaît pas : dans un système qui dissipe, l'énergie initiale finit toujours rayonnée ou changée en chaleur." },
  { k: "aigu", title: "Obtiens une note plus aiguë avec la bouteille.", corr: "À col inchangé, f = (c/2π)√(S/(V L_eff)) : réduire le volume d'air (en ajoutant de l'eau) fait monter la fréquence, comme 1/√V. Quatre fois moins d'air donne l'octave au-dessus. Élargir ou raccourcir le col la fait monter aussi, mais la consigne demandait de le garder." },
  { k: "energie", title: "Où est l'énergie quand on arrête de souffler ?", q: ["Elle disparaît au moment où le souffle s'arrête.", "Elle reste un moment dans l'oscillation de l'air du tuyau, qui la perd ensuite par rayonnement et par frottements.", "Elle repart vers les poumons par l'embouchure."], ok: 1, corr: "À l'arrêt du souffle, l'air du tuyau oscille encore : il contient une énergie acoustique, que la courbe d'énergie montre décroître en quelques dixièmes de seconde. Elle quitte le système par les ouvertures (le son que l'on entend encore) et par les frottements sur les parois (chaleur)." },
  { k: "table", title: "Retire la table : la corde cesse-t-elle de vibrer ?", q: ["Oui : sans table, rien ne vibre.", "Non : la corde vibre toujours, et même plus longtemps, mais le son reçu est beaucoup plus faible.", "Non, et le son reçu est identique."], ok: 1, corr: "Le mouvement de la corde et le son reçu sont deux grandeurs différentes. Sans table, la corde garde son énergie plus longtemps (moins de fuite par le chevalet), mais elle pousse très peu d'air : un fil de moins d'un millimètre. La table ne crée pas d'énergie ; elle transfère mieux celle de la corde vers l'air." },
] as const;

// ================================================================== composant

export default function S57Fabriquer(_: VizProps) {
  const [scene, setScene] = useState<SceneId>("corde");
  const [params, setParams] = useState<Params>(() => JSON.parse(JSON.stringify(DEFAULTS)) as Params);
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const [comp, setComp] = useState<CompRes | null>(null);
  const [listen, setListen] = useState<Listen>("commun");
  const [volume, setVolume] = useState(0.7);
  const [speed, setSpeed] = useState<Speed>("fort");
  const [paused, setPaused] = useState(() => prefersReducedMotion());
  const [sound, setSound] = useState(true);
  const [capDb, setCapDb] = useState(0);
  const audio = useAudioOwner("S57");
  const sc = useCanvas(), an = useCanvas();
  const chainRef = useRef<HTMLDivElement | null>(null);
  const scrubRef = useRef<HTMLInputElement | null>(null);
  const scrubOut = useRef<HTMLOutputElement | null>(null);

  const P = params[scene] as AnyP;
  const setP = useCallback((patch: Partial<AnyP>) => setParams((ps) => ({ ...ps, [scene]: { ...(ps[scene] as object), ...patch } }) as Params), [scene]);
  const key = `${scene}|${JSON.stringify(P)}`;
  const q = useMemo(() => quantities(scene, P as never), [scene, P]);
  const rl = useMemo(() => roles(scene, P as never), [scene, P]);
  const fch = useMemo(() => fChar(scene, P as never), [scene, P]);
  const slow = Math.max(1, round2(fch / F_VIS[speed]));

  // ------------------------------------------------------------ calcul (rendu hors temps réel)
  const renderSeq = useRef(0);
  const noteCache = useRef(new Map<string, Promise<M.Render | null>>());   // rendus des notes MIDI, réutilisés par l'affichage
  const pendingPlay = useRef(false);
  const cmpSeq = useRef(0);
  useEffect(() => () => { renderSeq.current++; cmpSeq.current++; }, []);   // démontage : calculs en cours abandonnés
  useEffect(() => {
    const my = ++renderSeq.current;
    setBusy(true);
    const t = setTimeout(async () => {
      const cached = noteCache.current.get(key);
      const R = cached ? await cached : await renderAsync(makeSim(scene, P as never), duration(scene, P as never), () => renderSeq.current !== my);
      if (!R || renderSeq.current !== my) return;
      const a = analyse(scene, P, R);
      setRes({ key, id: scene, P, R, an: a });
      setBusy(false);
      anim.current = null;
      if (pendingPlay.current) { pendingPlay.current = false; playRes({ key, id: scene, P, R, an: a }); }
      // table : calcul du montage opposé pour chiffrer l'écart de niveau
      if (scene === "table" || scene === "corde") {
        const s2 = P as M.StringP;
        if (scene === "table") {
          const alt = { ...s2, table: !s2.table };
          const R2 = await renderAsync(makeSim("table", alt), duration("table", alt), () => renderSeq.current !== my);
          if (R2 && renderSeq.current === my) setComp({ key, pk: R2.pk, t60f: 6.91 / M.stringModes(alt).sig[0]! });
        }
      }
    }, 110);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ son
  const gainNode = useRef<GainNode | null>(null);
  const playing = useRef<{ src: AudioBufferSourceNode; t0: number; dur: number } | null>(null);
  const volRef = useRef(volume); volRef.current = volume;
  useEffect(() => { if (gainNode.current) glide(gainNode.current.gain, volume, 0.03); for (const v of voices.current) glide(v.g.gain, volume * v.k, 0.03); }, [volume]);
  type Voice = { src: AudioBufferSourceNode; g: GainNode; k: number; sus: boolean; note: number };
  const voices = useRef<Voice[]>([]);
  const bendRate = useRef(1);
  const killVoices = useCallback(() => {
    const ac = audioCtx(), t = ac.currentTime;
    for (const v of voices.current) {
      v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.012);
      try { v.src.stop(t + 0.08); } catch { /* déjà arrêté */ }
      setTimeout(() => { try { v.g.disconnect(); } catch { /* */ } }, 160);
    }
    voices.current = [];
  }, []);
  const stopAudio = useCallback(() => {
    killVoices();
    const p = playing.current; playing.current = null;
    const g = gainNode.current; gainNode.current = null;
    if (p && g) {
      const ac = audioCtx(), t = ac.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.012);
      try { p.src.stop(t + 0.08); } catch { /* déjà arrêté */ }
      setTimeout(() => { try { g.disconnect(); } catch { /* */ } }, 160);
    }
  }, []);
  /** Joue un signal : `gain` en unités du modèle → échelle numérique ; fondu de 4 ms aux bords. */
  const playData = useCallback((data: Float32Array, gain: number) => {
    stopAudio();
    const ac = audioCtx();
    const n = data.length, b = ac.createBuffer(1, n, M.FS), d = new Float32Array(n), fade = Math.floor(0.004 * M.FS);
    for (let i = 0; i < n; i++) { let v = data[i]! * gain; if (i < fade) v *= i / fade; if (i > n - fade) v *= (n - i) / fade; d[i] = Number.isFinite(v) ? v : 0; }
    b.copyToChannel(d, 0);
    const src = ac.createBufferSource(); src.buffer = b;
    const g = ac.createGain(); g.gain.value = volRef.current;
    src.connect(g).connect(out()); src.start();
    gainNode.current = g;
    const me = { src, t0: ac.currentTime, dur: n / M.FS };
    playing.current = me;
    src.onended = () => { if (playing.current === me) { playing.current = null; audio.stop(); } };
    audio.start(stopAudio);
  }, [audio, stopAudio]);
  /** Gain d'écoute d'une scène : commun (même référence pour tous les réglages) ou normalisé. */
  const listenRef = useRef(listen); listenRef.current = listen;
  const listenGain = (id: SceneId, Pp: AnyP, R: M.Render): { g: number; cap: number } => {
    if (listenRef.current === "norm") return { g: 0.25 / Math.max(1e-12, R.pk), cap: 0 };
    const ref = P_REF[refKey(id, Pp as never)] ?? R.pk;
    let g = 0.25 / ref, cap = 0;
    if (R.pk * g > 0.4) { const g2 = 0.4 / R.pk; cap = db(g2 / g); g = g2; }
    return { g, cap };
  };
  const playRes = (r: Res) => {
    const { g, cap } = listenGain(r.id, r.P, r.R);
    setCapDb(cap);
    playData(r.R.p, g);
  };

  // ------------------------------------------------------------ clavier MIDI (instrument : polyphonie, vélocité = force d'excitation)
  // Chaque touche règle le paramètre qui commande la hauteur de la scène (voir shared/s57-midi.ts), recalcule le modèle
  // pour ce réglage (rendu hors temps réel, mis en cache) et joue le signal calculé : plusieurs touches = plusieurs notes
  // en même temps. La dernière touche est celle que l'affichage suit. Un geste bref (pincement, frappe) résonne jusqu'à
  // sa fin naturelle ; un apport entretenu (souffle, archet, voix, signal) est coupé au relâchement.
  const sceneRef = useRef(scene); sceneRef.current = scene;
  const paramsRef = useRef(params); paramsRef.current = params;
  const midiHeld = useRef<number[]>([]);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);
  useMidi("S57", {
    noteOn: (n, vel) => {
      const id = sceneRef.current;
      const base = paramsRef.current[id] as AnyP;
      const np = notePatch(id, base, midiToHz(n), vel);
      const Pn = { ...(base as object), ...np.patch } as AnyP;
      paramsRef.current = { ...paramsRef.current, [id]: Pn } as Params;
      setParams((ps) => ({ ...ps, [id]: { ...(ps[id] as object), ...np.patch } }) as Params);
      anim.current = null;
      midiHeld.current = [...midiHeld.current.filter((x) => x !== n), n];
      const k = `${id}|${JSON.stringify(Pn)}`;
      let pr = noteCache.current.get(k);
      if (!pr) {
        pr = renderAsync(makeSim(id, Pn as never), duration(id, Pn as never), () => !aliveRef.current);
        noteCache.current.set(k, pr);
        if (noteCache.current.size > 24) noteCache.current.delete(noteCache.current.keys().next().value!);
      }
      const sus = isSustained(id, Pn);
      void pr.then((R) => {
        if (!R) { noteCache.current.delete(k); return; }
        if (!aliveRef.current || (sus && !midiHeld.current.includes(n))) return;   // relâchée avant la fin du calcul
        const ac = audioCtx();
        const { g: gm, cap } = listenGain(id, Pn, R);
        setCapDb(cap);
        const nS = R.p.length, fade = Math.floor(0.004 * M.FS);
        const buf = ac.createBuffer(1, nS, M.FS), d = new Float32Array(nS);
        for (let i = 0; i < nS; i++) { let v = R.p[i]! * gm; if (i < fade) v *= i / fade; if (i > nS - fade) v *= (nS - i) / fade; d[i] = Number.isFinite(v) ? v : 0; }
        buf.copyToChannel(d, 0);
        for (const o of voices.current.filter((v) => v.note === n)) { o.g.gain.setTargetAtTime(0, ac.currentTime, 0.02); try { o.src.stop(ac.currentTime + 0.1); } catch { /* */ } }
        const src = ac.createBufferSource(); src.buffer = buf; src.playbackRate.value = bendRate.current;
        const kk = np.gain, g = ac.createGain(); g.gain.value = volRef.current * kk;
        src.connect(g).connect(out()); src.start();
        const v: Voice = { src, g, k: kk, sus, note: n };
        voices.current.push(v);
        src.onended = () => {
          voices.current = voices.current.filter((x) => x !== v);
          try { g.disconnect(); } catch { /* */ }
          if (!voices.current.length && !playing.current) audio.stop();
        };
        audio.start(stopAudio);
      });
    },
    noteOff: (n) => {
      midiHeld.current = midiHeld.current.filter((x) => x !== n);
      const ac = audioCtx(), t = ac.currentTime;
      for (const v of voices.current.filter((x) => x.note === n && x.sus)) {
        v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.03);
        try { v.src.stop(t + 0.15); } catch { /* */ }
      }
    },
    bend: (st) => { bendRate.current = Math.pow(2, st / 12); for (const v of voices.current) v.src.playbackRate.value = bendRate.current; },
  }, { hint: "Instrument : chaque touche règle la hauteur de la scène (ramenée par octaves dans la plage du réglage) et joue le modèle ; plusieurs touches sonnent ensemble. La vélocité règle la force de l'excitation (pincement, frappe, souffle, tension). Un geste bref résonne jusqu'au bout, un souffle ou un archet s'arrête au relâchement. Pitch bend : ± 2 demi-tons sur les notes qui sonnent.", bendRange: 2 });

  // ------------------------------------------------------------ animation (seconde instance du même modèle)
  const anim = useRef<{ sim: M.Sim; pos: number; key: string } | null>(null);
  const pausedRef = useRef(paused); pausedRef.current = paused;
  const stepOnce = useRef(0);
  const ensureAnim = () => {
    if (!res) return null;
    if (!anim.current || anim.current.key !== res.key) {
      anim.current = { sim: makeSim(res.id, res.P as never), pos: 0, key: res.key };
      const t0 = startT(res);
      if (t0 > 0) seekIn(anim.current, res, t0 * res.R.fs);
    }
    return anim.current;
  };
  const seek = (pos: number) => { const A = ensureAnim(); if (A && res) seekIn(A, res, pos); };
  /** Geste : relance l'animation au début et joue le son (si demandé). */
  const act = (patch?: Partial<AnyP>) => {
    if (patch) { setP(patch); pendingPlay.current = sound; anim.current = null; return; }
    if (res && res.key === key) { seek(startT(res) * res.R.fs); if (sound) playRes(res); }
    else pendingPlay.current = sound;
  };

  // ------------------------------------------------------------ dessin de la scène
  const lastDrv = useRef<boolean | null>(null);
  const specCache = useRef<{ key: string; start: number; db: Float32Array } | null>(null);
  const draw = (_t: number, dt: number) => {
    const A = ensureAnim();
    if (A && res) {
      const R = res.R;
      if (!pausedRef.current) {
        const tgt = A.pos + (dt * M.FS) / slow;
        if (tgt >= R.n - 1) { seek(startT(res) * R.fs); } else { A.pos = tgt; const n = Math.floor(tgt); let guard = 0; while (A.sim.n < n && guard++ < 8000) A.sim.step(); }
      } else if (stepOnce.current > 0) {
        const n = Math.min(R.n - 1, Math.floor(A.pos + stepOnce.current)); stepOnce.current = 0; seek(n);
      }
      const drv = A.sim.driving;
      if (drv !== lastDrv.current && chainRef.current) { chainRef.current.classList.toggle("is-driving", drv); lastDrv.current = drv; }
      if (scrubRef.current && document.activeElement !== scrubRef.current) scrubRef.current.value = String(Math.round((A.pos / R.n) * 1000));
      if (scrubOut.current) scrubOut.current.textContent = fmtS(A.pos / R.fs);
    }
    drawSceneCv(_t);
    drawAnaCv();
  };
  const drawSceneCv = (wall: number) => {
    const g = sc.ctx(); const { w, h } = sc.size; if (!g || w < 10) return;
    g.clearRect(0, 0, w, h);
    const A = anim.current;
    const narrow = w < 560, pad = 12;
    if (!A || !res) {
      g.font = `italic 14px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "center"; g.fillText("Calcul du modèle…", w / 2, h / 2); g.textAlign = "left"; return;
    }
    const t = A.pos / res.R.fs;
    const md = modalOf(A.sim);
    const bandH = md ? Math.max(70, Math.min(150, (h - 60) * 0.24)) : 0;
    const sh = h - 60 - (md ? bandH + 16 : 0);
    const out0 = drawScene(res.id, { g, x: 0, y: 26, w, h: sh, sim: A.sim, P: res.P, t, wall, narrow, R: res.R, amp: res.an.amp, amp2: res.an.amp2, slow, fchar: fch });
    drawTags(g, out0.tags, { x: 0, y: 0, w, h: 26 + sh }, { energie: A.sim.driving, vibration: true, rayonnement: true });
    if (md) modeBars(g, { x: pad, y: 26 + sh + 18, w: w - 2 * pad, h: bandH - 8 }, md, res);
    // en-tête : ralenti et exagération (écrits)
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    const h1 = paused ? `ARRÊT SUR IMAGE · RALENTI × ${fmt(slow, 0)}` : `RALENTI × ${fmt(slow, 0)}`;
    g.fillText(fitText(g, h1, w - 2 * pad), pad, 10);
    if (out0.exag) { g.fillStyle = C.muted; g.fillText(fitText(g, out0.exag, w - 2 * pad), pad, 24); }
    g.font = `12px ${FONT.mono}`; g.textAlign = "right"; g.fillStyle = C.goldB;
    if (!narrow) g.fillText(`t = ${fmtS(t)} du calcul`, w - pad, 10);
    // état de l'apport, en bas
    g.textBaseline = "alphabetic"; g.textAlign = "left";
    const drv = A.sim.driving, st = drv ? (rl.apport === "commande" ? "SIGNAL APPLIQUÉ" : "APPORT D'ÉNERGIE EN COURS") : rl.apport === "initial" ? "PLUS AUCUN APPORT : DÉCROISSANCE LIBRE" : "APPORT ARRÊTÉ : L'ÉNERGIE RESTANTE S'ÉCOULE";
    g.font = `600 10px ${FONT.roman}`;
    const sw = g.measureText(st).width + 20;
    g.fillStyle = drv ? "rgba(243,217,138,.92)" : "rgba(5,8,17,.8)"; g.fillRect(pad, h - 28, Math.min(sw, w - 2 * pad), 18);
    g.strokeStyle = drv ? C.goldB : C.line; g.strokeRect(pad + 0.5, h - 27.5, Math.min(sw, w - 2 * pad) - 1, 17);
    g.fillStyle = drv ? "#1a1206" : C.soft; g.fillText(fitText(g, st, w - 2 * pad - 20), pad + 10, h - 15);
    if (narrow) { g.font = `12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "right"; g.fillText(fmtS(t), w - pad, h - 15); g.textAlign = "left"; }
  };

  // ------------------------------------------------------------ dessin de l'analyse (vibration, pression, spectre, frise)
  const drawAnaCv = () => {
    const g = an.ctx(); const { w, h } = an.size; if (!g || w < 10) return;
    g.clearRect(0, 0, w, h);
    const A = anim.current;
    if (!res || !A) return;
    const R = res.R, t = A.pos / R.fs, narrow = w < 700;
    const pad = 12, gap = 14;
    // disposition
    let boxes: { v: Box; p: Box; s: Box; tl: Box };
    if (!narrow) {
      const topH = h * 0.56, cw = (w - 2 * pad - 2 * gap) / 3;
      boxes = { v: { x: pad, y: 22, w: cw, h: topH - 34 }, p: { x: pad + cw + gap, y: 22, w: cw, h: topH - 34 }, s: { x: pad + 2 * (cw + gap), y: 22, w: cw, h: topH - 34 }, tl: { x: pad, y: topH + 20, w: w - 2 * pad, h: h - topH - 42 } };
    } else {
      const rh = (h - 4 * 34) / 4;
      boxes = { v: { x: pad, y: 22, w: w - 2 * pad, h: rh }, p: { x: pad, y: 22 + rh + 34, w: w - 2 * pad, h: rh }, s: { x: pad, y: 22 + 2 * (rh + 34), w: w - 2 * pad, h: rh }, tl: { x: pad, y: 22 + 3 * (rh + 34), w: w - 2 * pad, h: rh - 8 } };
    }
    const win = res.id === "souffle" ? 0.02 : res.id === "bulle" && (res.P as M.PopP).mode === "impulsion" ? 0.006 : clamp(4 / fch, 0.003, 0.08);
    const t0 = t - win * 0.75;
    // 1) vibration
    title(g, boxes.v, `${q.vib.label}`.toUpperCase(), C.phos);
    trace(g, boxes.v, R.vib, R.fs, t0, win, R.vibPk || 1, C.phos, true);
    if (q.vib2 && R.vib2Pk > 0) trace(g, boxes.v, R.vib2, R.fs, t0, win, R.vib2Pk, C.goldB, false, true);
    valueTag(g, boxes.v, `±${fmtNum(R.vibPk * q.vib.scale)} ${q.vib.unit}${q.vib2 ? `  ·  ${q.vib2.label} ±${fmtNum(R.vib2Pk * q.vib2.scale)} ${q.vib2.unit}` : ""}`);
    // 2) pression
    title(g, boxes.p, q.p.label.toUpperCase(), C.parch);
    trace(g, boxes.p, R.p, R.fs, t0, win, R.pk || 1, C.parch, true);
    valueTag(g, boxes.p, `±${q.pArb ? fmt(R.pk / (P_REF[refKey(res.id, res.P as never)] ?? R.pk), 2) + " × départ" : fmtPa(R.pk)}`);
    // 3) spectre
    const i0 = clamp(Math.floor(t * R.fs) - 4096, 0, Math.max(0, R.n - 8192));
    let sp = specCache.current;
    if (!sp || sp.key !== res.key || Math.abs(sp.start - i0) > 1536) {
      const fr = new Float32Array(8192); fr.set(R.p.subarray(i0, i0 + 8192));
      sp = { key: res.key, start: i0, db: spec(fr) }; specCache.current = sp;
    }
    title(g, boxes.s, "SPECTRE DE LA PRESSION (AUTOUR DE L'INSTANT)", C.gold);
    drawSpectrum(g, boxes.s, sp.db, markers(res.id, res.P), res.id === "voix" ? (res.P as M.VoiceP).vowel : null);
    // 4) frise complète : enveloppe de pression, énergie, apport, curseurs
    title(g, boxes.tl, narrow ? "TOUT LE CALCUL" : "TOUT LE CALCUL : PRESSION REÇUE (ENVELOPPE), ÉNERGIE STOCKÉE (DB), APPORT", C.soft);
    timeline(g, boxes.tl, res, t, playing.current ? audioCtx().currentTime - playing.current.t0 : -1, q, slow);
  };
  useAnimation(draw, true, { fps: 60, visRef: sc.wrapRef });

  // ------------------------------------------------------------ gestes sur la scène
  const onScenePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), narrow = p.w < 560;
    const pad = narrow ? 18 : 34;
    if (scene === "corde" || scene === "table") {
      const xa = pad + 10, xb = p.w - pad - 10, u = clamp((p.x - xa) / (xb - xa), 0.03, 0.97);
      act({ xe: Math.round(u * 100) / 100 } as Partial<AnyP>); return;
    }
    if (scene === "lame" && (P as M.BarP).kind === "lame") {
      const pd = narrow ? 20 : 40, u = clamp((p.x - pd) / (p.w - 2 * pd), 0.02, 0.98);
      act({ xe: Math.round(u * 100) / 100 } as Partial<AnyP>); return;
    }
    if (scene === "membrane") {
      const cx = p.w / 2, R = Math.min(p.w * 0.36, (p.h - 60) * 0.62), cy = 26 + (p.h - 60) * 0.5, ry = R * 0.36;
      const r = Math.hypot((p.x - cx) / R, (p.y - cy) / ry);
      if (r <= 1.05) { act({ r0: Math.round(clamp(r, 0, 0.95) * 100) / 100 } as Partial<AnyP>); return; }
    }
    act();
  };

  // ------------------------------------------------------------ comparaisons A/B
  const [cmpSub, setCmpSub] = useState<"corde" | "membrane" | "bouteille">("bouteille");
  const cmps = useMemo(() => comparisons(cmpSub), [cmpSub]);
  const [cmpKey, setCmpKey] = useState<string>("table");
  const cmp = cmps.find((c) => c.key === cmpKey) ?? cmps[0]!;
  const [cmpRows, setCmpRows] = useState<{ key: string; rows: CmpRow[] } | null>(null);
  const cmpId = `${cmp.key}|${cmpSub}`;
  useEffect(() => {
    const my = ++cmpSeq.current;
    (async () => {
      const rows: CmpRow[] = [];
      for (const it of cmp.items) {
        const R = await renderAsync(makeSim(it.id, it.P as never), duration(it.id, it.P as never), () => cmpSeq.current !== my);
        if (!R) return;
        rows.push({ R, an: analyse(it.id, it.P, R), item: it });
      }
      if (cmpSeq.current === my) setCmpRows({ key: cmpId, rows });
    })();
  }, [cmpId]); // eslint-disable-line react-hooks/exhaustive-deps
  const cmpReady = cmpRows && cmpRows.key === cmpId ? cmpRows.rows : null;
  const cmpCv = useCanvas();
  const cmpGain = (rows: CmpRow[], i: number) => {
    const pkMax = Math.max(...rows.map((r) => r.R.pk));
    return listen === "norm" ? 0.25 / Math.max(1e-12, rows[i]!.R.pk) : 0.25 / Math.max(1e-12, pkMax);
  };
  const playCmp = (i: number | "all") => {
    if (!cmpReady) return;
    if (i === "all") {
      const gapN = Math.floor(0.45 * M.FS), parts = cmpReady.map((r, k) => ({ d: r.R.p, g: cmpGain(cmpReady, k) }));
      const n = parts.reduce((s, x) => s + x.d.length + gapN, 0), d = new Float32Array(n); let o = 0;
      for (const pt of parts) { for (let k = 0; k < pt.d.length; k++) d[o + k] = pt.d[k]! * pt.g; o += pt.d.length + gapN; }
      playData(d, 1); return;
    }
    playData(cmpReady[i]!.R.p, cmpGain(cmpReady, i));
  };
  useEffect(() => {
    const g = cmpCv.ctx(); const { w, h } = cmpCv.size; if (!g || w < 10) return;
    g.clearRect(0, 0, w, h);
    if (!cmpReady) { g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.soft; g.fillText("Calcul des deux (ou trois) cas…", 14, 24); return; }
    const narrow = w < 520, pad = 12;
    const env: Box = narrow ? { x: pad, y: 24, w: w - 2 * pad, h: h * 0.5 - 40 } : { x: pad, y: 24, w: w * 0.56 - pad, h: h - 50 };
    const spb: Box = narrow ? { x: pad, y: h * 0.5 + 18, w: w - 2 * pad, h: h * 0.5 - 44 } : { x: w * 0.56 + 14, y: 24, w: w * 0.44 - pad - 14, h: h - 50 };
    title(g, env, listen === "norm" ? "ENVELOPPES NORMALISÉES (NIVEAUX EFFACÉS)" : "ENVELOPPES À GAIN COMMUN", C.soft);
    title(g, spb, "SPECTRES", C.soft);
    const pkMax = Math.max(...cmpReady.map((r) => r.R.pk)), dMax = Math.max(...cmpReady.map((r) => r.R.n / r.R.fs));
    g.strokeStyle = C.line2; g.strokeRect(env.x + 0.5, env.y + 0.5, env.w - 1, env.h - 1); g.strokeRect(spb.x + 0.5, spb.y + 0.5, spb.w - 1, spb.h - 1);
    cmpReady.forEach((r, k) => {
      const col = CMP_COL[k] ?? C.parch, ref = listen === "norm" ? r.R.pk : pkMax;
      // enveloppe en dB (−60 → 0) pour que les écarts de niveau restent lisibles
      const cols = Math.max(20, Math.floor(env.w));
      g.strokeStyle = col; g.lineWidth = 1.4; g.beginPath(); let started = false;
      for (let c = 0; c < cols; c++) {
        const a = Math.floor((c / cols) * dMax * r.R.fs), b = Math.min(r.R.n, a + Math.ceil((dMax * r.R.fs) / cols));
        if (a >= r.R.n) break;
        let m = 0; for (let i = a; i < b; i++) m = Math.max(m, Math.abs(r.R.p[i]!));
        const dbv = clamp(db(m / ref), -60, 0), yy = env.y + env.h - ((dbv + 60) / 60) * (env.h - 8) - 4;
        const xx = env.x + (c / cols) * env.w;
        if (!started) { g.moveTo(xx, yy); started = true; } else g.lineTo(xx, yy);
      }
      g.stroke();
      const sp0 = spec(r.R.p.subarray(Math.floor(r.an.tMeas * r.R.fs), Math.floor(r.an.tMeas * r.R.fs) + 8192));
      const off = listen === "norm" ? 0 : db(r.R.pk / pkMax);
      drawSpecLine(g, spb, sp0, col, off);
    });
    axisLabels(g, env, "0 dB", "−60 dB", `${fmt(dMax, 1)} s`);
  }, [cmpReady, cmpCv.size, listen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ défis
  const [defis, setDefis] = useState<Record<string, DefiState>>({});
  const setD = (k: string, s: Partial<DefiState>) => setDefis((d) => ({ ...d, [k]: { status: "idle", msg: "", ...d[k], ...s } }));
  const startDefi = (k: string) => {
    if (k === "timbre") { setScene("corde"); setParams((ps) => ({ ...ps, corde: { ...DEFAULTS.corde, xe: 0.5 } })); setD(k, { status: "idle", msg: "Pince la corde, écoute, puis change le timbre. L et T doivent rester à 0,65 m et 73 N.", base: { xe: 0.5, L: DEFAULTS.corde.L, T: DEFAULTS.corde.T } }); }
    if (k === "durer") { setScene("corde"); setParams((ps) => ({ ...ps, corde: { ...DEFAULTS.corde } })); setD(k, { status: "idle", msg: "Corde pincée, pertes à × 1. Cherche dans « Plus de réglages ».", base: { t60: 6.91 / M.stringModes(DEFAULTS.corde).sig[0]! } }); }
    if (k === "aigu") { setScene("bouteille"); setParams((ps) => ({ ...ps, bouteille: { ...DEFAULTS.bouteille, mode: "tapoter" } })); setD(k, { status: "idle", msg: "Bouteille de 0,75 L. Obtiens une note plus aiguë.", base: { f: M.helmholtz(DEFAULTS.bouteille).f, r: DEFAULTS.bouteille.r, Ln: DEFAULTS.bouteille.Ln } }); }
  };
  const checkDefi = (k: string) => {
    const st = defis[k];
    if (k === "timbre") {
      const s = params.corde, b = st?.base ?? { xe: 0.5, L: DEFAULTS.corde.L, T: DEFAULTS.corde.T };
      if (Math.abs(s.L - b.L!) > 1e-3 || Math.abs(s.T - b.T!) > 0.5) { setD(k, { status: "no", msg: `Tu as changé ${Math.abs(s.L - b.L!) > 1e-3 ? "la longueur" : "la tension"} : la note change aussi (f₁ = ${fmtHz(M.stringModes(s).f1)}). Remets L = 0,65 m et T = 73 N.` }); return; }
      if (Math.abs(s.xe - b.xe!) < 0.03) { setD(k, { status: "no", msg: "Rien n'a encore changé : déplace le point de pincement (curseur, ou clic sur la corde)." }); return; }
      const w0 = M.pluckAmps(6, b.xe!, 1), w1 = M.pluckAmps(6, s.xe, 1);
      const share = (w: number[]) => { const e = w.map((a, i) => (a * (i + 1)) ** 2), t = e.reduce((x, y) => x + y, 0); return e.map((x) => (100 * x) / t); };
      const s0 = share(w0), s1 = share(w1);
      setD(k, { status: "ok", msg: `Réussi. f₁ reste ${fmtHz(M.stringModes(s).f1)}. Part d'énergie (6 premiers modes) : mode 2 ${fmt(s0[1]!, 0)} % → ${fmt(s1[1]!, 0)} %, mode 3 ${fmt(s0[2]!, 0)} % → ${fmt(s1[2]!, 0)} %.` });
    }
    if (k === "durer") {
      const s = params.corde, t0 = st?.base?.t60 ?? 6.91 / M.stringModes(DEFAULTS.corde).sig[0]!, t1 = 6.91 / M.stringModes(s).sig[0]!;
      if (s.gesture === "frotter") { setD(k, { status: "no", msg: "L'archet apporte de l'énergie pendant tout le son : ce n'est pas la consigne. Reviens au pincement." }); return; }
      if (t1 > t0 * 1.1) setD(k, { status: "ok", msg: `Réussi : T60 du fondamental ${fmtT60(t0)} → ${fmtT60(t1)}. Il reste fini : ${s.table ? "la corde cède toujours de l'énergie à la table et à l'air" : "sans table, la corde garde son énergie plus longtemps, mais le son reçu est bien plus faible"}.` });
      else setD(k, { status: "no", msg: `T60 = ${fmtT60(t1)}, pas plus long qu'au départ. Indice : les pertes se règlent dans « Plus de réglages ».` });
    }
    if (k === "aigu") {
      const b = params.bouteille, base = st?.base ?? { f: M.helmholtz(DEFAULTS.bouteille).f, r: DEFAULTS.bouteille.r, Ln: DEFAULTS.bouteille.Ln };
      const f = M.helmholtz(b).f;
      if (f <= base.f! * 1.02) { setD(k, { status: "no", msg: `f = ${fmtHz(f)}, pas plus aigu qu'au départ (${fmtHz(base.f!)}).` }); return; }
      if (Math.abs(b.r - base.r!) > 1e-4 || Math.abs(b.Ln - base.Ln!) > 1e-4) { setD(k, { status: "partial", msg: `Plus aigu (${fmtHz(f)}), mais en changeant le col. La consigne demandait de garder le col : essaie en réduisant le volume d'air.` }); return; }
      setD(k, { status: "ok", msg: `Réussi : ${fmtHz(base.f!)} → ${fmtHz(f)} avec ${fmt(M.helmholtz(b).V * 1000, 2)} L d'air. Rapport ${fmt(f / base.f!, 2)} = √(${fmt(M.helmholtz(DEFAULTS.bouteille).V / M.helmholtz(b).V, 2)}) : la loi en 1/√V.` });
    }
  };
  const showDefi = (k: string) => {
    if (k === "energie") { setScene("air"); setParams((ps) => ({ ...ps, air: { ...DEFAULTS.air, D: 0.8 } })); setPaused(false); pendingSeek.current = 0.82; }
    if (k === "table") { setCmpKey("table"); setScene("table"); cmpPanel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  };
  const pendingSeek = useRef<number | null>(null);
  useEffect(() => { if (res && pendingSeek.current !== null && res.id === "air") { seek(pendingSeek.current * res.R.fs); pendingSeek.current = null; } }, [res]); // eslint-disable-line react-hooks/exhaustive-deps
  const cmpPanel = useRef<HTMLElement | null>(null);

  // ------------------------------------------------------------ commandes propres à la scène
  const controlsFor = () => {
    const p = P as never;
    switch (scene) {
      case "corde": {
        const s = p as M.StringP;
        return <>
          <Choice label="Le geste" value={s.gesture} onChange={(v) => setP({ gesture: v } as Partial<AnyP>)}
            options={[{ value: "pincer", label: "Pincer" }, { value: "frapper", label: "Frapper" }, { value: "frotter", label: "Frotter" }]} />
          <Range label="Point d'attaque" value={s.xe} min={0.04} max={0.96} step={0.01} onChange={(v) => setP({ xe: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 0)} % de L`} />
          <More>
            <Range label="Longueur L" value={s.L} min={0.3} max={1} step={0.005} onChange={(v) => setP({ L: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 3)} m`} />
            <Range label="Tension T" value={s.T} min={20} max={300} log onChange={(v) => setP({ T: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 0)} N`} />
            <div className="sv-row"><Button onClick={() => setP({ T: Math.min(300, s.T * 4) } as Partial<AnyP>)} disabled={s.T * 4 > 300}>T × 4</Button><Button onClick={() => setP({ L: Math.max(0.3, s.L / 2) } as Partial<AnyP>)} disabled={s.L / 2 < 0.3}>L ÷ 2</Button><Button onClick={() => setP({ L: DEFAULTS.corde.L, T: DEFAULTS.corde.T } as Partial<AnyP>)}>L, T de départ</Button></div>
            <Range label="Pertes internes" value={s.loss} min={0.25} max={4} log onChange={(v) => setP({ loss: v } as Partial<AnyP>)} format={(v) => `× ${fmt(v, 2)}`} />
            <Toggle label="Corde montée sur une table" on={s.table} onChange={(v) => setP({ table: v } as Partial<AnyP>)} />
            {s.gesture === "pincer" ? <Range label="Hauteur du pincement" value={s.A0} min={0.0005} max={0.004} step={0.0001} onChange={(v) => setP({ A0: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 1000, 1)} mm`} /> : null}
            {s.gesture === "frapper" ? <Range label="Force de crête du marteau" value={s.Fp} min={0.5} max={10} log onChange={(v) => setP({ Fp: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 1)} N`} /> : null}
            {s.gesture === "frotter" ? <>
              <Range label="Force d'appui de l'archet" value={s.bowF} min={0.1} max={2.5} log onChange={(v) => setP({ bowF: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 2)} N`} />
              <Range label="Vitesse de l'archet" value={s.bowV} min={0.05} max={0.5} log onChange={(v) => setP({ bowV: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 2)} m/s`} />
              <Range label="Durée du coup d'archet" value={s.D} min={0.4} max={3} step={0.1} onChange={(v) => setP({ D: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 1)} s`} />
            </> : null}
          </More>
        </>;
      }
      case "table": {
        const s = p as M.StringP;
        return <>
          <Choice label="Le montage" value={s.table ? "avec" : "sans"} onChange={(v) => setP({ table: v === "avec" } as Partial<AnyP>)}
            options={[{ value: "avec", label: "Corde sur une table" }, { value: "sans", label: "Corde seule" }]} />
          <More>
            <Choice label="Le geste" value={s.gesture} onChange={(v) => setP({ gesture: v } as Partial<AnyP>)} options={[{ value: "pincer", label: "Pincer" }, { value: "frapper", label: "Frapper" }, { value: "frotter", label: "Frotter" }]} />
            <Range label="Point d'attaque" value={s.xe} min={0.04} max={0.96} step={0.01} onChange={(v) => setP({ xe: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 0)} % de L`} />
            <Range label="Pertes internes" value={s.loss} min={0.25} max={4} log onChange={(v) => setP({ loss: v } as Partial<AnyP>)} format={(v) => `× ${fmt(v, 2)}`} />
          </More>
        </>;
      }
      case "membrane": {
        const s = p as M.MembraneP;
        return <>
          <Range label="Point de frappe" value={s.r0} min={0} max={0.95} step={0.01} onChange={(v) => setP({ r0: v } as Partial<AnyP>)} format={(v) => (v < 0.01 ? "au centre" : `${fmt(v * 100, 0)} % du rayon`)} />
          <div className="sv-row"><Button onClick={() => act({ r0: 0 } as Partial<AnyP>)}>Au centre</Button><Button onClick={() => act({ r0: 0.55 } as Partial<AnyP>)}>À mi-rayon</Button><Button onClick={() => act({ r0: 0.9 } as Partial<AnyP>)}>Près du bord</Button></div>
          <More>
            <Range label="Tension T" value={s.T} min={800} max={12000} log onChange={(v) => setP({ T: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 0)} N/m`} />
            <div className="sv-row"><Button onClick={() => setP({ T: Math.min(12000, s.T * 2) } as Partial<AnyP>)} disabled={s.T * 2 > 12000}>T × 2</Button><Button onClick={() => setP({ T: DEFAULTS.membrane.T } as Partial<AnyP>)}>T de départ</Button></div>
            <Range label="Amortissement" value={s.damp} min={0.3} max={3} log onChange={(v) => setP({ damp: v } as Partial<AnyP>)} format={(v) => `× ${fmt(v, 2)}`} />
            <Range label="Durée du contact (dureté)" value={s.tc} min={0.0003} max={0.004} log onChange={(v) => setP({ tc: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 1000, 2)} ms`} />
          </More>
        </>;
      }
      case "lame": {
        const s = p as M.BarP;
        return <>
          <Choice label="L'objet" value={s.kind} onChange={(v) => setP({ kind: v } as Partial<AnyP>)} options={[{ value: "lame", label: "Lame" }, { value: "cloche", label: "Cloche" }]} />
          {s.kind === "lame"
            ? <><Range label="Point de frappe" value={s.xe} min={0.02} max={0.98} step={0.01} onChange={(v) => setP({ xe: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 0)} % de L`} />
              <div className="sv-row"><Button onClick={() => act({ xe: 0.5 } as Partial<AnyP>)}>Au milieu</Button><Button onClick={() => act({ xe: 0.224 } as Partial<AnyP>)}>Sur un appui</Button><Button onClick={() => act({ xe: 0.05 } as Partial<AnyP>)}>Au bout</Button></div></>
            : <Range label="Note frappée (nominale)" value={s.bellF} min={200} max={1000} log onChange={(v) => setP({ bellF: v } as Partial<AnyP>)} format={(v) => fmtHz(v)} />}
          <More>
            {s.kind === "lame" ? <Range label="Longueur de la lame" value={s.L} min={0.15} max={0.45} step={0.005} onChange={(v) => setP({ L: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 1)} cm`} /> : null}
            <Range label="Amortissement" value={s.damp} min={0.3} max={3} log onChange={(v) => setP({ damp: v } as Partial<AnyP>)} format={(v) => `× ${fmt(v, 2)}`} />
            <Range label="Durée du contact (dureté)" value={s.tc} min={0.0002} max={0.003} log onChange={(v) => setP({ tc: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 1000, 2)} ms`} />
          </More>
        </>;
      }
      case "air": {
        const s = p as M.PipeP;
        return <>
          <Choice label="L'excitateur" value={s.ex} onChange={(v) => setP((v === "jet" ? { ex: v, Pm: 250, L: 0.42 } : { ex: v, Pm: 3000, L: 0.6 }) as Partial<AnyP>)}
            options={[{ value: "jet", label: "Jet et biseau (flûte)" }, { value: "anche", label: "Anche (clarinette)" }]} />
          {s.ex === "jet"
            ? <Range label="Pression de souffle" value={s.Pm} min={40} max={1600} log onChange={(v) => setP({ Pm: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 0)} Pa`} />
            : <Range label="Pression dans la bouche" value={s.Pm} min={500} max={5500} step={50} onChange={(v) => setP({ Pm: v } as Partial<AnyP>)} format={(v) => `${fmt(v / 1000, 2)} kPa`} />}
          <More>
            <Range label="Longueur du tuyau" value={s.L} min={0.25} max={0.9} step={0.005} onChange={(v) => setP({ L: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 1)} cm`} />
            <Toggle label="Trou latéral ouvert" on={s.hole} onChange={(v) => setP({ hole: v } as Partial<AnyP>)} />
            <Range label="Position du trou" value={s.xh} min={0.4} max={0.95} step={0.01} onChange={(v) => setP({ xh: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 0)} % de L`} />
            <Range label="Durée du souffle" value={s.D} min={0.3} max={3} step={0.1} onChange={(v) => setP({ D: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 1)} s`} />
          </More>
        </>;
      }
      case "bouteille": {
        const s = p as M.BottleP;
        return <>
          <Choice label="L'excitation" value={s.mode} onChange={(v) => setP({ mode: v } as Partial<AnyP>)} options={[{ value: "souffler", label: "Souffler au goulot" }, { value: "tapoter", label: "Tapoter l'ouverture" }]} />
          <Range label="Eau dans la bouteille" value={s.fill} min={0} max={0.9} step={0.01} onChange={(v) => setP({ fill: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 0)} % (air ${fmt(s.V * (1 - v) * 1000, 2)} L)`} />
          <More>
            <Range label="Volume de la bouteille" value={s.V} min={0.15e-3} max={2e-3} log onChange={(v) => setP({ V: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 1000, 2)} L`} />
            <Range label="Diamètre du col" value={s.r} min={0.004} max={0.02} step={0.0005} onChange={(v) => setP({ r: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 200, 1)} cm`} />
            <Range label="Longueur du col" value={s.Ln} min={0.01} max={0.15} step={0.005} onChange={(v) => setP({ Ln: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 1)} cm`} />
            {s.mode === "souffler" ? <>
              <Range label="Pression du souffle" value={s.Pm} min={50} max={1500} log onChange={(v) => setP({ Pm: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 0)} Pa`} />
              <Range label="Durée du souffle" value={s.D} min={0.3} max={3} step={0.1} onChange={(v) => setP({ D: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 1)} s`} />
            </> : null}
          </More>
        </>;
      }
      case "voix": {
        const s = p as M.VoiceP;
        return <>
          <Choice label="La source" value={s.src} onChange={(v) => setP({ src: v } as Partial<AnyP>)} options={[{ value: "voisee", label: "Voisée (plis vocaux)" }, { value: "chuchotee", label: "Chuchotée (souffle)" }]} />
          <div className="sv-choice" role="group" aria-label="Voyelle">
            <span className="sv-choice__k">Voyelle (forme du conduit)</span>
            <div className="s57-vowels">{VOWELS.map((v) => <button key={v.id} type="button" aria-pressed={v.id === s.vowel} onClick={() => setP({ vowel: v.id as VowelId } as Partial<AnyP>)}>{v.ipa}<small>{v.ex}</small></button>)}</div>
          </div>
          <More>
            <Range label="Fréquence de la source f₀" value={s.f0} min={70} max={320} log onChange={(v) => setP({ f0: v } as Partial<AnyP>)} format={(v) => fmtHz(v)} />
            <Range label="Durée" value={s.D} min={0.4} max={3} step={0.1} onChange={(v) => setP({ D: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 1)} s`} />
          </More>
        </>;
      }
      case "hp": {
        const s = p as M.SpeakerP;
        return <>
          <Choice label="Le signal électrique" value={s.sig} onChange={(v) => setP({ sig: v } as Partial<AnyP>)} options={[{ value: "sinus", label: "Sinus" }, { value: "impulsion", label: "Impulsion" }, { value: "complexe", label: "Signal complexe" }]} />
          {s.sig === "sinus" ? <Range label="Fréquence" value={s.f} min={20} max={5000} log onChange={(v) => setP({ f: v } as Partial<AnyP>)} format={(v) => fmtHz(v)} /> : null}
          <More>
            <Range label="Tension crête" value={s.V} min={0.1} max={12} log onChange={(v) => setP({ V: v } as Partial<AnyP>)} format={(v) => `${fmt(v, v < 1 ? 2 : 1)} V`} />
            {s.sig !== "impulsion" ? <Range label="Durée du signal" value={s.D} min={0.2} max={3} step={0.1} onChange={(v) => setP({ D: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 1)} s`} /> : null}
            <div className="sv-row"><Button onClick={() => setP({ sig: "sinus", f: 40, V: 10 } as Partial<AnyP>)}>40 Hz fort (saturation)</Button><Button onClick={() => setP({ sig: "sinus", f: 220, V: 2 } as Partial<AnyP>)}>Réglage de départ</Button></div>
          </More>
        </>;
      }
      case "souffle": {
        const s = p as M.FlowP;
        return <>
          <Choice label="L'écoulement" value={s.mode} onChange={(v) => setP({ mode: v } as Partial<AnyP>)} options={[{ value: "souffle", label: "Écoulement libre" }, { value: "sifflement", label: "Près d'une cavité" }]} />
          <Range label="Vitesse de l'écoulement" value={s.U} min={5} max={40} step={0.5} onChange={(v) => setP({ U: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 1)} m/s`} />
          <More>
            <Range label="Fréquence de la cavité" value={s.fr} min={600} max={3000} log onChange={(v) => setP({ fr: v } as Partial<AnyP>)} format={(v) => fmtHz(v)} />
            <Range label="Durée" value={s.D} min={0.3} max={3} step={0.1} onChange={(v) => setP({ D: v } as Partial<AnyP>)} format={(v) => `${fmt(v, 1)} s`} />
          </More>
        </>;
      }
      default: {
        const s = p as M.PopP;
        return <>
          <Choice label="La source" value={s.mode} onChange={(v) => setP({ mode: v } as Partial<AnyP>)} options={[{ value: "impulsion", label: "Impulsion dans l'air" }, { value: "bulle", label: "Bulle dans l'eau" }]} />
          {s.mode === "bulle"
            ? <Range label="Rayon de la bulle R₀" value={s.R0} min={0.0003} max={0.005} log onChange={(v) => setP({ R0: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 1000, 2)} mm`} />
            : <Range label="Durée de la poussée τ" value={s.tau} min={0.0001} max={0.002} log onChange={(v) => setP({ tau: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 1000, 2)} ms`} />}
          <More>
            {s.mode === "bulle"
              ? <Range label="Amplitude initiale" value={s.eps} min={0.001} max={0.02} log onChange={(v) => setP({ eps: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 100, 2)} % de R₀`} />
              : <Range label="Volume déplacé ΔV" value={s.dV} min={1e-7} max={1e-5} log onChange={(v) => setP({ dV: v } as Partial<AnyP>)} format={(v) => `${fmt(v * 1e6, 2)} cm³`} />}
          </More>
        </>;
      }
    }
  };
  const actLabel = (): string => {
    const p = P as never;
    switch (scene) {
      case "corde": case "table": { const s = p as M.StringP; return s.gesture === "pincer" ? "Pincer" : s.gesture === "frapper" ? "Frapper" : `Frotter ${fmt(s.D, 1)} s`; }
      case "membrane": case "lame": return "Frapper";
      case "air": return `Souffler ${fmt((p as M.PipeP).D, 1)} s`;
      case "bouteille": return (p as M.BottleP).mode === "souffler" ? `Souffler ${fmt((p as M.BottleP).D, 1)} s` : "Tapoter";
      case "voix": return `Dire la voyelle ${fmt((p as M.VoiceP).D, 1)} s`;
      case "hp": return "Envoyer le signal";
      case "souffle": return `Souffler ${fmt((p as M.FlowP).D, 1)} s`;
      default: return (p as M.PopP).mode === "bulle" ? "Détacher une bulle" : "Claquer";
    }
  };

  const ready = res && res.key === key ? res : null;
  const rds = ready ? readouts(ready, comp && comp.key === key ? comp : null) : [];
  const obs = ready ? observation(ready, comp && comp.key === key ? comp : null) : "Calcul en cours…";
  const sceneDef = SCENES.find((s) => s.id === scene)!;
  const idx = SCENES.findIndex((s) => s.id === scene);
  const refLvl = ready ? db(ready.R.pk / (P_REF[refKey(scene, P as never)] ?? ready.R.pk)) : 0;

  return (
    <Frame id="S57"
      readouts={<>{rds.map((r) => <Metric key={r.label} label={r.label} value={r.value} {...(r.tone ? { tone: r.tone } : {})} />)}</>}
      controls={<>
        <div className="sv-row">
          <Button primary onClick={() => act()}>{actLabel()}</Button>
          <PlayButton playing={audio.playing} onPlay={() => { if (ready) playRes(ready); }} onStop={() => audio.stop()} label="Réécouter" disabled={!ready} />
        </div>
        <Toggle label="Avec le son (au clic seulement)" on={sound} onChange={setSound} />
        <Group title={sceneDef.title}>{controlsFor()}
          <div className="sv-row"><Button onClick={() => setParams((ps) => ({ ...ps, [scene]: JSON.parse(JSON.stringify(DEFAULTS[scene])) }) as Params)}>Réglages de départ</Button></div>
        </Group>
        <Group title="Écoute et affichage">
          <Range label="Volume" value={volume} min={0} max={1} step={0.01} onChange={setVolume} format={(v) => `${fmt(v * 100, 0)} %`} />
          <Choice label="Niveau d'écoute" value={listen} onChange={setListen} options={[{ value: "commun", label: "Gain commun" }, { value: "norm", label: "Normalisé" }]} />
          <Note>{listen === "commun"
            ? <>Même gain pour tous les réglages de la scène : les écarts de niveau du modèle s'entendent{ready ? <> (ici {fmtDb(refLvl)} par rapport au réglage de départ{capDb < -0.1 ? <>, plafonné de {fmtDb(capDb)} pour protéger l'écoute</> : null})</> : null}. Ce n'est pas un niveau en dB SPL chez vous.</>
            : <>Chaque son est ramené au même niveau crête pour comparer les timbres : <b>les différences de niveau sont effacées</b>.</>}</Note>
          <Choice label="Ralenti de l'animation" value={speed} onChange={setSpeed} options={[{ value: "fort", label: `Fort (× ${fmt(round2(fch / F_VIS.fort), 0)})` }, { value: "leger", label: `Léger (× ${fmt(round2(fch / F_VIS.leger), 0)})` }]} />
          <div className="sv-row">
            <Button onClick={() => setPaused((v) => !v)}>{paused ? "Reprendre l'animation" : "Arrêt sur image"}</Button>
            <Button onClick={() => { stepOnce.current = M.FS / fch / 16; }} disabled={!paused}>Image suivante</Button>
          </div>
          <label className="s57-scrub">
            <span>Instant observé<output ref={scrubOut}>0 ms</output></span>
            <input ref={scrubRef} type="range" min={0} max={1000} defaultValue={0} aria-label="Instant observé dans le calcul"
              onChange={(e) => { if (res) { seek((Number(e.currentTarget.value) / 1000) * res.R.n); } }} />
          </label>
          <Note>Le son se joue à vitesse réelle ; seule l'animation est ralentie (× {fmt(slow, 0)}). La frise en bas montre les deux curseurs.{rl.apport === "entretenu" || rl.apport === "commande" ? " Pour un apport entretenu, l'animation part du régime établi : ramenez l'instant observé à 0 pour voir la mise en route." : ""}</Note>
        </Group>
      </>}
      below={<div className="s57-below">
        <style>{CSS}</style>
        <p className="s57-obs" aria-live="polite"><b>CE QUE L'ON OBSERVE</b>{obs}</p>
        <Legend items={[
          { color: C.goldB, label: "énergie : apport, geste, courbe d'énergie" },
          { color: C.phos, label: "vibration : ce qui oscille" },
          { color: C.parch, label: "rayonnement : pression reçue à 1 m" },
          { color: C.gold, label: "fréquences du modèle, cotes", dash: true },
        ]} />
        <section className="s57-panel" ref={cmpPanel} aria-label="Comparaisons A/B">
          <h4>Comparer deux situations</h4>
          <div className="s57-cmp-top">
            {cmps.map((c) => <button key={c.key} type="button" aria-pressed={c.key === cmp.key} onClick={() => setCmpKey(c.key)}><b>{c.kicker}</b>{c.title}</button>)}
          </div>
          {cmp.key === "param" ? <Choice label="Paramètre" value={cmpSub} onChange={setCmpSub} options={[{ value: "corde", label: "Longueur de corde" }, { value: "membrane", label: "Tension de membrane" }, { value: "bouteille", label: "Volume de bouteille" }]} /> : null}
          <div className="s57-kv" style={{ marginTop: 10 }}>
            <p><b>Maintenu constant</b>{cmp.constant}</p>
            <p><b>Ce qui varie</b>{cmp.varies}</p>
          </div>
          <div className="s57-cmp-grid">
            <div className="s57-cmp-cv"><CanvasBox wrapRef={cmpCv.wrapRef} canvasRef={cmpCv.canvasRef} ar={cmpCv.size.w > 0 && cmpCv.size.w < 520 ? 0.95 : 2.1} minH={240}
              label={cmpReady ? `Comparaison : ${cmpReady.map((r) => `${r.item.label}, crête ${fmtDb(db(r.R.pk / Math.max(...cmpReady.map((x) => x.R.pk))))}`).join(" ; ")}.` : "Calcul de la comparaison."} /></div>
            <div>
              <div className="s57-tablewrap">
                <table className="sv-table">
                  <thead><tr><th>Cas</th><th>Crête</th><th>Fréq.</th><th>T60</th><th>Énergie</th></tr></thead>
                  <tbody>{(cmpReady ?? []).map((r, k) => {
                    const pkMax = Math.max(...(cmpReady ?? []).map((x) => x.R.pk));
                    const f = r.an.f0 > 0 ? r.an.f0 : r.an.fpk;
                    const e = r.item.id === "corde" && (r.item.P as M.StringP).gesture === "pincer" || r.item.id === "table" ? r.an.E0 : r.an.Ein;
                    return <tr key={r.item.label}><td><span className="s57-sw" style={{ "--c": CMP_COL[k] } as CSSProperties} />{r.item.label}</td>
                      <td className="num">{fmtDb(db(r.R.pk / pkMax))}</td><td className="num">{f > 0 ? fmtHz(f) : "—"}</td><td className="num">{fmtT60(r.an.t60)}</td><td className="num">{fmtJ(e)}</td></tr>;
                  })}</tbody>
                </table>
              </div>
              <div className="s57-cmp-btns">
                {(cmpReady ?? []).map((r, k) => <Button key={r.item.label} onClick={() => playCmp(k)}>{`Écouter ${String.fromCharCode(65 + k)} · ${r.item.label}`}</Button>)}
                <Button primary onClick={() => playCmp("all")} disabled={!cmpReady}>À la suite</Button>
              </div>
              <div className="s57-cmp-btns">
                {(cmpReady ?? []).map((r) => <Button key={`l${r.item.label}`} onClick={() => { setScene(r.item.id); setParams((ps) => ({ ...ps, [r.item.id]: { ...(r.item.P as object) } }) as Params); }}>{`Examiner « ${r.item.label} »`}</Button>)}
              </div>
              <Note>{listen === "commun" ? "Gain commun : les écarts de crête du tableau s'entendent (ce sont des niveaux du modèle, pas une mesure chez vous). Énergie : de départ (pincement) ou fournie (frappe, archet), calculée par le modèle." : "Écoute normalisée : chaque cas est ramené au même niveau, les écarts du tableau ne s'entendent plus."}</Note>
            </div>
          </div>
        </section>
        <section className="s57-panel" aria-label="Défis">
          <h4>Défis, avec correction</h4>
          <div className="s57-defis">
            {DEFIS.map((d, i) => {
              const st = defis[d.k];
              return <div className="s57-defi" key={d.k}>
                <h5><span>Défi {i + 1}</span>{d.title}</h5>
                {"q" in d ? <div className="s57-qcm" role="group" aria-label={d.title}>
                  {d.q.map((o, j) => <button key={o} type="button" aria-pressed={st?.pick === j} className={st?.pick === j ? (j === d.ok ? "is-ok" : "is-no") : ""}
                    onClick={() => setD(d.k, { pick: j, status: j === d.ok ? "ok" : "no", msg: j === d.ok ? "Oui." : "Non : regarde la courbe d'énergie, puis la correction." })}>{o}</button>)}
                </div> : null}
                <div className="sv-row">
                  {"q" in d ? <Button onClick={() => showDefi(d.k)}>Montrer dans l'atelier</Button> : <><Button onClick={() => startDefi(d.k)}>Commencer</Button><Button primary onClick={() => checkDefi(d.k)}>Vérifier</Button></>}
                </div>
                {st?.msg ? <p className={`s57-fb${st.status === "ok" ? " is-ok" : st.status === "no" ? " is-no" : ""}`} role="status">{st.msg}</p> : null}
                <details className="s57-corr"><summary>Correction</summary><p>{d.corr}</p></details>
              </div>;
            })}
          </div>
        </section>
      </div>}
      limits={<>{limitsText(scene, P)} Au clavier MIDI, la touche ne joue pas une note « enregistrée » : elle règle le paramètre qui commande la hauteur (longueur et tension de la corde, tension de la peau, longueur de la lame ou note de la cloche, longueur du tuyau trou fermé, volume d'air de la bouteille vide, f₀ de la voix, fréquence du sinus, vitesse du souffle ou fréquence de la cavité, rayon de la bulle), ramène la fréquence par octaves dans la plage de ce réglage, puis recalcule le modèle : la hauteur obtenue est celle du modèle, à quelques centièmes de ton près, pas celle de la touche au cent près. Le pitch bend accélère ou ralentit la lecture des notes qui sonnent (le timbre suit), il ne refait pas le calcul. Commun à toutes les scènes : calcul à 48 kHz, le son entendu est ce signal calculé (pression à 1 m, ou unités arbitraires quand c'est écrit) ; l'animation rejoue le même modèle, ralentie × {fmt(slow, 0)}, et les déplacements dessinés sont exagérés du facteur écrit. Les niveaux sont ceux du modèle, jamais des dB SPL chez vous. L'écoute ne prouve pas que la simulation est exacte : ce sont les mesures (fréquences, rapports, durées) qui se comparent aux formules.</>}
    >
      <div className="s57-stage">
        <div className="s57-tabs" role="tablist" aria-label="Scènes" onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const n = SCENES[(idx + (e.key === "ArrowRight" ? 1 : SCENES.length - 1)) % SCENES.length]!;
          setScene(n.id);
          requestAnimationFrame(() => (e.currentTarget.querySelector('[aria-selected="true"]') as HTMLElement | null)?.focus());
        }}>
          {SCENES.map((s) => <button key={s.id} type="button" role="tab" aria-selected={s.id === scene} tabIndex={s.id === scene ? 0 : -1} className={`s57-tab${s.start ? " is-start" : ""}`}
            onClick={() => setScene(s.id)} title={s.title}><span className="s57-tab__n">{s.num}</span><span className="s57-tab__t">{s.tab}</span></button>)}
        </div>
        <div className="s57-pick">
          <button type="button" aria-label="Scène précédente" onClick={() => setScene(SCENES[(idx + SCENES.length - 1) % SCENES.length]!.id)}>◀</button>
          <select aria-label="Scène" value={scene} onChange={(e) => setScene(e.currentTarget.value as SceneId)}>
            {SCENES.map((s) => <option key={s.id} value={s.id}>{`${s.num} · ${s.tab}${s.start ? " ★" : ""}`}</option>)}
          </select>
          <button type="button" aria-label="Scène suivante" onClick={() => setScene(SCENES[(idx + 1) % SCENES.length]!.id)}>▶</button>
        </div>
        <div className="s57-chain" ref={chainRef}>
          <div className="s57-role s57-role--e" style={{ "--c": C.goldB } as CSSProperties}><span className="s57-role__k">ÉNERGIE</span><p>{rl.energie}</p></div>
          <div className="s57-arrow" aria-hidden="true">➜</div>
          <div className="s57-role" style={{ "--c": C.phos } as CSSProperties}><span className="s57-role__k">VIBRATION</span><p>{rl.vibration}</p></div>
          <div className="s57-arrow" aria-hidden="true">➜</div>
          <div className="s57-role" style={{ "--c": C.parch } as CSSProperties}><span className="s57-role__k">RAYONNEMENT</span><p>{rl.rayonnement}</p></div>
          <div className="s57-chain__foot">
            <span><b>APPORT</b>{APPORT_LABEL[rl.apport]} <span className="s57-state">{rl.apport === "commande" ? "SIGNAL" : "EN COURS"}</span></span>
            <span><b>PERTES</b>{rl.pertes}</span>
            {rl.retour ? <span><b>RETOUR</b>{rl.retour}</span> : null}
            <span><b>BILAN QUALITATIF</b>{ready && Number.isFinite(ready.an.Ein) && ready.an.Ein > 0 ? `fourni ${fmtJ(ready.an.Ein)} ; ` : ready && Number.isFinite(ready.an.E0) && ready.an.E0 > 0 ? `stocké au départ ${fmtJ(ready.an.E0)} ; ` : ""}l'énergie entre, s'accumule dans la vibration, puis sort en rayonnement et en pertes (la part rayonnée n'est pas chiffrée).</span>
          </div>
        </div>
        <div className="s57-cv s57-cv--scene">
          <CanvasBox wrapRef={sc.wrapRef} canvasRef={sc.canvasRef} ar={sc.size.w > 0 && sc.size.w < 560 ? 0.78 : 2.05} minH={320} interactive
            onPointerDown={onScenePointer}
            label={`${sceneDef.title}. Énergie : ${rl.energie} Vibration : ${rl.vibration} Rayonnement : ${rl.rayonnement}`} />
          {busy ? <span className="s57-busy">CALCUL…</span> : null}
        </div>
        <div className="s57-cv s57-cv--ana">
          <CanvasBox wrapRef={an.wrapRef} canvasRef={an.canvasRef} ar={an.size.w > 0 && an.size.w < 700 ? 0.62 : 2.7} minH={300} interactive
            onPointerDown={(e) => scrubFromTimeline(e)} onPointerMove={(e) => { if (e.buttons) scrubFromTimeline(e); }}
            label={`Vibration (${q.vib.label}), pression au récepteur, spectre et frise de tout le calcul. ${obs}`} />
        </div>
      </div>
    </Frame>
  );

  function scrubFromTimeline(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!res) return;
    const p = pointerPos(e, e.currentTarget), narrow = p.w < 700, pad = 12;
    let tl: Box;
    if (!narrow) { const topH = p.h * 0.56; tl = { x: pad, y: topH + 20, w: p.w - 2 * pad, h: p.h - topH - 42 }; }
    else { const rh = (p.h - 4 * 34) / 4; tl = { x: pad, y: 22 + 3 * (rh + 34), w: p.w - 2 * pad, h: rh - 8 }; }
    if (p.y < tl.y - 16) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    seek(clamp((p.x - tl.x) / tl.w, 0, 1) * res.R.n);
  }
}

// ================================================================== tracés d'analyse

type ModalView = { N: number; w: Float64Array; m: Float64Array; q: Float64Array; qp: Float64Array; f: number[]; names?: string[] };
/** Banque modale de la simulation (corde, membrane, lame, cloche), pour la bande « énergie par mode ». */
function modalOf(sim: M.Sim): ModalView | null {
  if (sim instanceof M.StringSim) return { ...sim.md, f: sim.M.f };
  if (sim instanceof M.MembraneSim) return { ...sim.md, f: sim.modes.map((m) => m.f), names: sim.modes.map((m) => `(${m.m},${m.n})`) };
  if (sim instanceof M.BarSim) return { ...sim.md, f: sim.f, ...(sim.P.kind === "cloche" ? { names: M.BELL.map((b) => b.name) } : {}) };
  return null;
}
/** Énergie de chaque mode à l'instant observé (dB sous le maximum du calcul) : modes présents, absents, qui s'éteignent. */
function modeBars(g: CanvasRenderingContext2D, b: Box, md: ModalView, res: Res) {
  const K = Math.max(4, Math.min(md.N, Math.floor(b.w / (md.names ? 52 : 34)), 24));
  const Emax = res.R.Emax > 0 ? res.R.Emax : 1;
  g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
  g.fillText(fitText(g, "ÉNERGIE DE CHAQUE MODE, MAINTENANT (DB, ÉCHELLE −50 → 0)", b.w), b.x, b.y - 3);
  const bw = b.w / K, base = b.y + b.h - 26;
  g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(b.x, base); g.lineTo(b.x + b.w, base); g.stroke();
  const f1 = md.f[0] ?? 1;
  for (let i = 0; i < K; i++) {
    const v = (md.q[i]! - md.qp[i]!) * M.FS, E = 0.5 * md.m[i]! * (v * v + md.w[i]! * md.w[i]! * md.q[i]! * md.q[i]!);
    const d = 10 * Math.log10(Math.max(1e-30, E) / Emax), frac = clamp((d + 50) / 50, 0, 1);
    const x = b.x + i * bw + bw * 0.2, ww = bw * 0.6, hh = frac * (base - b.y - 2);
    g.fillStyle = frac > 0 ? "rgba(95,227,200,.78)" : "rgba(143,140,120,.25)";
    g.fillRect(x, base - Math.max(1, hh), ww, Math.max(1, hh));
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "center";
    const lab = md.names ? md.names[i] ?? "" : String(i + 1);
    g.fillStyle = C.soft; g.fillText(fitText(g, lab, bw - 2), x + ww / 2, base + 3);
    const r = md.f[i]! / f1;
    const rl = `×${fmt(r, bw >= 46 ? (r < 10 ? 2 : 1) : r < 10 ? 1 : 0)}`, fits = g.measureText(rl).width <= bw - 3; if (fits || (i % 2 === 0 && g.measureText(rl).width <= 2 * bw - 6)) { g.fillStyle = C.gold; g.fillText(fitText(g, rl, bw - 2), x + ww / 2, base + 15); }
  }
  g.textAlign = "left"; g.textBaseline = "alphabetic";
}

type Box = { x: number; y: number; w: number; h: number };
function More({ children }: { children: React.ReactNode }) {
  return <details className="s57-more"><summary>Plus de réglages</summary><div>{children}</div></details>;
}
function fmtNum(v: number): string { const a = Math.abs(v); return a >= 100 ? fmt(v, 0) : a >= 10 ? fmt(v, 1) : a >= 1 ? fmt(v, 2) : a >= 0.01 ? fmt(v, 3) : v.toExponential(1).replace(".", ","); }
function title(g: CanvasRenderingContext2D, b: Box, s: string, col: string) {
  g.font = `600 10px ${FONT.roman}`; g.fillStyle = col; g.textAlign = "left"; g.textBaseline = "bottom";
  g.fillText(fitText(g, s, b.w), b.x, b.y - 5); g.textBaseline = "alphabetic";
}
function valueTag(g: CanvasRenderingContext2D, b: Box, s: string) {
  g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
  const t = fitText(g, s, b.w - 10); const tw = g.measureText(t).width;
  g.fillStyle = "rgba(5,8,17,.75)"; g.fillRect(b.x + b.w - tw - 8, b.y + 3, tw + 6, 15);
  g.fillStyle = C.soft; g.fillText(t, b.x + b.w - 5, b.y + 5); g.textAlign = "left"; g.textBaseline = "alphabetic";
}
/** Trace min/max d'un signal sur une fenêtre [t0, t0 + win] (s), curseur à l'instant observé. */
function trace(g: CanvasRenderingContext2D, b: Box, sig: Float32Array, fs: number, t0: number, win: number, pk: number, col: string, frame: boolean, dash = false) {
  if (frame) {
    g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    g.strokeStyle = C.grid; g.beginPath(); g.moveTo(b.x, b.y + b.h / 2); g.lineTo(b.x + b.w, b.y + b.h / 2); g.stroke();
    const cx = b.x + b.w * 0.75; g.strokeStyle = "rgba(243,217,138,.55)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(cx, b.y); g.lineTo(cx, b.y + b.h); g.stroke(); g.setLineDash([]);
  }
  const cols = Math.max(20, Math.floor(b.w)), n0 = Math.floor(t0 * fs), nWin = Math.max(2, Math.floor(win * fs));
  g.strokeStyle = col; g.lineWidth = dash ? 1.2 : 1.6; if (dash) g.setLineDash([4, 3]);
  if (!dash) { g.shadowColor = col === C.phos ? C.phosGlow : "transparent"; g.shadowBlur = col === C.phos ? 6 : 0; }
  g.beginPath();
  const amp = (b.h / 2 - 6) / Math.max(1e-30, pk);
  for (let c = 0; c < cols; c++) {
    const a = n0 + Math.floor((c / cols) * nWin), e = n0 + Math.floor(((c + 1) / cols) * nWin);
    let lo = Infinity, hi = -Infinity;
    for (let i = a; i <= Math.max(a, e - 1); i++) { const v = i >= 0 && i < sig.length ? sig[i]! : 0; if (v < lo) lo = v; if (v > hi) hi = v; }
    const x = b.x + c + 0.5, yc = b.y + b.h / 2;
    if (c === 0) g.moveTo(x, yc - hi * amp);
    g.lineTo(x, yc - hi * amp); g.lineTo(x, yc - lo * amp);
  }
  g.stroke(); g.setLineDash([]); g.shadowBlur = 0;
}
const SPEC_N = 8192;
function spec(frame: Float32Array): Float32Array {
  const n = SPEC_N, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < Math.min(n, frame.length); i++) re[i] = frame[i]! * (0.5 - 0.5 * Math.cos((TAU * i) / (n - 1)));
  M.fft64(re, im);
  const o = new Float32Array(n / 2);
  for (let k = 0; k < n / 2; k++) o[k] = 10 * Math.log10(re[k]! * re[k]! + im[k]! * im[k]! + 1e-30);
  return o;
}
const F_LO = 25, F_HI = 16000;
const fx = (b: Box, f: number) => b.x + (Math.log(f / F_LO) / Math.log(F_HI / F_LO)) * b.w;
function drawSpectrum(g: CanvasRenderingContext2D, b: Box, dbs: Float32Array, mk: { f: number; l: string }[], vowel: VowelId | null) {
  g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  let mx = -Infinity; for (let k = 2; k < dbs.length; k++) if (dbs[k]! > mx) mx = dbs[k]!;
  const range = 70;
  // graduations
  g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top";
  for (const f of [100, 1000, 10000]) { const x = fx(b, f); g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, b.y); g.lineTo(x, b.y + b.h); g.stroke(); const lab = f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`; const tw = g.measureText(lab).width; if (x + tw + 2 < b.x + b.w) g.fillText(lab, x + 3, b.y + b.h - 15); }
  // marqueurs du modèle
  g.setLineDash([2, 3]); g.strokeStyle = "rgba(214,172,85,.55)";
  let lastLx = -99;
  for (const m of mk) {
    if (m.f < F_LO || m.f > F_HI) continue;
    const x = fx(b, m.f); g.beginPath(); g.moveTo(x, b.y + 2); g.lineTo(x, b.y + b.h - 2); g.stroke();
    if (m.l) { g.setLineDash([]); g.fillStyle = C.gold; const tw = g.measureText(m.l).width; if (x - lastLx > tw + 6 && x + tw / 2 < b.x + b.w) { g.fillText(m.l, x - tw / 2, b.y + 3); lastLx = x; } g.setLineDash([2, 3]); }
  }
  g.setLineDash([]);
  if (vowel) {
    const tr = tract(vowelById(vowel).F, false);
    g.strokeStyle = "rgba(243,217,138,.8)"; g.lineWidth = 1.2; g.beginPath();
    let first = true; let mxT = -Infinity;
    for (let c = 0; c <= b.w; c += 3) { const f = F_LO * Math.pow(F_HI / F_LO, c / b.w); mxT = Math.max(mxT, tractDb(tr.F, tr.B, f, M.FS)); }
    for (let c = 0; c <= b.w; c += 3) { const f = F_LO * Math.pow(F_HI / F_LO, c / b.w), v = tractDb(tr.F, tr.B, f, M.FS) - mxT; const y = b.y + 16 + (-v / range) * (b.h - 20); if (first) { g.moveTo(b.x + c, y); first = false; } else g.lineTo(b.x + c, Math.min(b.y + b.h, y)); }
    g.stroke();
  }
  // spectre (maximum par colonne)
  const N = dbs.length * 2, df = M.FS / N;
  g.strokeStyle = C.phos; g.lineWidth = 1.4; g.beginPath(); let started = false;
  for (let c = 0; c < b.w; c++) {
    const fa = F_LO * Math.pow(F_HI / F_LO, c / b.w), fb = F_LO * Math.pow(F_HI / F_LO, (c + 1) / b.w);
    const ka = Math.max(1, Math.floor(fa / df)), kb = Math.max(ka, Math.min(dbs.length - 1, Math.ceil(fb / df)));
    let v = -Infinity; for (let k = ka; k <= kb; k++) v = Math.max(v, dbs[k]!);
    const y = b.y + 16 + clamp((mx - v) / range, 0, 1) * (b.h - 20);
    if (!started) { g.moveTo(b.x + c, y); started = true; } else g.lineTo(b.x + c, y);
  }
  g.stroke();
  g.textBaseline = "alphabetic";
}
function drawSpecLine(g: CanvasRenderingContext2D, b: Box, dbs: Float32Array, col: string, offDb: number) {
  let mx = -Infinity; for (let k = 2; k < dbs.length; k++) if (dbs[k]! > mx) mx = dbs[k]!;
  const range = 80, N = dbs.length * 2, df = M.FS / N;
  g.strokeStyle = col; g.lineWidth = 1.3; g.beginPath(); let started = false;
  for (let c = 0; c < b.w; c++) {
    const fa = F_LO * Math.pow(F_HI / F_LO, c / b.w), fb = F_LO * Math.pow(F_HI / F_LO, (c + 1) / b.w);
    const ka = Math.max(1, Math.floor(fa / df)), kb = Math.max(ka, Math.min(dbs.length - 1, Math.ceil(fb / df)));
    let v = -Infinity; for (let k = ka; k <= kb; k++) v = Math.max(v, dbs[k]!);
    const y = b.y + 6 + clamp((mx - v - offDb) / range, 0, 1) * (b.h - 10);
    if (!started) { g.moveTo(b.x + c, y); started = true; } else g.lineTo(b.x + c, y);
  }
  g.stroke();
  g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft;
  for (const f of [100, 1000, 10000]) { const x = fx(b, f); const lab = f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`; if (x + g.measureText(lab).width + 3 < b.x + b.w) g.fillText(lab, x + 3, b.y + b.h - 4); }
}
function axisLabels(g: CanvasRenderingContext2D, b: Box, top: string, bottom: string, right: string) {
  g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
  g.fillText(top, b.x + 4, b.y + 3); g.textBaseline = "bottom"; g.fillText(bottom, b.x + 4, b.y + b.h - 2);
  g.textAlign = "right"; g.fillText(right, b.x + b.w - 4, b.y + b.h - 2); g.textAlign = "left"; g.textBaseline = "alphabetic";
}
function timeline(g: CanvasRenderingContext2D, b: Box, res: Res, t: number, tAudio: number, q: ReturnType<typeof quantities>, slow: number) {
  const R = res.R, dur = R.n / R.fs;
  g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  const X = (s: number) => b.x + (s / dur) * b.w;
  // apport
  g.fillStyle = "rgba(243,217,138,.10)";
  let a0 = -1;
  for (let k = 0; k <= R.drv.length; k++) {
    const on = k < R.drv.length && R.drv[k] === 1;
    if (on && a0 < 0) a0 = k;
    if (!on && a0 >= 0) { const xa = X((a0 * R.blk) / R.fs), xb = Math.max(xa + 2, X((k * R.blk) / R.fs)); g.fillRect(xa, b.y + 1, xb - xa, b.h - 2); a0 = -1; }
  }
  // enveloppe de pression (min/max par colonne)
  const cols = Math.max(20, Math.floor(b.w)), yc = b.y + b.h * 0.5, amp = (b.h * 0.5 - 4) / Math.max(1e-30, R.pk);
  g.strokeStyle = "rgba(231,220,193,.7)"; g.lineWidth = 1; g.beginPath();
  for (let c = 0; c < cols; c++) {
    const i0 = Math.floor((c / cols) * R.n), i1 = Math.floor(((c + 1) / cols) * R.n);
    let lo = 0, hi = 0; for (let i = i0; i < i1; i += 2) { const v = R.p[i]!; if (v < lo) lo = v; if (v > hi) hi = v; }
    g.moveTo(b.x + c + 0.5, yc - hi * amp); g.lineTo(b.x + c + 0.5, yc - lo * amp);
  }
  g.stroke();
  // énergie stockée (dB, −60 → 0), et énergie du second élément
  const drawE = (E: Float32Array, col: string, dash: boolean) => {
    let mx = 0; for (let k = 0; k < E.length; k++) if (E[k]! > mx) mx = E[k]!;
    if (!(mx > 0)) return;
    g.strokeStyle = col; g.lineWidth = 1.6; if (dash) g.setLineDash([5, 3]);
    g.beginPath(); let st = false;
    for (let c = 0; c < cols; c++) {
      const k = Math.min(E.length - 1, Math.floor((c / cols) * E.length)), v = E[k]!;
      const d = clamp(10 * Math.log10(Math.max(1e-30, v) / mx), -60, 0), y = b.y + 3 + (-d / 60) * (b.h - 6);
      if (!st) { g.moveTo(b.x + c, y); st = true; } else g.lineTo(b.x + c, y);
    }
    g.stroke(); g.setLineDash([]);
  };
  const Egood = Number.isFinite(R.E[0]!) && R.Emax > 0;
  if (Egood) drawE(R.E, C.goldB, false);
  if (q.E2label && Number.isFinite(R.E2[0]!)) drawE(R.E2, C.gold, true);
  // curseurs
  const xa = X(t);
  g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.moveTo(xa, b.y); g.lineTo(xa, b.y + b.h); g.stroke();
  g.fillStyle = C.goldB; g.beginPath(); g.moveTo(xa - 5, b.y); g.lineTo(xa + 5, b.y); g.lineTo(xa, b.y + 7); g.fill();
  if (tAudio >= 0 && tAudio <= dur) { const xs = X(tAudio); g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath(); g.moveTo(xs, b.y); g.lineTo(xs, b.y + b.h); g.stroke(); }
  // légendes
  g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom"; g.textAlign = "right"; g.fillStyle = C.soft;
  g.fillText(`${fmt(dur, 2)} s`, b.x + b.w - 4, b.y + b.h - 2);
  g.textAlign = "left";
  const items: [string, string][] = [["pression reçue", "rgba(231,220,193,.9)"]];
  if (Egood) items.push([q.Elabel ? `${q.Elabel} (dB)` : "énergie (dB)", C.goldB]);
  if (q.E2label && Number.isFinite(R.E2[0]!)) items.push([`${q.E2label} (dB)`, C.gold]);
  items.push([`animation (× ${fmt(slow, 0)})`, C.goldB]);
  if (tAudio >= 0) items.push(["son (temps réel)", C.phos]);
  let lx = b.x + 4; const ly = b.y + b.h + 16;
  for (const [s, col] of items) {
    const tw = g.measureText(s).width;
    if (lx + tw + 18 > b.x + b.w) break;
    g.fillStyle = col; g.fillRect(lx, ly - 8, 10, 3); g.fillStyle = C.soft; g.fillText(s, lx + 14, ly); lx += tw + 28;
  }
  g.textBaseline = "alphabetic";
}
