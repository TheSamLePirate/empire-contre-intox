// Les 38 stratagèmes de Schopenhauer (Dialectique éristique, v. 1830, publ. 1864), paraphrasés — liste-totale.md partie D.
export type Stratageme = { num: string; titre: string; desc: string; ex: string; moderne: string };
export const STRATAGEMES: Stratageme[] = [
 {
  "num": "I",
  "titre": "L'extension abusive",
  "desc": "élargir sciemment l'affirmation adverse pour la rendre indéfendable ; réduire la sienne au sens le plus étroit",
  "ex": "« J'ai dit que ce chiffre méritait vérification. » → « Donc pour vous, tout est faux. »",
  "moderne": "Homme de paille (n° 114-115)"
 },
 {
  "num": "II",
  "titre": "Jouer avec les mots",
  "desc": "répondre à une version déformée par homonymie",
  "ex": "« Ce protocole est expérimental. » → « Ah, on expérimente sur les gens, maintenant ? »",
  "moderne": "Équivocation (n° 122)"
 },
 {
  "num": "III",
  "titre": "Généraliser des arguments relatifs",
  "desc": "traiter une affirmation relative comme absolue",
  "ex": "« Les syndicats ont joué un rôle décisif en 1936. » → « Vous idéalisez les syndicats. »",
  "moderne": "Sophisme de l'accident (n° 82)"
 },
 {
  "num": "IV",
  "titre": "Cacher son jeu",
  "desc": "disséminer les prémisses dans la conversation sans annoncer la conclusion visée",
  "ex": "faire admettre trois prémisses anodines en début d'émission, poser la conclusion à la fin.",
  "moderne": "Prémisse cachée (n° 102)"
 },
 {
  "num": "V",
  "titre": "Utiliser de faux arguments",
  "desc": "réfuter avec des propositions fausses que l'adversaire tient pour vraies",
  "ex": "« Vous qui défendez la liberté d'expression, vous ne pouvez pas demander de modération. »",
  "moderne": "*Ad hominem* dialectique"
 },
 {
  "num": "VI",
  "titre": "Postuler ce qui n'a pas été prouvé",
  "desc": "présenter comme acquise la proposition à démontrer",
  "ex": "« Comme chacun sait, les sondages sont toujours faux — donc celui-ci ne compte pas. »",
  "moderne": "Pétition de principe (n° 98)"
 },
 {
  "num": "VII",
  "titre": "« Noyer le poisson »",
  "desc": "enchaîner les questions puis dérouler très vite une argumentation bancale",
  "ex": "huit questions rapides d'affilée, puis « nous sommes donc d'accord que… ».",
  "moderne": "Mille-feuille / Gish gallop (n° 148, 150)"
 },
 {
  "num": "VIII",
  "titre": "Mettre l'adversaire en colère",
  "desc": "le provoquer pour altérer son jugement",
  "ex": "viser le point qui fait sortir l'autre de ses gonds trente secondes avant la fin du direct.",
  "moderne": "Appel à l'émotion (n° 22)"
 },
 {
  "num": "IX",
  "titre": "Poser les questions en désordre",
  "desc": "masquer la direction du raisonnement",
  "ex": "poser les questions dans le désordre pour que l'invité ne voie pas venir la conclusion.",
  "moderne": "Manipulation du questionnement"
 },
 {
  "num": "X",
  "titre": "Perdre l'adversaire",
  "desc": "l'interroger sur la thèse contraire jusqu'à ce qu'il ne sache plus ce qu'il défend",
  "ex": "« Mais alors vous êtes pour l'inverse ? Non ? Donc vous êtes pour quoi, exactement ? »",
  "moderne": "Confusion tactique"
 },
 {
  "num": "XI",
  "titre": "Généraliser tacitement des cas précis",
  "desc": "transformer des concessions particulières en vérité générale admise",
  "ex": "faire acquiescer sur cinq cas particuliers, puis « nous avons donc établi que… ».",
  "moderne": "Généralisation hâtive (n° 113)"
 },
 {
  "num": "XII",
  "titre": "Choisir un lexique favorable",
  "desc": "nommer la réalité avec le mot qui contient déjà la thèse. *(Sous l'Occupation, les Allemands appelaient les résistants « terroristes ».)*",
  "ex": "appeler « frais de service » une commission, « optimisation » un licenciement.",
  "moderne": "Cadrage / étiquette chargée (n° 106, 138)"
 },
 {
  "num": "XIII",
  "titre": "Faire rejeter la thèse contraire",
  "desc": "présenter l'alternative sous une forme si odieuse que la sienne paraît raisonnable",
  "ex": "« Alors on laisse tout le monde faire n'importe quoi ? — Non. — Donc vous êtes d'accord avec moi. »",
  "moderne": "Faux dilemme (n° 108)"
 },
 {
  "num": "XIV",
  "titre": "Clamer victoire abusivement",
  "desc": "proclamer prouvé ce qui ne découle de rien",
  "ex": "« Voilà, c'est démontré » — dit d'une voix très assurée à un moment où rien ne l'est.",
  "moderne": "Victoire abusive (n° 161)"
 },
 {
  "num": "XV",
  "titre": "Le rideau de fumée",
  "desc": "avancer une proposition exacte mais non évidente comme si elle était décisive : qu'il l'accepte ou la rejette, on gagne",
  "ex": "lancer un fait exact mais inattendu et hors sujet : qu'il l'accepte ou le rejette, on marque.",
  "moderne": "Diversion (n° 145)"
 },
 {
  "num": "XVI",
  "titre": "L'argument *ad hominem*",
  "desc": "montrer que l'adversaire contredit son propre comportement ou ses déclarations passées",
  "ex": "« Vous critiquez les jets privés et vous avez pris l'avion cet été. »",
  "moderne": "*Tu quoque* (n° 44)"
 },
 {
  "num": "XVII",
  "titre": "Couper les cheveux en quatre",
  "desc": "se sauver par une distinction subtile",
  "ex": "« Je n'ai pas dit « interdire », j'ai dit « restreindre l'accès » — ce n'est pas du tout pareil. »",
  "moderne": "*Logic chopping* (n° 163)"
 },
 {
  "num": "XVIII",
  "titre": "Interrompre et détourner le débat",
  "desc": "briser la démonstration adverse avant sa conclusion",
  "ex": "couper juste avant la conclusion, puis annoncer qu'on n'a plus le temps.",
  "moderne": "Interruption (n° 152)"
 },
 {
  "num": "XIX",
  "titre": "Refuser le débat et généraliser",
  "desc": "sommé de répondre sur un point, partir dans le général",
  "ex": "« Plutôt que ce détail, parlons du modèle de société que vous proposez. »",
  "moderne": "Esquive (n° 158)"
 },
 {
  "num": "XX",
  "titre": "Tirer la conclusion soi-même",
  "desc": "imposer la conclusion à partir de prémisses partiellement admises",
  "ex": "« Vous avez reconnu A et B, donc vous reconnaissez C. » — C n'a jamais été discuté.",
  "moderne": "Conclusion imposée (n° 112)"
 },
 {
  "num": "XXI",
  "titre": "« Œil pour œil »",
  "desc": "répondre à la mauvaise foi par la mauvaise foi",
  "ex": "répondre à un chiffre bidon par un autre chiffre bidon, et appeler ça un débat.",
  "moderne": "Double faute (n° 45)"
 },
 {
  "num": "XXII",
  "titre": "Refuser de perdre en relançant le débat",
  "desc": "reformuler le problème en y glissant des éléments non démontrés",
  "ex": "« Reformulons : vous dites donc que… » — la reformulation ajoute une clause jamais énoncée.",
  "moderne": "Déplacement des poteaux (n° 153)"
 },
 {
  "num": "XXIII",
  "titre": "Forcer l'adversaire à l'exagération",
  "desc": "le pousser à durcir sa thèse, puis réfuter la version durcie",
  "ex": "pousser l'autre à lâcher « c'est systématique », puis produire un contre-exemple.",
  "moderne": "Homme de paille par provocation (n° 225)"
 },
 {
  "num": "XXIV",
  "titre": "Tirer de fausses conclusions",
  "desc": "caricaturer la thèse puis en déduire ce qu'elle ne contient pas",
  "ex": "« Vous voulez réguler l'IA, donc vous voulez arrêter la recherche. »",
  "moderne": "Homme de paille (n° 115)"
 },
 {
  "num": "XXV",
  "titre": "Trouver une exception",
  "desc": "un seul contre-exemple suffit à renverser une affirmation universelle. *(Stratagème parfaitement valide quand la thèse est réellement universelle — fallacieux quand elle ne l'est pas.)*",
  "ex": "ressortir le cas unique qui contredit le « jamais » lâché en direct dix minutes plus tôt.",
  "moderne": "Contre-exemple abusif (n° 97)"
 },
 {
  "num": "XXVI",
  "titre": "Retourner un argument contre l'adversaire",
  "desc": "la rétorsion",
  "ex": "« C'est un enfant. — Justement, c'est pour ça qu'il faut être ferme. »",
  "moderne": "*Turnabout*"
 },
 {
  "num": "XXVII",
  "titre": "La colère est une faiblesse",
  "desc": "insister là où l'adversaire s'emporte, car on a touché le point faible",
  "ex": "quand la voix monte en face, insister exactement sur le même point.",
  "moderne": "Exploitation de l'émotion"
 },
 {
  "num": "XXVIII",
  "titre": "Convaincre le public et non l'adversaire",
  "desc": "objection invalide que seul le spécialiste peut démonter, devant un auditoire profane",
  "ex": "une objection technique invalide que seul l'expert peut démonter — et il n'a pas le temps.",
  "moderne": "Argument de tribune (n° 140)"
 },
 {
  "num": "XXIX",
  "titre": "Faire diversion",
  "desc": "parler soudain d'autre chose comme si cela relevait du sujet",
  "ex": "« Puisque vous parlez de transparence, parlons plutôt de votre financement. »",
  "moderne": "Hareng saur / whataboutisme (n° 145-146)"
 },
 {
  "num": "XXX",
  "titre": "L'argument d'autorité",
  "desc": "substituer la caution du prestige à la raison ; à défaut, prendre des déclarations hors contexte",
  "ex": "« Un prix Nobel dit le contraire. » — sans préciser dans quelle discipline ni en quelle année.",
  "moderne": "*Ad verecundiam* (n° 5-7)"
 },
 {
  "num": "XXXI",
  "titre": "« Je ne comprends rien à ce que vous dites »",
  "desc": "insinuer par une ironie polie que le propos est une ineptie. Ne fonctionne qu'avec une autorité supérieure sur l'auditoire",
  "ex": "« Alors là, c'est trop savant pour moi, je n'y comprends rien. » — dit avec un sourire au public.",
  "moderne": "Mépris affiché (n° 31)"
 },
 {
  "num": "XXXII",
  "titre": "L'association dégradante",
  "desc": "ranger la thèse dans une catégorie exécrable (les mots en « -isme »)",
  "ex": "« Ce que vous décrivez, au fond, c'est du malthusianisme. »",
  "moderne": "Déshonneur par association (n° 54-56)"
 },
 {
  "num": "XXXIII",
  "titre": "« En théorie oui, en pratique non »",
  "desc": "admettre les fondements en rejetant les conséquences",
  "ex": "« Sur le papier c'est très joli, mais dans la vraie vie ça ne marche pas. »",
  "moderne": "Esquive normative"
 },
 {
  "num": "XXXIV",
  "titre": "Accentuer la pression",
  "desc": "insister là où l'adversaire se dérobe, signe d'un point faible touché",
  "ex": "« Vous ne répondez pas. Vous ne répondez toujours pas. Vous ne répondrez donc jamais. »",
  "moderne": "*(Stratagème souvent légitime)*"
 },
 {
  "num": "XXXV",
  "titre": "Les intérêts priment la raison",
  "desc": "montrer à l'adversaire que sa position nuit à ses intérêts. « Un gramme d'intérêt pèse plus lourd qu'une tonne de conviction. »",
  "ex": "« Vous savez que si votre proposition passait, votre secteur serait le premier touché ? »",
  "moderne": "Corruption du jugement"
 },
 {
  "num": "XXXVI",
  "titre": "Déconcerter par des paroles insensées",
  "desc": "un flot verbeux à l'air savant, impossible à analyser",
  "ex": "trois minutes de vocabulaire savant enchaîné, sans une seule proposition vérifiable.",
  "moderne": "Enfumage / preuve par intimidation (n° 140)"
 },
 {
  "num": "XXXVII",
  "titre": "Un argument mal choisi peut signer la défaite",
  "desc": "réfuter la mauvaise preuve d'une thèse juste et prétendre avoir réfuté la thèse",
  "ex": "la seule source datée d'un dossier solide est démolie — et le dossier entier avec elle.",
  "moderne": "Sophisme du sophisme (n° 173-174)"
 },
 {
  "num": "XXXVIII",
  "titre": "L'ultime stratagème : l'attaque *ad personam*",
  "desc": "quand on a perdu, insulter. Schopenhauer donne la parade : constater tranquillement que cela n'a rien à voir avec l'objet du débat, y revenir, et continuer",
  "ex": "« De toute façon, avec quelqu'un comme vous… » — et le fond a définitivement disparu.",
  "moderne": "*Ad personam* (n° 43)"
 }
];
