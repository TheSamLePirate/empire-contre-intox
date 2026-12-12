import { useState } from "react";
import { VizFrame, Metric, Toggle, Action } from "../shared/VizFrame";
import { Panel, Private, Src } from "../shared/ui";
import { DISCOURS, SOPHISMES, ORDRE } from "../shared/discours";
import type { VizProps } from "../shared/types";

/** S0 — Le compteur : le Grand Discours, avec ou sans ses numéros. */
export function S00Compteur(_p: VizProps) {
  const [reveal, setReveal] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const total = ORDRE.length;
  const fiche = sel !== null ? SOPHISMES[sel] : null;

  return (
    <VizFrame
      id="S0" title="Le compteur"
      question="Voici les deux minutes qui ouvrent le dossier. Lisez-les d'abord telles qu'elles ont été dites ; puis allumez les numéros, et relisez le même texte."
      reading={reveal
        ? <>Le texte n'a pas changé d'un mot. <span>Trente-neuf procédés</span> s'y sont allumés, et pas un argument valide.</>
        : <>Rien ne signale le procédé pendant qu'on l'écoute : c'est exactement ce qui le rend efficace. <span>Allumez les numéros</span> pour voir ce que vous venez de lire.</>}
      caveat="le décompte est celui de l'auteur du discours, item par item ; d'autres découpages sont défendables, et certains passages cumulent deux procédés."
      controls={<>
        <Toggle label={reveal ? "Masquer les numéros" : "Révéler les numéros"} on={reveal} onChange={setReveal} />
        {sel !== null ? <Action label="Fermer la fiche" onClick={() => setSel(null)} /> : null}
      </>}
      stats={<>
        <Metric label="Sophismes comptés" value={total} />
        <Metric label="Arguments valides" value={0} />
        <Metric label="Sources citées" value={0} />
      </>}
    >
      <div className="lv__grid wide">
        <div>
          <div className="lv-scroll">
            {DISCOURS.map((para, i) => (
              <p key={i} className={para.kind === "refrain" ? "refrain" : para.kind === "stage" ? "stage" : undefined}>
                {para.segs.map((sg, j) => (
                  <span key={j}>
                    <span className={reveal && sg.n ? "lit" : undefined}>{sg.t}</span>
                    {reveal && sg.n ? (
                      <button type="button" className="lv-marker" onClick={() => setSel(sg.n!)}
                        aria-label={`Sophisme n° ${sg.n} — ${SOPHISMES[sg.n!].nom}`}>{sg.n}</button>
                    ) : null}
                  </span>
                ))}
              </p>
            ))}
          </div>
        </div>
        <div style={{ padding: 12 }}>
          {fiche ? (
            <Panel title={`N° ${sel} · ${fiche.ref}`} tone="accent">
              <p style={{ fontFamily: "var(--lv-roman)", letterSpacing: ".1em", color: "var(--lv-gold-b)" }}>{fiche.nom}</p>
              {fiche.alt ? <p className="lv-hint" style={{ fontStyle: "italic" }}>{fiche.alt}</p> : null}
              <p>{fiche.def}</p>
              <p className="lv-hint">La fiche complète, ses voisins et la question à poser sont dans le répertoire.</p>
            </Panel>
          ) : (
            <Panel title={reveal ? "Trente-neuf, dans l'ordre" : "Ce que vous lisez"}>
              {reveal
                ? <p>Cliquez un numéro dans le texte pour ouvrir sa fiche. Les numéros renvoient au répertoire du dossier.</p>
                : <p>Un discours de deux minutes qui vous dissuade d'apprendre l'esprit critique. Il est <b>entièrement fallacieux</b> : aucun de ses arguments ne tient. Lisez-le d'abord sans rien chercher.</p>}
              {reveal ? (
                <div className="lv-frise" style={{ marginTop: 10 }}>
                  {ORDRE.map((n, i) => (
                    <button key={i} type="button" className={sel === n ? "is-on" : ""} onClick={() => setSel(n)}
                      title={SOPHISMES[n].nom}>{n}</button>
                  ))}
                </div>
              ) : null}
            </Panel>
          )}
          <Src>Texte : le Grand Discours du dossier, version flash n° 2 « Surtout, n'apprenez pas » — 39 sophismes en 544 mots. Numérotation : le répertoire des 295 procédés.</Src>
          <Private />
        </div>
      </div>
    </VizFrame>
  );
}
