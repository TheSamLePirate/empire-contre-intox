# Système de design — Codex scientifique impérial (Voie A)

Référence opérationnelle pour les pages de dossier. Le système complet est décrit
dans `AGENTS.md` (« Style visuel ») ; ce fichier rassemble les éléments qu'on
**copie/colle** et les pièges qu'on a appris à éviter.

> **Méthode la plus rapide et la plus fiable :** copier le `<style>` complet et la
> structure d'un dossier récent et abouti — **`ymir-lalie/esclavage/index.html`**
> (le plus évolué : framework codex + figures + dataviz) ou
> `ymir-lalie/ancetres-genetiques/index.html` — puis adapter les **accents
> secondaires** et le contenu. Ne pas réécrire le CSS de zéro.

---

## 1. Jetons de couleur (`:root`)

```css
--void:#050811; --abyss:#070c1a; --navy:#0e1a2e;
--ink:#f4ecd8; --parch:#e7dcc1; --muted:#c0b59a; --soft:#8f8c78;
--gold:#d6ac55; --gold-bright:#f3d98a; --gold-deep:#9c7228;
--line:rgba(214,172,85,.20);   /* filets or */
--line-2:rgba(244,236,216,.10); /* filets neutres */
--glass:rgba(7,12,26,.72);
--shadow:0 40px 120px rgba(0,0,0,.55);
--serif:"Fraunces",Georgia,"Times New Roman",serif;   /* corps */
--roman:"Cinzel",Georgia,serif;                       /* titres/labels/nav, MAJUSCULES */
--max:1180px; --ease:cubic-bezier(.22,1,.36,1);
--hero:url("assets/<nom>-hero.png");
```

Polices (Google Fonts) :
`Cinzel:wght@400;500;600;700;800;900` + `Fraunces:ital,opsz,wght@0,9..144,300..700;1,9..144,300..600`.
**INTERDITS :** Inter, Roboto, Arial, Space Grotesk, polices système.

### Accent(s) secondaire(s) — UN par dossier, en écho au hero
Chaque dossier ajoute 1 (parfois 2–3) accents thématiques. Exemples réels :
- Édiacarien : `--verd #3a8f86`, `--algae #9fbf6e`
- Ancêtres génétiques : `--helix #4aa6b8`, `--rose #d78a8a`
- Politique 2026 : `--civic #5b8fb0`, `--rep #c76b62`, gauche/droite codés couleur
- Esclavage : `--ocean #3f6b78`, `--ember #b3503e`, `--iron #7c8794`

Les encadrés (`.science-block`, `.question-block`…) reprennent ces accents.

---

## 2. Structure de page (ordre)

```
.atmos / .grain / .frame / .progress-top      (atmosphère fixe)
header.hero (#top)   eyebrow « Dossier N · … » + h1 .foil + lead + actions + signal-board
nav.topbar (sticky)  sceau ECI + lien Accueil + nav ancres + .progress + mobile-menu
main#transcription
  section.intro-band (#…)        manifesto + timeline (fil conducteur)
  section.learning-panel          3 objectifs pédagogiques
  [VISUEL pleine largeur optionnel : frise interactive…]
  [section.act-band si dossier multi-parties → « Partie I/II/III »]
  section.chapter (×N)            chapter-head (kicker + h2 + chapter-number) + .transcript (.prose + aside.side-note)
  section.credit-band             avatars + « Réalisé par … »   (après le sommaire)
  …chapitres…
  section.closing                 phrase de clôture
  section.collective-footer       sceau ECI + texte + actions + devise « Veritas omnia vincit »
footer > main                     note technique courte
script                            progression + nav active + mobile menu + REVEAL (voir §4)
```

Composants prêts (classes) : `.script-block`, `.science-block` (accent), `.question-block`
(accent), `.lesson-block`, `.dialogue-block` (citations orales du live), `.article-noir`
(articles de loi cités), `.dtable` (tableaux), `.pillar` (sommaire), `.chapter-figure`
(image + figcaption), `.sub` (sous-titres), `.group-title`.

