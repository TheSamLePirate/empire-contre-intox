# Ateliers interactifs du Dossier XXIX « L'Art d'avoir l'air d'avoir raison »

Vingt-cinq ateliers React, bundlés en un fichier autonome. Même pipeline que les
Dossiers XXV (Entropie) et XXVIII (Lumière).

## Le principe : trois temps

Chaque atelier suit le même ordre, et cet ordre **est** la méthode du dossier :

1. **L'épreuve** — le lecteur répond, sans que le procédé soit nommé. Titre neutre,
   consigne d'une phrase, une à trois commandes.
2. **La révélation** — son résultat, puis celui de l'expérience d'origine **avec sa
   condition** (échantillon, année, pays), puis seulement le nom et la référence.
3. **L'antidote** — la même épreuve reformulée (fréquences naturelles, un allié dans
   le groupe, l'axe remis à zéro, le steelman…), pour montrer que l'effet est
   **réductible**. Un atelier qui laisserait le lecteur sur « vous êtes biaisé » aurait
   raté sa cible.

## Structure

- `shared/ui.tsx` — les primitives propres au dossier : `Steps` (les trois temps),
  `Panel`, `Opt` (option de QCM), `Src` (la source avec sa condition), `Private`
  (« rien ne quitte la page »), `useLocalState` (localStorage sous `try/catch`),
  `useVariant` (variante tirée au sort **par lecteur** et mémorisée, pour S21 et S24),
  `trueRandom` (hasard cryptographique, pour la roue de S16).
- `shared/math.ts` — `rng` (mulberry32, tirages reproductibles), `gauss`, `pearson`,
  `linreg`, `bayesPos`. Toute valeur affichée est **calculée**, jamais codée en dur.
- `shared/plots.tsx`, `shared/hooks.ts`, `shared/VizFrame.tsx` — repris de Lumière :
  axes gradués, courbes, boucle d'animation coupée hors écran, cadre commun avec
  « ce qu'on voit → ce qu'on en conclut » et **« limite du modèle »** (obligatoire).
- `shared/discours.ts` et `shared/stratagemes.ts` — **générés** depuis
  `mega-sophisme.md`, `liste-totale.md` et `quizz/taxonomie.json` (voir le script dans
  l'historique de `build/`). Ne pas les éditer à la main.
- `components/S00*.tsx` … `S24*.tsx` — un fichier par atelier ; `registry.tsx` fait la
  table `id → composant` ; `mount.tsx` monte chaque atelier dans
  `[data-sophismes-viz="Sn"]` à l'approche du viewport (`rootMargin: 500px`).
- `styles.css` — tout est scopé sous `.sophismes-gallery`, jetons `--lv-*`.

## Règles suivies

1. **Aucune donnée ne quitte la page.** Les « résultats des autres » affichés sont ceux
   de la littérature, jamais une agrégation en ligne. C'est dit sous chaque atelier.
2. **Aucune donnée réelle sur une personne** : les deux CV de S21 sont synthétiques et
   sans photo, les discours sont anonymes, les chiffres d'exemple sont fictifs et dits
   tels.
3. **Chaque chiffre « d'origine » porte sa condition** et sa référence ; chaque atelier
   avoue sa limite (« démonstration, pas réplication »).
4. **Les variantes sont tirées au sort par lecteur** (S21, S24) pour qu'on ne puisse pas
   deviner la manipulation ; l'état « déjà joué » est mémorisé (S16, S17, S22…) — S22
   en dépend, puisqu'il rejoue les phrases lues au chapitre 0.
5. `prefers-reduced-motion` respecté ; aucune dépendance réseau ; React inclus.

## Contrôler un composant

```bash
./check.sh S11Test          # esbuild (syntaxe, imports) + tsc (types)
```

## Reconstruire le bundle

```bash
npx esbuild ateliers/sophisme-rethorique/visualisations/mount.tsx \
  --bundle --minify --format=iife --jsx=automatic \
  --define:process.env.NODE_ENV='"production"' --target=es2020 \
  --outfile=samlepirate/sophismes/assets/sophismes-viz.js
cp ateliers/sophisme-rethorique/visualisations/styles.css \
   samlepirate/sophismes/assets/sophismes-viz.css
```

Les sources sont versionnées dans `ateliers/`, mais la CI ne reconstruit pas le bundle : **le bundle `.js`/`.css` doit être committé**, sinon la
page publie vingt-cinq cadres vides.

> **Piège déjà rencontré** : une retouche du commentaire d'en-tête de `styles.css` avait
> laissé une ligne hors du commentaire. Le parseur CSS a alors sauté la **première
> règle** — celle qui définit tous les jetons `--lv-*` — et les ateliers s'affichaient
> sans bordures ni couleurs, sans la moindre erreur console. Vérifier après toute
> retouche : `getComputedStyle(document.querySelector('.sophismes-gallery')).getPropertyValue('--lv-line2')`
> ne doit pas être vide.
