# Guide du débutant — devenir autonome sur Empire contre Intox

**Pour qui ?** Pour toi, si tu n'as jamais touché à l'informatique « de développeur » : pas de
code, pas de terminal, pas de GitHub. Ce guide part de zéro.

**À la fin, tu sauras :**

1. créer ton **compte GitHub** et comprendre à quoi il sert ;
2. brancher ton **assistant IA** (Claude, Codex ou Grok) sur le projet pour **créer un nouveau
   dossier** ;
3. **regarder ton dossier sur ton propre ordinateur** avant de l'envoyer, puis le proposer à
   Samlepirate qui le valide et le met en ligne ;
4. bonus : **créer ton propre site internet** en une phrase, hébergé gratuitement par GitHub.

> **Le principe de tout ce guide :** tu ne tapes presque jamais de commande. Tu **parles à ton
> assistant** en français, il fait le travail technique, et toi tu **regardes et tu décides**.
> Les phrases à lui dire sont fournies, prêtes à copier.

Temps à prévoir la première fois : **1 heure** (compte + installation). Ensuite, lancer un
dossier prend **10 minutes** de ton temps.

---

## 0. Six mots à connaître (et c'est tout)

| Mot | Ce que c'est, en vrai |
|---|---|
| **Dépôt** (*repository*, « repo ») | Un dossier de fichiers dont **chaque version est gardée**. Le site Empire contre Intox entier est un dépôt : `empire-contre-intox`. |
| **GitHub** | Le site web qui **héberge** les dépôts. Pense à un Google Drive pour projets, avec un historique parfait : on ne perd jamais rien, on sait qui a changé quoi. |
| **Cloner** | Télécharger une copie du dépôt sur ton ordinateur pour travailler dessus. |
| **Commit** | Une **sauvegarde nommée** (« Dossier Volcans : premier jet »). On peut toujours revenir à une sauvegarde précédente. |
| **Branche** | Une **copie de travail parallèle**. Tu travailles sur ta branche `dossier/volcans` ; le site en ligne (`main`) n'est pas touché tant que ton travail n'est pas validé. |
| **Pull Request** (« PR ») | Ta **proposition** : « voici mon dossier, peux-tu l'ajouter au site ? ». Samlepirate la relit, et s'il la valide, elle est fusionnée et part en ligne. |

Et un septième, pour le bonus : **GitHub Pages**, le service gratuit de GitHub qui transforme un
dépôt en **site internet** visible par tout le monde.

> **Tu ne peux rien casser.** Le site en ligne est protégé : personne, pas même toi par erreur, ne
> peut le modifier directement. Tout passe par une Pull Request que Samlepirate relit. Au pire, ta
> proposition est refusée — et on recommence.

---

## 1. Créer ton compte GitHub (10 minutes)

1. Va sur **https://github.com/signup**.
2. Donne ton adresse e-mail, choisis un mot de passe **solide et unique**, puis un **pseudo**
   (*username*). Ce pseudo sera visible publiquement et apparaîtra dans l'adresse de tes sites
   (`https://ton-pseudo.github.io/…`) : choisis-le court, sans espace, et que tu aimes bien.
3. Confirme ton adresse e-mail avec le code reçu.
4. **Plan gratuit** (*Free*) : il suffit largement.
5. **Active la double authentification** (*2FA*) : GitHub la demande de toute façon. Menu de ton
   avatar en haut à droite › **Settings** › **Password and authentication** › **Enable two-factor
   authentication**. Le plus simple : une application sur ton téléphone (Google Authenticator,
   Microsoft Authenticator, 1Password…).
   **Télécharge et garde les codes de secours** (*recovery codes*) dans un endroit sûr : sans eux,
   un téléphone perdu = compte perdu.
6. **Envoie ton pseudo GitHub à Samlepirate.** Il t'invitera sur deux dépôts :
   - `empire-contre-intox` — le site (public) ;
   - `empire-contre-intox-sources` — les transcripts et documents de travail (**privé**, rien n'y
     est publié).
7. **Accepte les deux invitations** : elles arrivent par e-mail, ou sur
   **https://github.com/notifications**. Une invitation expire au bout de 7 jours : si tu la rates,
   redemande-la.

✅ **C'est fait quand** tu vois les deux dépôts sur ta page d'accueil GitHub.

---

## 2. Choisir et installer ton assistant (15 minutes)

Il te faut un assistant **qui travaille sur ton ordinateur** (il lit et écrit des fichiers, lance
des programmes) — pas seulement une fenêtre de discussion. Trois choix :

