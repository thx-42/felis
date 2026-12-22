# Coût en jetons de l'ingestion : avis d'Opus (2026-12-22)

Lecture du code (`test/ingestion`, `8abdc789`) et des échanges réels déjà enregistrés (`test-600-g`,
593 lectures ; `ab.json`, 200 requêtes × 3 variantes). Aucun appel à un modèle, aucun code modifié.

## En bref

- Coût d'une bibliothèque neuve : environ **1,38 $ pour 1 000 fichiers**. On peut viser
  **0,93 $ (−32 %)** sans rien changer à l'écran, puis **0,81 $ (−41 %)** avec un format plus
  compact, plus risqué. Ce sont des calculs sur les réponses enregistrées, à confirmer en rejeu.
- L'essentiel vient de quatre choses inutiles : l'indentation du JSON, les liens d'une personne avec
  sa propre fiche (le code les jette), les identifiants de 36 caractères, les répétitions du contexte.
- **Un bug à corriger avant toute mesure** : le modèle reçoit littéralement « Nous sommes le
  {{today}}. ».
- **Les liens de famille** : la même requête rejouée varie autant que l'écart observé. La baisse en
  « une ligne » semble en partie réelle, mais aucune paire de personnes n'est perdue.

## Méthode

Jetons comptés avec le tokenizer public de DeepSeek V3.1 : 1 061 181 calculés contre 1 061 774
facturés en sortie (0,06 % d'écart). Prix en $/M : entrée 0,148, sortie 0,59, cache 0,008.

| Par lecture | Jetons | $ pour 1 000 | Part |
|---|---|---|---|
| Sortie | 1 790 | 1,056 | 77 % |
| Entrée hors cache | 1 955 | 0,289 | 21 % |
| Entrée en cache | 3 712 | 0,030 | 2 % |

**L'entrée hors cache est sous-estimée dans les relevés** (1 567). Les consignes et le schéma font
3 769 jetons, or 434 appels sur 593 en ont davantage en cache : ils retrouvent sans doute le début
des mêmes fichiers, envoyés lors de passages précédents. J'ai plafonné le cache à 3 712 pour estimer
un premier import.

## À corriger d'abord

### `{{today}}` n'est jamais remplacé

`questionAbout` (`reading-agent.ts`) passe `name`, `text` et `context` à `library:model.message`,
mais pas `today`. Le texte brut `{{today}}` est dans 593 lectures sur 593, et le modèle de message
est le même dans les 6 langues. Il vient de `3d5a2cd8` ; `dev` ne l'a pas.

Le modèle applique donc « échéance passée depuis plus d'un an » et « fin de validité à venir » sans
connaître la date. Correction : passer la date du workspace. Elle est déjà en fin de message, donc
sans effet sur le cache. Les suivis proposés peuvent changer : **refaire la référence ensuite**.

### Les fichiers venus de l'extérieur perdent le cache

Pour `sources/`, la consigne de quarantaine, avec un code aléatoire, est placée **avant** les
consignes stables : plus aucun début commun. Surcoût déduit du code (aucun cas dans la capture) :
**+0,52 $ pour 1 000 fichiers externes, soit +38 %**. Correction : schéma, puis consignes, puis
quarantaine. Mettre seulement la quarantaine après les consignes ne garde que 2 263 jetons sur
3 769, car `toolless-api-key.ts` ajoute le schéma à la fin. La protection garde le même texte, mais
c'est une zone de sécurité : relecture par l'orchestrateur et essai avec un document piégé.

## Les liens de famille

Le banc compte des **mentions**. J'ai ajouté la réponse d'origine de chaque requête, ce qui donne une
comparaison à consigne identique :

| 200 mêmes requêtes | Mentions | Couples document-paire | Dont Julien-Camille | Paires distinctes | Autres liens |
|---|---|---|---|---|---|
| Réponse d'origine | 145 | 95 | 66 | 8 | 330 |
| « current » rejoué | 100 | 70 | 38 | 9 | 299 |
| Une ligne | 59 | 48 | 18 | 9 | 372 |
| Une ligne, textes courts | 42 | 39 | 9 | 9 | 382 |

- **Le bruit est énorme.** À température 0, aucune des 200 réponses n'est identique à l'originale, et
  la même consigne perd 25 couples document-paire (IC 95 % : −44 à −5). La différence entre
  « current » et « une ligne » est de −22 (−39 à −4).
- **Il y a sans doute aussi un effet réel.** « Une ligne » est sous les deux passages de référence.
  Pour 84 requêtes dont les deux réponses d'origine diffèrent de format, la version indentée donne
  35 couples document-paire, la version sur une ligne 19.
- **La perte est surtout de la répétition** : 20 des 22 couples perdus sont « Julien et Camille sont
  conjoints », redit sur des factures. Les paires distinctes restent à 9.
- Les liens faux (5, 11, 5) sont trop peu nombreux pour conclure.

Conséquence : juger sur les **paires distinctes justes en base après un import complet**, pas sur les
mentions. Réserve : une paire vue dans un seul document pourrait, elle, être perdue. Il faut la
suivre à part.

## Leviers, par ordre d'intérêt

Gains en $ pour 1 000 fichiers, sur 1,375 $. « Mesuré » : recalculé sur les réponses enregistrées.
Les gains se recouvrent un peu ; les totaux corrects sont dans « Ordre conseillé ».

| # | Levier | Gain | Source | Risque | Effort | Visible |
|---|---|---|---|---|---|---|
| 1 | JSON sur une ligne | −0,18 (−13 %) ; −0,22 en rejeu | mesuré | faible, voir liens | très faible | non |
| 2 | Contexte sans doublons, identifiants courts, valeurs vides omises | −0,10 en entrée, −0,05 en sortie (−11 %) | mesuré | faible | moyen | non |
| 3 | Ne plus faire écrire les liens avec sa propre fiche | jusqu'à −0,08 (−5,5 %) | plafond mesuré | faible | faible | non |
| 4 | Omettre `highlight:false`, et `group` et `highlight` dans `parties[].data` | −0,06 (−4 %) | mesuré | très faible | faible | non |
| 5 | Données en tableaux groupés par thème | −0,13 (−9 %) après 1 à 4 | taille mesurée, qualité inconnue | **moyen** | moyen | non |
| 6 | `where` et `evidence` plus courts | environ −0,05 (−3,5 %) | rejeu | faible à moyen | très faible | **oui** |
| 7 | Liste stable des fiches en tête, pour le cache | −0,05 à −0,07 | supposition | moyen | moyen | non |

**1. Une ligne.** 17 % des jetons de sortie sont des espaces et des retours. Le modèle indente une
fois sur deux (364 réponses sur 593). La consigne va dans le catalogue, dans les 6 langues.

**2. Contexte.** 1 421 jetons en moyenne, 1 204 sans doublons, **769** avec des identifiants `F1`,
`F2`… et sans les champs vides. Les fiches restent toutes là.
- Retirer aussi la valeur parasite « Adresse », qui apparaît comme une information : elle fait
  passer des fiches sans rapport pour des correspondances.
- Retraduire `F1` en vrai identifiant **avant** `reading-checkpoint.ts`, qui conserve les morceaux
  lus. Un code inconnu fait perdre le lien, jamais viser une autre fiche.
- 97 % des liens visent une fiche qui a une correspondance, mais je garderais les autres : le gain
  de 150 jetons ne vaut pas un lien manqué.

**3. Liens avec soi-même.** 1,5 lien sur 4,1 relie une partie à sa propre fiche : 129 jetons jetés
par le code. La consigne se contredit : elle cite « même personne » comme exemple de relation, puis
l'interdit plus loin. Retirer l'exemple et regrouper les règles de `relations` en un seul passage.
Les recherches d'identité se font déjà dans le code.

**4. Champs inutiles.** `documentPartyViewSchema` n'envoie pas les données des parties à l'écran :
leur `group` et leur `highlight` ne sont lus nulle part. Garder leur `where`, enregistré comme
provenance. Les valeurs par défaut existent déjà dans zod, mais le schéma envoyé au modèle les
déclare obligatoires : utiliser `z.toJSONSchema(schema, { io: "input" })`, seulement pour la lecture
car la fonction sert à d'autres usages.

**5. Tableaux.** `"data": {"Argent": [["Total TTC","47,46 €","en-tête",1]]}`, redéployé dans le
code. L'écran regroupe déjà par thème. Danger : une case oubliée décale les suivantes, et la
réparation de `reading-salvage.ts` ne le voit pas. À essayer seul, avec rejet des lignes de mauvaise
longueur. Raccourcir seulement les noms des clés ne sert à rien (8 jetons).

**6. Textes courts : choix de Teo.** `where` s'affiche sous chaque donnée, `evidence` sur les fiches.
`evidence` sert aussi au code (`aboutAnother` y cherche le nom de la partie) : il doit rester cité.

**7. Liste stable.** Le contexte change à chaque fichier et ne profite jamais du cache. Une liste
« code, nom » dans un ordre fixe le permettrait, mais elle change pendant un import et dépend de ce
que la personne peut voir. Après le levier 2, il reste peu à gagner.

## Ordre conseillé

1. Corriger `{{today}}` et l'ordre de la quarantaine. Rejouer « current » **deux fois** : nouvelle
   référence et taille du bruit.
2. Leviers 1 à 4 ensemble : sortie 1 790 → 1 203 jetons, entrée hors cache 1 955 → 1 303.
   **1,38 → 0,93 $.**
3. Rejouer 200 requêtes, variantes mélangées dans le temps et deux passages chacune. Coût au tarif
   public : environ 0,30 $ par variante et par passage. Vérifier d'abord le quota de la clé.
   Garder si, hors bruit : informations conservées ≥ 99 %, type et entité stables, nombre de données
   et de parties stable, aucune paire distincte perdue.
4. Un import complet de 600 fichiers : comparer les liens en base, les fiches et les questions.
5. Le levier 5 seul, ensuite : **0,93 → 0,81 $**. L'abandonner au premier recul de qualité.
6. Montrer à Teo une fiche avec les textes actuels et courts, et le laisser choisir (levier 6).

Si l'étape 3 montre une vraie perte de liens, donner au modèle les liens déjà connus et ne lui
demander que les nouveaux, plutôt que revenir au JSON indenté.

## Ce que je ne ferais pas

- **Raccourcir les consignes pour économiser** : en cache, tout le bloc coûte 0,03 $ pour 1 000. Les
  clarifier, oui. Chez un fournisseur sans cache il coûterait 0,56 $ : le calcul changerait.
- **Limiter `max_tokens` pour le coût** : toutes les réponses finissent normalement (maximum 4 318).
  Une limite basse couperait les relevés de compte, et une réponse coupée est perdue. Au plus un
  garde-fou très haut contre une réponse sans fin.
- **Sauter le modèle pour certains fichiers** : les tickets coûtent déjà peu (755 jetons), et les
  relevés, chers (3 205 jetons, 12 % de la sortie), sont ceux où l'on perdrait le plus. Comparer les
  textes en plus des fichiers n'apporte rien ici : 594 textes et 594 empreintes distincts sur 599.
- **Lire plusieurs fichiers dans un appel** : la sortie ne baisse pas, et les informations risquent
  de se mélanger.
- **Ne donner le contexte qu'au premier morceau d'un long document** : on perdrait des liens. Aucun
  fichier de l'échantillon n'est découpé (maximum 3 596 caractères) : gain non mesuré.
- **Supprimer les liens réciproques** (0,5 par fichier, 42 jetons) : chacun peut écrire sur une fiche
  différente.
- **Supprimer `events`, `about`, `confidence` ou les données secondaires** : 20 à 50 jetons chacun
  pour les trois premiers, et une perte réelle d'information.