**Encadré « Anti-intox »** = un `.science-block` (ou `.side-note`) qui porte les
**nuances vérifiées** (fourchettes, dates exactes, « estimation », corrections
d'erreurs factuelles) SANS modifier le texte transcrit. Les **coquilles** ne s'y
commentent jamais : elles se corrigent en silence et se consignent dans
`coquilles.md` (SKILL.md, « Coquilles »).

---

## 3. Chemins relatifs (depuis `equipe/<dossier>/index.html`)

| Cible | Depuis `equipe/dossier/` (folder) | Depuis `equipe/page.html` (fichier) |
|---|---|---|
| Index racine | `../../index.html` | `../index.html` |
| Sceau ECI | `../../ymir-lalie/assets/logo-eci.jpg`* | `../ymir-lalie/assets/logo-eci.jpg` |
| Avatars (copiés dans le dossier) | `lalie.jpeg`, `ymir.jpeg`, … | `../lalie.jpeg` |
| Hero / images | `assets/<nom>-hero.png` | `assets/<nom>-hero.png` |
| Sources | `../../sources/sources.html` | `../sources/sources.html` |

\* Si le dossier est dans `ymir-lalie/<dossier>/`, le sceau est à `../assets/logo-eci.jpg`.
**Toujours** copier les avatars de l'équipe dans le dossier (ne pas pointer ailleurs).

---

## 4. ⚠️ CORRECTIF CRITIQUE — révélation au défilement des sections hautes

Le bug qui nous a piégés : l'`IntersectionObserver` avec `threshold: 0.12` ne se
déclenche **jamais** sur une section plus haute que ~8× la fenêtre (un chapitre
qui contient tout un transcript). Résultat : la section reste à `opacity:0` →
**invisible**. Toujours utiliser ce JS (threshold **0** + filet de sécurité) :

```js
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
}, { threshold: 0, rootMargin: "0px 0px -6% 0px" });
document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

// Filet de sécurité : toute section .reveal restée masquée dont le haut a
// dépassé 90 % de la fenêtre est révélée (cas des sections très hautes).
function revealTall() {
  const vh = window.innerHeight;
  document.querySelectorAll(".reveal:not(.in)").forEach((el) => {
    if (el.getBoundingClientRect().top < vh * 0.9) { el.classList.add("in"); io.unobserve(el); }
  });
}
document.addEventListener("scroll", revealTall, { passive: true });
window.addEventListener("resize", revealTall, { passive: true });
revealTall();
```

Et garder le `@media (prefers-reduced-motion:reduce)` qui force `.reveal{opacity:1}`.

**Vérifier en navigateur** (Chrome headless via playwright-core, channel:'chrome')
que les chapitres les plus hauts reçoivent `.in` et `opacity:1`.

---

## 5. Dataviz SVG interactives (optionnel mais fort)

On peut illustrer le propos avec des SVG faits main, **dans le langage codex** et
**factuellement exacts**. Patterns éprouvés (cf. esclavage) :

- **Carte / réseau cliquable** (commerce triangulaire) : nœuds + jambes (path) ;
  une `path.hit` transparente large pour cliquer, une `path.route` visible, une
  `path.flow` (dash animée). JS : `.active` sur la jambe + carte + panneau détail.
- **Frise chronologique** : nœuds générés en JS, bande de fond segmentée (couleur =
  état réel par intervalle), `data` = `{année, type, titre, desc}`.
- **Graphique en barres** : valeurs **qualitatives** clairement étiquetées si les
  chiffres exacts varient.
- **Schéma à curseur** (plan du Brookes) : un toggle modifie un paramètre et
  recalcule l'affichage — sert à rendre un encadré « anti-intox » interactif.

Règles : `role`/`tabindex`/`focus` pour l'accessibilité ; couper les animations en
`prefers-reduced-motion` ; aucune dépendance externe ; sujets sensibles =
**représentation abstraite et digne** (jamais de corps suppliciés, jamais de gore) ;
toujours une légende de source + une note « schématique / qualitatif » si simplifié.
CSS/JS de référence : copier depuis `ymir-lalie/esclavage/index.html` (blocs `.viz`).

---

## 6. Règles de contenu & dignité

- Transcription **visible et intégrale** ; jamais réduite à un résumé.
- Ne pas corriger le texte transcrit (sauf coquilles évidentes : `$CO_2$`→CO₂,
  accents, espaces, fautes de frappe manifestes, noms propres mal transcrits) —
  corriger **sans le dire dans la page**, et **consigner** chaque correction dans
  `<equipe>/<dossier>/coquilles.md` (la seule trace).
- Préfixes de numérotation et libellés de titres : **garder le verbatim** (c'est
  ce qui fait échouer `check-coverage.py`).
- Marqueurs de prudence : fourchettes, « probablement », « selon les estimations ».
- Sujets sensibles (esclavage, mémoire, religion, politique) : registre **grave,
  respectueux, non moralisateur, non partisan** ; encadrés « anti-intox » factuels.
- **Prose des encadrés, notes de marge, intro, « Se lit »** : le codex est
  cérémoniel par son *design* (or, capitales, devise), pas par sa prose. Le texte
  pédagogique dit ce qu'il veut dire : phrase littérale quand elle existe, pas de
  métaphore décorative (« un curseur qu'on tourne » pour « un paramètre qu'on fait
  varier »), pas de formule qui met en scène l'auteur plutôt que l'idée. Une
  métaphore traîne des connotations qu'on ne contrôle pas ; un encadré anti-intox
  doit être exact avant d'être beau.

---

## 7. ⚠️ OBLIGATOIRE — Formules mathématiques en LaTeX (KaTeX), écrites ET expliquées

**Règle :** dès qu'un dossier énonce, rappelle ou a besoin d'expliquer une formule
(équation prononcée à l'oral — « E égale m c carré » —, loi physique, réaction
chimique, relation utile à rappeler), elle doit être **rendue en vrai LaTeX via
KaTeX** *et* **expliquée** (variables + sens physique). Jamais de formule laissée
en texte brut ASCII/Unicode (`P = (1/2) m_dot v_e²`, `dP/dV = |ψ|²`) : on la
typographie. Deux niveaux :

- **inline** `.imath` — une formule glissée au fil de la phrase (à l'endroit exact
  où l'oral la prononce) ;
- **bloc expliqué** `.formula-block` — une stèle gravée (titre + formule(s) en
  display + note explicative) pour chaque formule importante, à sa **première
  occurrence**. Les occurrences suivantes peuvent rester en `.imath`.
- **lecture orale** `.fb-say` — dans chaque `.formula-block`, entre la formule et
  sa note : **comment la formule se dit en français**. OBLIGATOIRE, voir **d bis**.
- **symboles survolables** — chaque symbole d'un bloc ou d'une formule du texte
  affiche sa définition et son unité ; chaque bloc a « Ce qu'elle dit » et sa rangée
  « Les symboles ». OBLIGATOIRE, voir **g** et `reference/formules-symboles.md`.

Exemple de référence déjà livré : `provoxys/Artemis2.html` (Voie B, accents orange)
et `jorge-zalex/elements.html` (Voie A, accents or).

### a) Charger KaTeX (dans le `<head>`, après les Google Fonts)
```html
<!-- KaTeX — rendu des vraies formules mathématiques -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" crossorigin="anonymous">
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js" crossorigin="anonymous"></script>
```

### b) Script de rendu (juste avant `</body>`)
```html
<script>
  function renderMath() {
    document.querySelectorAll(".imath[data-tex], .formula[data-tex]").forEach((node) => {
      const tex = node.getAttribute("data-tex");
      const display = node.classList.contains("formula");
      if (window.katex) {
        // trust : \htmlData porte les symboles survolables (g) ; sans lui, KaTeX l'affiche en rouge
        try { katex.render(tex, node, { throwOnError: false, displayMode: display,
          trust: c => c.command === "\\htmlData", strict: c => c === "htmlExtension" ? "ignore" : "warn" }); return; }
        catch (e) { /* repli ci-dessous */ }
      }
      node.textContent = tex; // repli lisible si KaTeX indisponible
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", renderMath);
  else renderMath();
  window.addEventListener("load", renderMath); // filet de sécurité (CDN lent)
</script>
```

### c) CSS — Voie A (codex/or). En Voie B, remplacer `--gold*` par les accents de la page hôte.
```css
/* Inline : formule au fil du texte */
.imath { display:inline-block; line-height:1; vertical-align:-.16em; }
.imath .katex { font-size:1.02em; color:var(--gold-bright); }
.imath:empty { display:none; }
/* Bloc « stèle gravée » : formule rappelée ou expliquée */
.formula-block { margin:26px 0; position:relative; border:1px solid var(--line); border-radius:3px; overflow:hidden;
  background:
    radial-gradient(120% 140% at 0% 0%, rgba(214,172,85,.12), transparent 55%),
    radial-gradient(120% 140% at 100% 100%, rgba(95,210,230,.07), transparent 55%),
    linear-gradient(180deg, rgba(14,26,46,.58), rgba(7,12,26,.66));
  box-shadow:var(--shadow); }
.formula-block::before { content:""; position:absolute; inset:0; pointer-events:none;
  background-image:linear-gradient(rgba(214,172,85,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(214,172,85,.05) 1px, transparent 1px);
  background-size:38px 38px; opacity:.5; }
.formula-block > * { position:relative; z-index:1; }
.formula-block .fb-head { display:flex; align-items:center; gap:12px; padding:11px 22px; border-bottom:1px solid var(--line);
  background:rgba(5,8,17,.42); font-family:var(--roman); font-size:.62rem; font-weight:700; letter-spacing:.24em; text-transform:uppercase; color:var(--gold); }
.formula-block .fb-head::before { content:"ƒ"; display:inline-flex; align-items:center; justify-content:center; width:22px; height:22px; flex:none;
  border:1px solid var(--gold); border-radius:50%; font-family:var(--serif); font-style:italic; font-size:13px; letter-spacing:0; color:var(--gold-bright); background:rgba(214,172,85,.08); }
.formula-block .fb-head .fb-tag { margin-left:auto; color:var(--soft); letter-spacing:.14em; }
.formula { display:block; margin:0; padding:24px 22px; text-align:center; overflow-x:auto; }   /* cible KaTeX display */
.formula .katex { font-size:1.42rem; color:var(--gold-bright); }
.formula + .formula { padding-top:0; }
.formula:empty { display:none; }
.formula-block .fb-note { padding:2px 22px 18px; margin:0; font-family:var(--serif); font-size:.96rem; line-height:1.62; color:var(--muted); }
.formula-block .fb-note b { color:var(--ink); font-weight:600; }
.formula-block .fb-note .imath .katex { font-size:1em; color:var(--quanta); }
/* Lecture orale « Se lit » — OBLIGATOIRE dans chaque .formula-block (voir d bis) */
.formula-block .fb-say { margin:0 22px 16px; padding:11px 15px; display:flex; flex-wrap:wrap; align-items:baseline; gap:6px 12px;
  border:1px solid var(--line); border-left:2px solid var(--gold-deep); border-radius:2px; background:rgba(5,8,17,.40); }
.formula-block .fb-say .say-k { flex:none; font-family:var(--roman); font-size:.58rem; font-weight:700; letter-spacing:.22em;
  text-transform:uppercase; color:var(--gold); }
.formula-block .fb-say .say-t { flex:1 1 260px; min-width:0; font-family:var(--serif); font-style:italic; font-size:.98rem;
  line-height:1.62; color:var(--parch); overflow-wrap:break-word; }
.formula-block .fb-say .say-t b { font-style:normal; color:var(--ink); font-weight:600; }
.formula-block .fb-say .say-x { display:block; margin-top:7px; font-style:normal; font-size:.86rem; line-height:1.56; color:var(--soft); }
.formula-block .fb-say .say-x b { color:var(--muted); font-weight:600; }
.formula-block .fb-say .say-x .imath .katex { font-size:1em; color:var(--muted); }
.formula + .fb-say { margin-top:-2px; }
@media (max-width:640px){ .formula .katex{ font-size:1.12rem; } .formula-block .fb-head{ padding:10px 16px; } .formula,.formula-block .fb-note{ padding-left:16px; padding-right:16px; } .formula-block .fb-say{ margin-left:16px; margin-right:16px; } }
```

### d) Markup
```html
<!-- inline, à l'endroit exact où l'oral prononce la formule -->
… la puissance se calcule par <span class="imath" data-tex="P=\tfrac12\,\dot m\,v_e^{2}"></span> où …

<!-- bloc expliqué (titre + 1..n formules display + note variables/sens) -->
<div class="formula-block">
  <div class="fb-head">Équation de vis-viva <span class="fb-tag">Mécanique orbitale</span></div>
  <div class="formula" data-tex="v=\sqrt{\mu\left(\dfrac{2}{r}-\dfrac{1}{a}\right)}"></div>
  <p class="fb-say"><span class="say-k">Se lit</span><span class="say-t">«&nbsp;v égale racine de mu, facteur de deux sur r moins un sur a&nbsp;»<span class="say-x">Le signe <b>√</b> se dit «&nbsp;racine de&nbsp;» et couvre tout ce qui passe sous sa barre&nbsp;; <b>μ</b> est un mu.</span></span></p>
  <p class="fb-note">Vitesse <b>v</b> à la distance <b>r</b>, sur une orbite de demi-grand axe <b>a</b>,
     avec <span class="imath" data-tex="\mu=GM"></span> le paramètre gravitationnel. …</p>
</div>
```
- `katex.render` **remplace** le contenu du nœud : le titre/la note vont dans
  `.fb-head` / `.fb-note` (frères), **jamais** dans le `.formula[data-tex]`.
- Note **fidèle** : n'expliquer que des valeurs présentes dans le transcript ou des
  constantes standard ; ne jamais inventer un chiffre. Si la page d'origine porte
  une coquille de formule, la **corriger** sans commentaire et la consigner dans
  `coquilles.md` (cf. §6).

### d bis) Lecture orale « Se lit » (OBLIGATOIRE)

Une formule affichée est muette pour qui ne fréquente pas les intégrales : on voit
`∂`, `Tr`, `ħ`, `k_B`, `T̄` sans savoir quel son mettre dessus. **Chaque
`.formula-block` porte donc sa lecture orale**, entre la formule et sa note.
Gabarit : `provoxys/entropie/index.html` (Dossier XXV), 16 blocs.

Deux niveaux dans la même ligne :

- **`.say-t`** — la phrase telle qu'on la dirait, entre guillemets français. On lit
  de gauche à droite, sans jargon : « égale », « moins », « sur », « somme sur i »,
  et « **le tout sur T** » quand le numérateur est composé (ça dit où il s'arrête).
- **`.say-x`** — la glose des symboles qui se confondent ou se prononcent mal. C'est
  là que se règlent les pièges : le `d` droit (« dé ») contre le `δ` (« delta »)
  contre le `Δ` ; le `∂` qui se dit **« d rond »** et jamais « delta » ; `Tr`
  (« trace », pas « T R »), `ħ` (« h barre »), `k_B` (« ka bé »), `log₂` (« log base
  deux »), `c³` (« c cube »), la barre de moyenne `T̄` (« T barre »).

Règles :

- **une ligne par `.formula-block`, sans exception** ; un bloc à plusieurs formules
  reçoit une seule ligne qui les enchaîne, séparées par « ; » ;
- **du français écrit normalement, jamais de phonétique** — « êta », pas « /ˈeːta/ » ;
- **les `.imath` inline n'en reçoivent pas** : une prononciation par symbole en cours
  de phrase rend le texte illisible. Le dire dans le récapitulatif final plutôt que
  de laisser croire à un oubli ;
- **un symbole formé d'un caractère combinant se met en KaTeX**, pas en Unicode :
  `T̄` (T + U+0304) se rend mal en Fraunces, le macron chevauche l'espace suivante →
  `<span class="imath" data-tex="\bar{T}"></span>` ;
- la glose reste **calme** : `--soft`, non italique, son KaTeX en `--muted`, pour ne
  pas rivaliser avec l'or de la formule ;
- la lecture suit **l'ordre du symbole**, pas celui de l'idée : `T̄_chaud` se dit
  « T barre chaud », parce que la barre porte sur le T ;
- en **Voie B**, même exigence avec les jetons de la page hôte : le libellé dans sa
  police de titrage, la phrase dans sa police de lecture, le filet dans son accent.
  C'est la ligne qui est obligatoire, pas l'or.

### e) Vérifier (obligatoire) — 0 erreur de rendu
```bash
# équilibrage accolades + \left/\right (rapide)
npm run -s py -- - <<'PY'
import re,html
s=open("<equipe>/<dossier>/index.html",encoding="utf-8").read()
for t in re.findall(r'data-tex="([^"]*)"',s):
    u=html.unescape(t)
    assert u.count("{")==u.count("}"), u
print("accolades OK")
PY
# rendu réel de CHAQUE expression (échoue si une formule est invalide)
cd /tmp && mkdir -p kx && cd kx && npm i katex@0.16.11 --no-save --silent && node -e '
const fs=require("fs"),katex=require("katex");
const s=fs.readFileSync(process.argv[1],"utf8");
const dec=t=>t.replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,"\"");
let n=0,bad=0;for(const m of s.matchAll(/data-tex="([^"]*)"/g)){n++;try{katex.renderToString(dec(m[1]),{throwOnError:true,trust:c=>c.command==="\\htmlData",strict:c=>c==="htmlExtension"?"ignore":"warn"});}catch(e){bad++;console.log("FAIL:",m[1]);}}
console.log(`rendered ${n}, ${bad} failures`);' <chemin absolu>/index.html
```
Compter aussi les lectures orales — le compte doit tomber juste :

```bash
grep -c 'class="fb-say"' <equipe>/<dossier>/index.html
grep -c 'class="formula-block"' <equipe>/<dossier>/index.html   # les deux nombres sont égaux
```

Boucler jusqu'à **0 failure**. `check-coverage.py` reste vert : `data-tex` est un
attribut, son contenu n'est pas du texte rendu — le verbatim transcrit autour reste
intact (on **enveloppe** la formule, on ne la supprime pas).

### f) Aide-mémoire LaTeX (constructions KaTeX éprouvées sur ces dossiers)
`\dfrac{a}{b}` · `\tfrac12` · `\sqrt{}` · `x^{2}` `x_{n}` · `\Delta v` · `\propto`
· `\rightarrow` `\Longrightarrow` `\xrightarrow{\ \text{électrolyse}\ }` ·
indices nucléaires `{}^{A}_{Z}\mathrm{X}` · `\bar{\nu}_e` · `\hat{H}\psi=E\psi` ·
`\bigl|\psi\bigr|^{2}` · `\sum_{\ell=0}^{n-1}` · `\underbrace{…}_{\text{…}}` ·
`\mathrm{kg}` pour les unités · décimales françaises `931{,}5` (la virgule entre
accolades garde l'espacement correct). Lettres grecques : `\mu \nu \lambda \psi
\alpha \beta \gamma \Phi \Omega`.

### g) Symboles survolables, « Ce qu'elle dit », rangée des symboles (OBLIGATOIRE)

Une fois les formules écrites (a → e), elles deviennent **survolables** : chaque symbole
affiche sa définition, son unité et un ordre de grandeur (souris, toucher, clavier), chaque
bloc reçoit **« Ce qu'elle dit »** (`.fb-dit`) après « Se lit » puis la rangée **« Les
symboles »** (`.fb-syms`), et chaque lettre des `.imath` reçoit sa fiche selon son contexte.

- **Rien à écrire à la main dans la page** : les données vont dans `<dossier>/symboles.md`,
  et `scripts/formules-symboles.py` annote la page (TeX en `\htmlData{sym=…}`, blocs, table
  `#symtab`, liens vers `assets/eci-formules.css/.js`).
- **Composant commun** `assets/eci-formules.css` + `assets/eci-formules.js` : ne jamais le
  recopier dans une page. Accent du dossier : `:root{ --fx-rgb: R, G, B; }` (défaut : or clair).
- Garder **`class="formula-block"` exact** : le composant marque le bloc par l'attribut
  `data-fsym`, pas par une classe (sinon les comptes de `verify-dossier.py` tombent à 0).
- Guide complet — format de `symboles.md`, règles de rédaction, contexte des formules du
  texte, agents en parallèle, relecture, pièges : **`reference/formules-symboles.md`**.
  Référence vivante : `provoxys/son/index.html`.

---

## 8. ⚠️ Barre de nav qui déborde (chapitres nombreux/longs)

Symptôme : avec beaucoup de chapitres (ou des libellés longs), la `.nav` sticky
**pousse la barre au-delà du conteneur** → débordement horizontal de la page.
Cause : la `.nav` (flex de liens `nowrap`) n'est **pas contrainte en largeur**,
donc son `overflow-x:auto` ne s'active jamais et elle s'étale.

**Correctif (toujours appliquer à `.nav`)** — la rendre flexible et bornée, avec
un fondu sur les bords qui rend le scroll horizontal intentionnel :

```css
.nav {
  display:flex; gap:2px; overflow-x:auto; scrollbar-width:none;
  flex:1 1 auto; min-width:0; -webkit-overflow-scrolling:touch;     /* ← la clé */
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 16px,#000 calc(100% - 16px),transparent);
  mask-image:linear-gradient(90deg,transparent,#000 16px,#000 calc(100% - 16px),transparent);
}
```

En complément : **raccourcir les libellés** de nav — « Le bulletin de l'IFAN » →
« IFAN », « La route de l'horreur » → « La route », « L'envers du décor » →
« Coulisses »… En `@media (max-width:720px)`, la nav passe déjà en `display:none`
au profit du bouton « Menu » — ne pas y toucher.

**Vérifier en navigateur** (toutes largeurs 1280 → 768 px) :
`document.documentElement.scrollWidth - clientWidth === 0` (aucun débordement) ;
la nav doit scroller **dans** la barre, pas pousser la page.

---

## 9. ⚠️ OBLIGATOIRE — Bloc grands écrans `<style id="eci-wide-style">`

Le codex tient dans `--max: 1180px`. Sans correctif, sur un écran 2560 ou 3840 px
la page n'occupe plus que **40 à 45 %** de la largeur : les deux tiers de l'écran
sont vides. Chaque page publiée porte donc, **juste avant `</head>`** (après ses
propres `<style>`, pour gagner la cascade — même convention que
`<style id="eci-license-style">`), ce bloc, à **copier tel quel** :

```html
  <style id="eci-wide-style">
  /* ——— Grands écrans : reprendre la largeur perdue, jusqu'au 4K ———
     La page s'élargit ET le texte grossit, ensemble : la colonne de lecture garde
     sa mesure (~100 signes), la largeur gagnée va à la marge savante et aux
     visuels, qui débordent la colonne de texte au-delà de 1800 px. */
  @media (min-width:1440px){
    :root{ --max:1300px; }
    .transcript{ grid-template-columns:minmax(0,1fr) minmax(300px,430px); gap:52px; }
    .hero-inner{ grid-template-columns:minmax(0,1fr) minmax(280px,380px); }
    .intro-band{ grid-template-columns:minmax(0,1.05fr) minmax(300px,.95fr); }
  }
  @media (min-width:1800px){
    :root{ --max:1420px; }
    html{ font-size:17px; }
    .transcript{ grid-template-columns:minmax(0,1fr) minmax(320px,470px); gap:58px; }
    .hero-inner{ grid-template-columns:minmax(0,1fr) minmax(300px,410px); }
    .viz-section{ width:min(100vw - 72px,1720px);
                  margin-inline:calc((100% - min(100vw - 72px,1720px)) / 2); }
  }
  @media (min-width:2200px){
    :root{ --max:1560px; }
    html{ font-size:18.5px; }
    .transcript{ grid-template-columns:minmax(0,1fr) minmax(340px,530px); gap:64px; }
    .hero-inner{ grid-template-columns:minmax(0,1fr) minmax(320px,440px); }
    .viz-section{ width:min(100vw - 96px,2040px);
                  margin-inline:calc((100% - min(100vw - 96px,2040px)) / 2); }
  }
  @media (min-width:2800px){
    :root{ --max:1820px; }
    html{ font-size:20px; }
    .transcript{ grid-template-columns:minmax(0,1fr) minmax(380px,700px); gap:74px; }
    .hero-inner{ grid-template-columns:minmax(0,1fr) minmax(340px,470px); }
    .viz-section{ width:min(100vw - 120px,2360px);
                  margin-inline:calc((100% - min(100vw - 120px,2360px)) / 2); }
  }
  </style>
```

Les quatre paliers en un coup d'œil (tout est déjà dans le bloc ci-dessus) :

| Palier | `html font-size` | `--max` (dossier) | `.transcript` (lecture / marge) |
|---|---|---|---|
| ≥ 1440 px | 16 px (défaut) | 1300 px | 1fr / 300–430 px |
| ≥ 1800 px | 17 px | 1420 px | 1fr / 320–470 px |
| ≥ 2200 px | 18,5 px | 1560 px | 1fr / 340–530 px |
| ≥ 2800 px | 20 px | 1820 px | 1fr / 380–700 px |

### Pourquoi le texte grossit en même temps

C'est le point qui fait tout marcher. Élargir seul allongerait la ligne au-delà du
lisible ; grossir seul gaspillerait encore l'écran. En faisant les deux **par le même
palier**, la colonne reste autour de **100 signes** à 1440 comme à 3840 px, et tout est
simplement plus grand. La colonne de lecture ne doit **jamais** absorber la largeur
gagnée : elle va à `.side-note` (marge savante) et aux visuels.

`html{font-size}` plutôt que `.prose p{font-size}` : les tailles internes des pages
sont en `rem`, donc tout suit proportionnellement. Redéfinir `.prose p` écraserait au
passage `.article-noir p` et consorts (même spécificité, bloc plus tardif) et
aplatirait les différences de la charte.

### L'accueil a ses propres paliers (cinq, pas quatre)

`index.html` n'est pas une colonne de lecture mais une **grille de cartes** : il ne
partage donc **ni** l'escalier des dossiers **ni** leur nombre de paliers. Il en a
**cinq**, avec un dernier à 3200 px que les dossiers n'ont pas, et sa propre échelle de
corps. Valeurs mesurées dans le navigateur sur `index.html` :

| Viewport | `--max` | `html font-size` | `.dossiers` (`minmax`) | Colonnes réelles |
|---|---|---|---|---|
| ≥ 1440 px | 1340 px | 16 px | (héritée) | 4 |
| ≥ 1800 px | 1660 px | 17 px | `min(360px,100%)` | 4 |
| ≥ 2200 px | 1960 px | 18 px | `min(400px,100%)` | 4 |
| ≥ 2800 px | 2300 px | 19 px | `min(430px,100%)` | 5 |
| ≥ 3200 px | 2700 px | 20 px | `min(470px,100%)` | 5 |

La grille **gagne des colonnes** au lieu d'étirer les cartes : 4 de 1440 à 2200 px,
5 à partir de 2800 px. Elle reste en `repeat(auto-fit, minmax(min(<N>px,100%),1fr))`,
et le `min(…,100%)` n'est pas décoratif (voir « Pièges » plus bas).

Si le hero de l'accueil change, **régénérer son aperçu social** :
`node scripts/generate-og-hero.mjs` → `assets/og-index.jpg`. L'accueil n'a pas d'image
hero statique, l'`og:image` est un rendu de son hero CSS.

### Pour un nouveau dossier

**Copier le bloc d'un dossier récent** (`ymir-lalie/esclavage/index.html`) **sans le
modifier** — c'est un bloc unique, identifiable, injectable en série, exactement comme
`<style id="eci-license-style">`.

Une page dont le conteneur n'est **pas** `--max` — identité invitée (voie B), page-outil,
compagnon embarqué — reçoit le **même escalier appliqué à *son* conteneur**
(`.container`, `.wrap`, `--maxw`…). Ce sont les paliers qui sont obligatoires, pas le nom
de la variable.

### Recentrer un débordement sans casser la page

`margin-inline: calc((100% - <largeur>) / 2)` — **pas** `left:50% + transform`, ni
`margin-left:50%` : ces variantes créent un défilement horizontal parasite. La largeur
reste `min(100vw - <gouttière>, <plafond>)` : la gouttière garantit qu'on ne dépasse
jamais la fenêtre.

### Pièges (déjà rencontrés)

- `repeat(auto-fit, minmax(380px,1fr))` impose une colonne plus large que l'écran sous
  ~412 px → toujours `minmax(min(380px,100%),1fr)`.
- `white-space:nowrap` sur une pastille de section longue → déborde à 390 px.
- Barre de navigation en `flex` sans `flex-wrap` sur mobile → le lien de droite est rogné.
- Chaîne technique non sécable dans un paragraphe → `overflow-wrap:break-word`.

### Contrôle avant de conclure

À **360 / 768 / 1280 / 1920 / 2560 / 3840 px** :

```js
window.scrollTo(9999, 0); window.scrollX === 0   // aucun défilement horizontal
```

et aucun élément dont `getBoundingClientRect().right > clientWidth`, **sauf** à
l'intérieur d'un conteneur volontairement défilant (`.dtable-wrap`, `.formula`, `.nav`).

Et vérifier que la **ligne de lecture reste sous ~100 signes** aux grands paliers : c'est
tout l'intérêt de faire grossir le texte en même temps que la page. Si elle s'allonge,
c'est que la largeur gagnée est partie dans la colonne de texte au lieu de la marge.