| Assistant | Où le trouver | Abonnement | Notre avis |
|---|---|---|---|
| **Claude** (Anthropic) | Application **Claude Desktop** › onglet **Code** — https://claude.ai/download | Claude Pro ou Max | **Le plus simple pour débuter** : il a un navigateur intégré, il peut te montrer ton dossier lui-même. |
| **Codex** (OpenAI) | Application **Codex** (macOS, ou Microsoft Store sous Windows) | ChatGPT Plus ou Pro | Très bien aussi. **Il sait générer les images** des dossiers. |
| **Grok** (xAI) | Son outil en ligne de commande, s'il est disponible pour toi | Abonnement xAI | Possible, mais **moins rodé** sur ce projet : Claude et Codex ont une procédure toute prête (la « skill » `nouveau-dossier`), Grok doit la lire à la main. |

> ⚠️ **La discussion simple ne suffit pas.** Le site claude.ai ou chatgpt.com, dans le
> navigateur, ne peut pas travailler dans tes fichiers. Il faut **l'onglet Code de Claude
> Desktop**, **l'application Codex**, ou un outil en ligne de commande.

Installe l'application, connecte-toi avec ton compte, c'est tout pour l'instant.

---

## 3. Préparer ton ordinateur — l'assistant s'en charge (20 à 30 minutes)

Le projet a besoin de quelques outils (Git, Node.js, Python, GitHub CLI). **Tu ne les installes
pas toi-même : tu demandes à ton assistant.**

1. Ouvre ton assistant et, quand il te demande **dans quel dossier travailler**, choisis ton
   dossier **Documents**.
2. Copie-colle ce message :

   > Je suis débutant·e et je veux contribuer au projet Empire contre Intox.
   > Mon ordinateur est un **[Mac / PC Windows]**.
   > 1. Installe tout ce qu'il faut en suivant le guide d'installation du projet
   >    (https://github.com/TheSamLePirate/empire-contre-intox/blob/main/docs/INSTALL-WINDOWS.md
   >    pour Windows, `docs/INSTALL-MAC-LINUX.md` pour Mac).
   > 2. Connecte GitHub CLI à mon compte GitHub (`gh auth login`) : guide-moi quand il faudra
   >    que j'entre un code dans le navigateur.
   > 3. Clone `TheSamLePirate/empire-contre-intox` dans mon dossier Documents, puis
   >    `TheSamLePirate/empire-contre-intox-sources` dans son sous-dossier `a_traiter`.
   > 4. Lance `npm ci` puis `npm run doctor`, et répare jusqu'à « ✓ Poste prêt ».
   > Explique-moi chaque étape en une phrase simple.

3. Pendant l'installation :
   - ton ordinateur peut te demander ton **mot de passe de session** ou une **autorisation
     d'administrateur** (« Voulez-vous autoriser cette application à apporter des modifications ? ») :
     c'est normal, **c'est toi** qui le tapes ou qui cliques « Oui » — jamais l'assistant ;
   - l'assistant peut te demander la **permission** de lancer une commande : lis la phrase qui
     l'explique, et accepte si elle correspond à ce que tu as demandé ;
   - pour GitHub, il affiche un **code à 8 caractères** et ouvre une page web : colle le code,
     valide, c'est connecté.
4. **Dernière étape : rouvre ton assistant dans le bon dossier.** Ferme la session, puis ouvre-en
   une nouvelle en choisissant le dossier **`Documents/empire-contre-intox`**. C'est **toujours**
   dans ce dossier que tu travailleras sur le site : l'assistant y trouve tout seul les règles du
   projet (`AGENTS.md`) et la procédure de création d'un dossier.

✅ **C'est fait quand** l'assistant t'annonce « ✓ Poste prêt ».

---

## 4. Créer un nouveau dossier

### 4.1. Préparer ta matière

Il te faut :

- le **transcript** de ton live : le texte, dans un fichier `.txt` (un par partie si le live en a
  plusieurs) ;
- ton **avatar** : une image carrée, en `.jpeg` ;
- si tu les as : un titre envisagé, des notes, des liens, des idées d'expériences interactives.

### 4.2. Le dire à ton assistant

Ouvre ton assistant **dans le dossier `empire-contre-intox`** et écris (en adaptant) :

