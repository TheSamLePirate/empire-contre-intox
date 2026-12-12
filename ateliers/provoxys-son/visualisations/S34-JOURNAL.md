# S34 « Le studio » — journal de la refonte en DAW complet

Sauvegarde de la version précédente (mini-DAW 7 pistes, motifs A/B) : `archive/S34-v1/`.

## Décisions d'architecture

- Temps en **ticks** : 96 par noire (`TPB`), pas de double-croche = 24. Grilles 1/4…1/32 et triolets entiers.
- Modèle « Ableton » : clips **par piste** (liés : une modification touche toutes les occurrences),
  placements dans une timeline (mesures), boucle de lecture réglable. Pas de mode « motif » séparé :
  double-clic sur un clip = ouvrir dans l'éditeur + boucler dessus.
- Batterie = notes dont la hauteur est l'indice du pad (0–7) : même éditeur, plus une vue pas à pas.
- Swing = déformation continue du temps par paires de doubles-croches (monotone, inversible).
- Moteur indépendant du contexte (`BaseAudioContext`) : même code pour le direct et l'export
  hors ligne (`OfflineAudioContext`). La voix s41 (worklet à messages, non planifiable) est
  recalculée en JS hors ligne avec les fonctions de `s41-formants`.
- Enveloppes : valeur analytique (pas de `cancelAndHoldAtTime`, absent de Firefox).
- Effets : enveloppe sèche/traitée pour un contournement sans clic ; worklets maison (crusher,
  suiveur d'enveloppe, porte) chargés sur n'importe quel contexte.
- Mesure de sonie : inchangée (tap worklet s34-tap sur la sortie du fader master, avant normalisation).

## Journal

- (début) sauvegarde, lecture du code existant, plan des fichiers.
- Étape 1 (fichiers écrits, typage OK) : s34-model, s34-worklets, s34-drums, s34-inst, s34-fx, s34-engine,
  s34-demos, s34-api, s34-ui-common/arrange/roll/inst/fx/mixer/master/keys, s34-styles, S34Studio.
  Ancien s34-pattern/s34-synth gardés (réutilisés : motifs des démos, trimNormalize).
- À vérifier : son de chaque instrument, effets, enregistrement clavier, export, démontage, largeurs.
- Perf : filtres Web Audio automatisés = coefficients recalculés à chaque échantillon (setTarget ne
  finit jamais). → `ramp()` fini (s34-model), Env linéaire pour les filtres, synthé soustractif
  déplacé dans le worklet « s34-sub » (polyBLEP + SVF TPT), pads de batterie pré-rendus en tampons
  (2 variantes de bruit) en direct. Rendu hors ligne « Rythme simple » : 43 s → ~10 s pour 24 s.
- Niveaux des démos (mesure hors ligne BS.1770) : TRIM par démo pour ≈ −17 LUFS ; « Mur de son » :
  compresseurs sans gain de compensation + master poussé de 8 dB → ≈ −8,6 LUFS, crête ≈ −2,8 dBFS.
- Contrôles OK (harnais, eval) : 14 instruments/kits sans NaN, niveaux équilibrés (RMS −24…−35 dB) ;
  12 effets agissent (diff > −37 dB) et contournement = bit à bit identique ; enregistrement clavier
  4 notes → une étape d'annulation ; sauvegarde → rechargement identique ; « Mur de son » en direct
  −8,6 LUFS, normalisation −5,4 dB → −14,0 ; export boucle 23,7 s, −16,2 LUFS ; démontage propre.
- Voix : worklet s41 en direct ≈ −5 dB sous le rendu hors ligne → VOICE_OFF = 0,55.
- Finition UI : transport sur une ligne dès 1280 px (options d'enregistrement dans un menu, mini-mètre
  master dans la barre d'onglets), requêtes de conteneur rattachées à `.s34` (cohérentes avec le mode
  compact JS < 760 px), plein écran : morceau ≤ 30 % de la hauteur, clavier réduit, éditeur défilant.
- Contrôles supplémentaires : piano roll (poser/allonger/déplacer/dupliquer/effacer au clavier),
  morceau (déplacer, répéter, boucle à la règle, double-clic = nouveau clip, 4 × annuler), micro
  (appareil factice de Chrome) → échantillon « user: », clavier d'ordinateur, largeurs 360→3840 en flux
  et plein écran : aucun défilement horizontal de page, 0 erreur console.
- Démos (hors ligne) : simple −16,2 · one drop −17,4 · dub −17,9 · ambiante −19,1 · tour −17,5 ·
  mur de son −8,6 LUFS (crête −2,8 dBFS).

- Morceau au téléphone (< 760 px, portrait et paysage) :
  - en-têtes réduits à 68 px (bande de couleur, nom sur deux lignes, pastilles M/S/● seulement si actives,
    vumètre) ; un tap ouvre la feuille de la piste : Muet / Solo / Armer (50 px), instrument, effets, nom,
    couleur, dupliquer, monter/descendre, supprimer. Le champ du nom vient après les boutons : le menu
    donne le focus au premier contrôle sans ouvrir le clavier du téléphone. Timeline ≈ 80 % de la largeur.
  - gestes (pointer events, `touch-action:none` gardé) : tap = choisir (et ouvrir le clip dans l'éditeur
    sans changer d'onglet) ; double tap = onglet Éditeur ; appui long 380 ms (+ vibration courte) puis
    glisser = déplacer, y compris vers une autre piste ; glisser sans attendre = défiler (inertie maison,
    reste vertical transmis à la page ou au plein écran) ; deux doigts = zoom horizontal autour du milieu
    des doigts (dessin direct via `zLive`, un seul setState à la fin) ; poignée dorée au bout du clip
    choisi = répéter/allonger ; glisser un clip près d'un bord fait défiler ; double tap dans le vide =
    nouveau clip ; règle : tap = départ, bande haute (16 px) = boucle. Un pincement ne choisit rien (choix au lever).
  - barre d'outils : + Piste, + Clip, zoom −/+, « Tout voir » (nouveau, aussi sur ordinateur), suivre ; en bas,
    barre d'actions du clip choisi (Éditer, dupliquer, rendre unique, boucler, supprimer, désélectionner),
    remplacée par une ligne d'aide quand rien n'est choisi (hauteur constante). Case « + » pointillée sur la
    piste choisie, au curseur, là où « Clip » créerait le clip.
  - hauteur de l'onglet Morceau : outils + règle 34 px + pistes 56 px + « + Piste » + barre, bornée à
    [300, min(600, fenêtre − 70)]. Plein écran étroit, onglet Morceau (`.is-song`) : le studio prend sa
    hauteur naturelle et le plein écran défile (avant : le clavier écrasait le morceau à ~30 px).
  - ordinateur : inchangé sauf « Tout voir », zoom des boutons centré, glisser en coordonnées de contenu
    (défilement automatique près des bords), Entrée = éditer le clip choisi.
  - contrôles (Chrome headless, `Input.dispatchTouchEvent`) : tap, double tap (clip → Éditeur ; vide → clip
    créé), appui long + glisser (−3 mesures ; vers la piste du dessus), glisser rapide sur un clip = défilement
    sans déplacement, lancer = inertie (200 → 290 px), pincement ×3 et ÷4,5, poignée (+2 mesures), boucle à la
    règle, défilement de page chaîné, défilement automatique ; largeurs 320/360/390/430/740×390/768/1280/1920
    et plein écran : 0 erreur console, aucun défilement horizontal de page ; tsc 0 erreur.
  - limites : pas de mini-carte ; pincement horizontal seulement ; pas de sélection multiple au doigt ;
    à essayer sur de vrais téléphones (iOS Safari : vibration absente, ressenti de l'inertie).

## Reste à faire / non vérifié
- Oreille humaine (timbres, clics éventuels), vrai clavier MIDI, vrai micro, Safari/Firefox.
- FM et piano restent en nœuds Web Audio natifs (plus coûteux que le synthé en worklet) ; gel de piste non fait.
- Page : les trois paragraphes « Comment l'utiliser… » sont à remplacer (texte proposé dans le rendu).
- Build de production (`scripts/build-son-viz.sh`) non lancé (hors périmètre).

## MIDI commun (lot M8)
- `components/S34Studio.tsx` : l'accès Web MIDI propre à S34 est remplacé par `useMidi("S34", …)` de `shared/midi.ts`
  (noteOn/noteOff → `liveOn`/`liveOff` avec la clé `midi<note>` comme avant ; pédale via `sustain` → `setKbd({sustain})`).
  État « MIDI » du clavier virtuel dérivé de `useMidiState()` ; le bouton appelle `focusMidi("S34")` + `enableMidi()`
  (il n'éteint plus l'accès : il est commun à la page). Ajout de `hint`.
- `shared/s34-ui-keys.tsx` : ancien hook `useMidi` supprimé (deux accès se seraient volé `onmidimessage`).
- Pitch bend et molette non branchés : les voix (`Voice`) n'ont pas de réglage de hauteur après démarrage.
- `midi/S34.md` écrit.
