<!--
Merci ! Guide complet : docs/GUIDE-DOSSIER.md — cocher ce qui est fait, barrer ce qui ne s'applique pas.
Labels : nouveau-dossier · correction · infra · images-a-generer (images provisoires en place).
-->

## Quoi

- Dossier / correction : <!-- ex. Dossier XXXIII — Les volcans -->
- Page : <!-- ex. provoxys/volcans/index.html -->
- Auteur(s) :

## Contrôles locaux

- [ ] `npm run verify -- <page> <transcripts…>` → **0 FAIL**
- [ ] `npm run precheck` → tout vert (ou seulement « Aucune image provisoire » si label `images-a-generer`)
- [ ] Vu en local avec `npm run serve` : accueil (carte), page, `sources/sources.html`, fenêtre étroite et plein écran, console sans erreur

## Dossier

- [ ] Transcription conservée mot pour mot (coquilles dans `coquilles.md`, fautes dans `grammalecte.md`)
- [ ] Faits vérifiés : audit `sources/dossier-*.md`, références DOI vérifiées, fiches dans `sources.html`
- [ ] Carte d'index, numérotation (« Les Sources » reste le dernier numéro), compteurs, `group-count`
- [ ] `rss.xml` régénéré (`npm run rss`), manifeste public complété, empreintes posées (`npm run stamp`)
- [ ] Images : définitives, ou brief `images_a_generer.md` + label `images-a-generer`
- [ ] Transcript et documents de travail dans `a_traiter/` (dépôt privé), **pas** dans cette PR

## Notes pour la relecture

<!-- Points à regarder en priorité, verdicts ⚠️/🔶/❌, ce qui reste à faire. -->