> Je veux créer un nouveau dossier à partir de mon live sur **les volcans**.
> 1. Mets à jour le projet (`git switch main`, `git pull`, et pareil dans `a_traiter`).
> 2. Crée la branche `dossier/volcans`.
> 3. Range mon transcript et mon avatar dans `a_traiter/volcans/` — les voici : **[glisse les
>    fichiers dans la fenêtre, ou donne leur emplacement]**.
> 4. Puis lance la skill `nouveau-dossier` sur ce transcript.
> Auteur : **[ton pseudo]**, équipe **[ton dossier d'équipe, par ex. provoxys]**.
> Titre envisagé : « … ».

Avec **Claude**, tu peux aussi taper directement `/nouveau-dossier` suivi du chemin du transcript.
Avec **Grok**, ajoute : « Lis d'abord `AGENTS.md` et `.claude/skills/nouveau-dossier/SKILL.md`, et
suis cette procédure à la lettre. »

### 4.3. Le laisser travailler

C'est **long** : **1 h 30 à 4 heures** pour un live d'une heure. L'assistant :

- conserve ta transcription **mot pour mot** et la découpe en chapitres ;
- **vérifie chaque fait** par des recherches et en note les sources ;
- ajoute la carte sur la page d'accueil, les formules, les images (ou leur description si ton
  assistant ne sait pas en générer) ;
- lance tous les contrôles automatiques.

Tu peux faire autre chose. Il ne s'arrête que pour une image délicate sur un sujet sensible, ou
pour te demander s'il peut **publier**.

> **Il s'est arrêté au milieu ?** (limite d'utilisation atteinte, fenêtre fermée…) Rouvre-le dans
> le même dossier et dis : « **Reprends le dossier volcans d'après `a_traiter/volcans/journal.md`** ».
> Il tient un journal exprès pour ça.

---

## 5. Voir ton dossier sur ton ordinateur, avant de l'envoyer

Ton dossier n'est **pas encore en ligne** : il est seulement sur ton ordinateur. C'est le moment
de le regarder tranquillement.

Dis à ton assistant :

> Lance l'aperçu du site (`npm run serve`) et montre-moi mon dossier.

Puis ouvre **http://127.0.0.1:8765/** dans ton navigateur. Cette adresse est **ton ordinateur
lui-même** : personne d'autre ne la voit. (Avec Claude Desktop, la page peut s'ouvrir directement
dans son navigateur intégré.)

**Ce que tu regardes, avec tes yeux de lecteur :**

- [ ] **Accueil** : la carte de ton dossier (image, numéro, titre, ton nom).
- [ ] **Ta page**, de haut en bas : le titre, chaque chapitre qui apparaît, les images, les
      formules lisibles (pas de code bizarre comme `\frac`).
- [ ] **Le pied de page** : ton nom, le sceau Empire contre Intox, la licence.
- [ ] **Sur téléphone** : rétrécis la fenêtre du navigateur — rien ne doit dépasser à droite.
- [ ] **Les sources** : http://127.0.0.1:8765/sources/sources.html, cherche le nom de ton sujet.

Quelque chose ne va pas ? **Dis-le simplement** : « Le titre du chapitre 3 est trop long »,
« l'image du hero ne correspond pas », « il manque mon co-auteur ». L'assistant corrige, tu
rafraîchis la page (`F5`, ou `Cmd + R` sur Mac).

Pour finir, demande : « **Lance `npm run precheck`** ». C'est exactement le contrôle que GitHub
fera sur ta proposition : s'il passe chez toi, il passera là-bas.

---

## 6. Proposer ton dossier à Samlepirate

Quand tout te plaît, dis :

