# Ateliers du Dossier XXIX — conventions d'écriture (à lire avant de coder)

Pipeline identique aux Dossiers XXV/XXVIII : un composant React par atelier dans `components/Sxx*.tsx`,
exporté sous le nom exact attendu par `registry.tsx`, signature `(props: VizProps)` (`seed?: number`).
Bundle esbuild, React 18, TypeScript strict, aucune dépendance autre que `react`.

## Le cadre : trois temps
Chaque atelier a **trois temps**, et les nomme via `<Steps phase={…}/>` (`shared/ui.tsx`) :
1. **L'épreuve** — titre neutre, le biais ou le procédé n'est **pas nommé** ; une consigne d'une phrase ; 1 à 3 commandes ; le lecteur répond.
2. **La révélation** — son résultat, le résultat historique **avec sa condition** (échantillon, année, pays), puis seulement le nom du procédé et la référence (`<Src>`).
3. **L'antidote** — la même épreuve reformulée (fréquences naturelles, un allié, axe remis à zéro, steelman…) pour montrer que l'effet est **réductible** ; puis une phrase de lecture.
Le composant enveloppe tout dans `<VizFrame id title question reading caveat controls? stats?>` (`shared/VizFrame.tsx`) :
`reading` = « ce qu'on voit → ce qu'on en conclut » (change avec la phase), `caveat` = la limite du modèle (obligatoire, honnête : « atelier de démonstration, pas une réplication »).
Terminer par `<Private/>` (rien ne quitte la page ; les « résultats des autres » sont ceux de la littérature).

## Primitives disponibles
- `shared/VizFrame.tsx` : `VizFrame`, `Metric`, `Range`, `Choice`, `Toggle`, `Action`.
- `shared/ui.tsx` : `Steps`, `Panel` (`tone="accent"|"gold"`), `Src`, `Private`, `Opt` (option de QCM, états `pick|ok|no|dim`), `useLocalState(key, initial)` (localStorage try/catch), `useVariant(key, seed)` (0/1 tiré au sort et mémorisé par lecteur), `trueRandom(n)`, `pct`, `nf`.
- `shared/math.ts` : `rng(seed)`, `gauss`, `pearson`, `linreg`, `bayesPos`, `clamp`, `lerp`, `fmt`.
- `shared/plots.tsx` : `mk`, `px`, `Axes`, `Curve`, `Marker` (graphiques SVG gradués).
- `shared/hooks.ts` : `useRaf`, `useSvgPointer`, `useSvgDrag`.
- `shared/discours.ts` : `DISCOURS` (paragraphes segmentés avec `n` = numéro du sophisme), `SOPHISMES` (n → ref, nom, alt, def), `ORDRE` (les 39 numéros dans l'ordre).
- `shared/stratagemes.ts` : `STRATAGEMES` (38 : num, titre, desc, ex, moderne).
- CSS (déjà écrit dans `styles.css`, scope `.sophismes-gallery`, préfixe `lv`) : `lv__grid two|wide`, `lv-panel`, `lv-quote` (+`mark`, `mark.ok`, `mark.no`), `lv-opts`/`lv-opt`, `lv-textarea`, `lv-input`, `lv-big`, `lv-bars`/`lv-bar` (`i.p|ok|no`), `lv-chip`, `lv-src`, `lv-private`, `lv-timer`, `lv-cards two|three`, `lv-btns`, `lv-hint`, `lv-people` (`span.you|wrong|ally`), `lv-frise`, `lv-counter`, `lv-marker`, `lv-scroll` (`p.refrain|stage`, `.lit`), `lv-subtitle`, `lv-legend`, `lv-note`, `lv-table`, `lv-verdict ok|no|mid`. Pas de CSS nouveau : utiliser ces classes et, au besoin, des `style` inline sobres. Couleurs : or `#d6ac55`/`#f3d98a` (mesure), pourpre `#e79ac0`/`#b8557a` (parole), vert `#5fe3ac` (valide) et rouge `#ff6b6b` (faute) **seulement là où la couleur est la donnée**, fond `#050811`.

## Règles
- **Tout en français**, typographie française (espaces insécables `&nbsp;` avant `?!:;`, guillemets « »), aucune formule d'IA, aucun nom réel, aucune donnée réelle sur des personnes (CV, photos = synthétiques et dits tels).
- **Rien n'est codé en dur** quand une valeur se calcule (probabilités, corrélations, pentes, Bayes) ; les chiffres « d'origine » sont ceux de `recherche/03` et portent leur condition.
- Aléatoire seedé par `rng(seed ?? défaut)` sauf là où le lecteur doit constater un **vrai** hasard (S16 : `trueRandom`).
- `prefers-reduced-motion` : pas d'animation ; les ateliers à défilement/chrono affichent leur état final ou un bouton.
- Accessibilité : boutons `type="button"`, `aria-pressed`, `aria-live="polite"` sur le résultat, SVG avec `role="img"` + `aria-label`.
- État « déjà joué » via `useLocalState` quand la révélation ne doit pas être vue avant d'avoir joué (S22 en dépend ; S16, S17, S19, S20, S21, S23, S24 aussi).
- Sous 640 px tout reste lisible (container queries `lv__grid.two` déjà gérées) ; aucune largeur fixe > 100 %.
- Aucun `fetch`, aucune ressource externe.
- Vérifier chaque composant : `./check.sh S11Test` (esbuild + tsc) — corriger jusqu'à zéro erreur.

## Les 25 ateliers
Voir `../plan/02-ateliers-interactifs.md` (tableau : épreuve, révélation, antidote, référence) et, pour les protocoles et chiffres exacts, `../recherche/03-biais-cognitifs-et-science-de-la-persuasion.md` § 5 (ateliers A1-A25) et § 1 (fiches de biais).