> Publie mon dossier : commit sur ma branche, push, et ouvre la Pull Request avec le label
> `nouveau-dossier` (et `images-a-generer` s'il reste des images provisoires).
> Donne-moi le lien de la PR.

Ensuite :

1. **GitHub vérifie** automatiquement ta proposition (une dizaine de minutes). Sur la page de ta
   PR : une **coche verte** ✅ = tout va bien ; une **croix rouge** ❌ = un contrôle a échoué. Dans
   ce cas, dis à ton assistant : « La vérification de ma PR a échoué, regarde et corrige ».
2. **Samlepirate relit.** Il peut laisser des **commentaires** sur la PR. Dis alors à ton
   assistant : « Samlepirate a laissé des commentaires sur ma PR, lis-les et corrige ». Les
   corrections s'ajoutent toutes seules à la même PR.
3. **Il valide et fusionne** (*merge*). Ton dossier est en ligne sur
   **https://empire-contre-intox.com** quelques minutes plus tard. 🎉

Pour le dossier suivant : on repart de l'étape 4.2.

---

## 7. Bonus — ton propre site internet en une phrase

Maintenant que tu as un compte GitHub et un assistant installé, tu as **tout** ce qu'il faut pour
publier n'importe quel site, application ou expérience interactive — **gratuitement**, en
quelques minutes, sans rien y connaître. C'est **GitHub Pages**.

### Comment

Ouvre ton assistant dans un **nouveau dossier vide** (par exemple `Documents/mon-quiz-volcans`) et
dis par exemple :

> Crée-moi un **quiz interactif sur les volcans** : 10 questions, une jolie animation de lave à
> chaque bonne réponse, un score à la fin. Puis publie-le sur **GitHub Pages** : crée un dépôt
> public sur mon compte, pousse le site, active Pages, et donne-moi l'adresse.

Une à cinq minutes plus tard, ton assistant te répond par une adresse du type :

```
https://ton-pseudo.github.io/mon-quiz-volcans/
```

Envoie-la à qui tu veux : elle marche sur ordinateur et sur téléphone, pour tout le monde.

### Des idées

- une **simulation** (orbites des planètes, propagation d'une rumeur, chaîne alimentaire) ;
- une **frise chronologique** interactive pour ton prochain live ;
- un **jeu** éducatif, un **quiz**, une carte cliquable ;
- un **mini-site** personnel avec tes lives, tes liens, ta présentation ;
- un **outil** pour ta communauté (minuteur de live, tirage au sort, calculatrice).

### Le modifier ensuite

Rouvre l'assistant **dans le même dossier** et dis : « Ajoute un mode difficile et republie ».
L'adresse ne change pas ; la nouvelle version est en ligne une ou deux minutes plus tard.

### Ce qu'il faut savoir

- **Tout est public** : le site **et** son code. N'y mets **jamais** de mot de passe, de clé
  d'accès, ni d'informations personnelles (les tiennes ou celles des autres).
- **Sites « statiques » seulement** : pages, animations, jeux, simulations, tout ce qui tourne dans
  le navigateur. Pas de base de données ni de comptes utilisateurs côté serveur.
- **Ces sites sont à toi**, sur ton compte : ce ne sont pas des dossiers Empire contre Intox. Un
  bel atelier pourra le devenir plus tard — parles-en à Samlepirate.
- Limites généreuses (sites de 1 Go maximum) : largement assez pour des projets comme ceux-là.

---

## 8. En cas de souci

| Ça arrive | Que faire |
|---|---|
| « J'ai peur de tout casser » | Impossible : le site en ligne est protégé, tout passe par une PR relue. |
| L'assistant demande une permission | Lis la phrase. Si elle correspond à ce que tu as demandé, accepte. Sinon, refuse et demande-lui d'expliquer. |
| L'assistant te demande un mot de passe à taper **dans la conversation** | **Ne le donne jamais.** Les mots de passe se tapent dans la fenêtre du système ou de GitHub, pas dans la discussion. |
| Limite d'utilisation atteinte | Attends la remise à zéro, puis « Reprends le dossier X d'après son journal ». |
| « Conflit » au moment de la PR | Quelqu'un a publié un autre dossier entre-temps. Dis : « Mets ma branche à jour avec main et résous les conflits en régénérant le RSS et les empreintes ». |
| La page d'aperçu ne s'affiche pas | Dis : « L'aperçu ne marche pas, relance `npm run serve` ». Ne double-clique pas sur le fichier `.html` : certaines parties ne marchent qu'avec l'aperçu. |
| Tu es perdu·e | Demande à ton assistant : « Où en est-on ? Explique-moi simplement ce qui est fait et ce qui reste ». Ou écris à Samlepirate. |

---

## Le mémo — sept phrases à dire à ton assistant

1. **Installer** : « Installe tout pour contribuer à Empire contre Intox et lance `npm run doctor`. »
2. **Démarrer** : « Mets à jour le projet et crée la branche `dossier/<sujet>`. »
3. **Créer** : « Lance la skill `nouveau-dossier` sur `a_traiter/<sujet>/<transcript>.txt`. Auteur : … »
4. **Reprendre** : « Reprends le dossier <sujet> d'après son journal. »
5. **Regarder** : « Lance l'aperçu et montre-moi mon dossier. » → http://127.0.0.1:8765/
6. **Proposer** : « Lance `npm run precheck`, puis commit, push et ouvre la PR. »
7. **Bonus** : « Crée-moi <ton idée> et publie-la sur GitHub Pages. »

Pour aller plus loin (version détaillée, pour les curieux) : `docs/GUIDE-DOSSIER.md`,
`CONTRIBUTING.md`, et la charte complète `AGENTS.md`.

*Veritas omnia vincit.*
