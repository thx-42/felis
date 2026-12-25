# Guide d'interface de felis

**À lire avant de créer ou de modifier un écran, un composant visible, un texte d'interface ou une
animation.** Il fixe le style, les gestes et la cohérence. Il vaut pour le web, l'app Mac, le
téléphone, et pour ce que les agents dessinent eux-mêmes.

- **Référence visuelle** : la maquette cliquable `docs/maquettes/simple/index.html`, validée par
  Teo le 2026-12-23 (D-398). En cas de doute, on ouvre l'écran le plus proche et on fait pareil.
- **Valeurs** (couleurs, tailles, rayons) : `apps/web/src/theme/tokens.css`. Ce guide dit quand les
  utiliser, il ne les recopie pas.
- Les maquettes plus anciennes restent utiles pour savoir **quelles fonctions** existent, plus pour
  leur apparence.
- Un besoin que ce guide ne couvre pas : on maquette, Teo valide, puis on complète le guide dans la
  même PR que l'écran.

## 1. L'idée

**Simple comme Apple, habillé comme felis.** Quelqu'un qui n'a jamais ouvert l'app sait quoi faire,
et reconnaît felis sans voir le logo.

1. **On touche l'objet.** On agit sur la chose elle-même (le mot, le visage, la ligne), pas dans un
   formulaire à côté.
2. **Une phrase plutôt qu'un formulaire.** Un réglage à plusieurs valeurs s'écrit comme une phrase
   dont chaque mot souligné se touche : « Chaque **lundi** à **8 h**, **Caramel** trie mes
   e-mails ». Automatismes, objectifs, rôles et groupes suivent ce modèle. Un agent y porte son
   visage après son nom (`WithFaces`), un outil son logo ; jamais d'adresse, de code ni de consigne.
3. **L'agent est quelqu'un.** Il a un visage, il vient près de ce qu'il fait, il parle en phrases
   courtes à la première personne.
4. **Le simple d'abord, la profondeur juste derrière.** Un débutant ne voit pas la complexité, un
   expert l'atteint en un geste. On ne supprime jamais une fonction pour simplifier : on la range.
5. **On peut toujours revenir.** Annuler plutôt que confirmer quand c'est possible ; accord demandé
   pour ce qui ne se défait pas.

## 2. Où vont les choses

| | Téléphone | Ordinateur |
|---|---|---|
| Navigation | Barre du bas : Messages, Aujourd'hui, **agent principal**, Fichiers, Outils | Barre d'onglets en haut, recherche ⌘K à son extrémité droite ; colonne de gauche : espace, Aujourd'hui, grille d'outils, agents et salons ; elle se replie par le bouton au début de la barre ou ⌘\ |
| Réglages (les siens, ceux d'un espace, ceux d'un agent) | La liste, puis la page choisie | Leur liste prend la place de la colonne de gauche, « Retour » en haut ramène où on était |
| Conversation | Plein écran, sans barre du bas | À droite de la colonne |
| Écran de travail (code, design, devtools, objectif) | Plein écran, flèche retour, une vue à la fois | Plein écran, panneaux côte à côte |
| Choix court | Fiche qui monte du bas | Fiche au centre, ou menu près de l'objet |

- **L'agent principal est toujours à un geste** sur téléphone : au centre de la barre, ou en petit
  dans l'en-tête quand la barre n'est pas là. Un second appui ramène où on était.
- Les salons restent visibles même avec beaucoup d'agents : quatre visages, puis « Tous ».
  « Nouvel agent » reste écrit juste en dessous, et se trouve aussi par ⌘K.
- L'espace se change par un seul bouton qui ouvre une liste ; il peut y en avoir cinquante.
- **Un agent ou un salon a plusieurs conversations.** Une barre sous son nom montre la conversation
  ouverte, les récentes, « + » et « Toutes ». Celles venues d'une messagerie ou d'un automatisme y sont
  aussi, avec leur origine. « Toutes les conversations », dans Messages, réunit celles de tous les agents.
- Une chose qui attend l'utilisateur est dans **Aujourd'hui** et dans sa conversation, jamais
  seulement dans un réglage.
- Sur ordinateur, on met côte à côte ; pas de longue colonne étroite au milieu du vide.

## 3. L'habillage

- **Fond** presque noir, gris en couches. Sombre par défaut, clair complet : chaque écran est
  vérifié dans les deux.
- **Un accent**, le pervenche (`--accent`), pour l'action principale et la sélection.
- **La couleur a un sens** : vert, fait ou permis ; jaune, besoin de toi ; rouge, erreur, refus ou
  suppression. La teinte d'un agent ou d'un espace dit de qui on parle, elle ne décore pas.
- **Tramage** (dithering) : en haut d'un écran, dans la teinte de l'espace ou de l'agent, toujours
  en dégradé et discret. Un seul par zone. Jamais de dégradé lisse décoratif, jamais de flou.
- **Pixels** : jauges, frises de temps, états d'activité et graphiques sont faits de petits carrés.
- **Touches** : un bouton a un léger relief et s'enfonce. Un seul bouton plein par zone.
- **Portraits** : le chat sans fond, sans cercle, sans carré. Une couleur par accessoire ; dessin
  classique ou minimal.
- **Texte** : Geist. Geist Mono pour les heures, les quantités techniques et le code seulement.
- **Coins** : `--r-sm` pour un petit contrôle, `--r` pour un bouton ou un champ, `--r-lg` pour une
  carte. Les pilules rondes sont réservées aux pastilles et interrupteurs.
- **Icônes** : traits, du même jeu (`ui/line-icon.tsx`). Aucun émoji dans l'interface.

## 4. Espacement et taille

- **Les espaces suivent la suite de Fibonacci** (D-424) : 2, 3, 5, 8, 13, 21, 34, 55, 89. Marges,
  retraits et écarts n'ont aucune autre valeur ; `--s-1` à `--s-6` valent 5, 8, 13, 21, 34, 55.
  `spacing.test.ts` le vérifie.
- **La répartition aussi** : colonne principale de 288 px (233 + 55, à 233 les noms des outils se
  touchent), autres colonnes latérales de 233 ou 377 px, vignettes d'au moins 144, 233 ou
  377 px, deux colonnes inégales dans un rapport de deux termes voisins (2:1, 3:2, 8:5), sinon 1:1.
- Restent hors suite : les tailles d'objets (bouton, avatar, icône, zone touchable), la marge négative
  qui centre un objet sur la moitié de sa taille et les dégagements de 100 px et plus.
- **Deux blocs ne se touchent jamais.** Au moins 8 px entre deux éléments d'un groupe, 13 px entre
  deux contrôles différents (un champ et une liste), 21 px entre deux sections.
- Les éléments d'une même colonne ont **les mêmes bords** à gauche et à droite.
- Une zone qui se touche fait au moins 44 px sur téléphone, 32 px à la souris.
- Texte courant 16 px au téléphone et 14 px au moins ailleurs ; 12 px seulement pour une mention.
- Rien ne dépasse à 320 px de large. Un tableau devient une liste. Seuls un tableau de colonnes, une
  frise ou du code peuvent défiler de côté, dans leur propre zone.
- **Sur ordinateur, l'en-tête d'un outil tient sur une ligne** : titre, vues, action. Pas de
  sous-titre. Les vues font 32 px de haut au plus. Un sous-ensemble s'écrit « Tâches / Maison »,
  et son nom ouvre la liste des autres, « Nouveau » en bas.
- Des lignes à choisir dans un cadre en épousent les bords.
- Une fiche s'attache au corps de la page, pas à l'endroit qui l'ouvre, pour ne pas en hériter le
  style.

## 5. Les briques

On prend une brique existante avant d'en dessiner une. Une nouvelle va dans `apps/web/src/ui/`.

| Brique | Pour |
|---|---|
| **Phrase** | Régler quelque chose à plusieurs valeurs |
| **Carte** | Un objet qu'on ouvre ; sa teinte est celle de son agent |
| **Ligne** | Un élément d'une liste : visage ou icône, titre, une ligne de détail, état à droite |
| **Choix segmenté** | Deux à quatre valeurs courtes, toutes visibles |
| **Interrupteur** | Oui ou non, effet immédiat, sans bouton « Enregistrer » |
| **Fiche** | Une décision courte, un seul bouton principal |
| **Frise de pixels** | Remonter le temps : objectif, code, devtools |
| **Demande** | L'agent a besoin de toi : la question, deux ou trois réponses, le texte libre reste possible |
| **Visage** | Désigner un agent ou une personne ; le toucher ouvre sa fiche |

## 6. Les mots

- Tutoiement, phrases courtes, mots de tous les jours : « Mots de passe », pas « Coffre » ;
  « Automatismes », pas « Workflows ». Le vocabulaire technique reste dans Code et Devtools.
- Un bouton dit ce qui va se passer : « Envoyer à Paul », jamais « Valider » ou « OK ».
- Une erreur dit ce qui s'est passé et quoi faire.
- **On parle à l'agent là où on est.** Une demande faite sur un écran s'y répond, à côté de ce
  qu'elle change ; elle n'envoie jamais dans une autre conversation. Le changement proposé se voit en
  place avant d'être adopté.
- Un écran vide propose la première action, avec un exemple.
- Pas de texte qui explique l'interface : si un écran a besoin d'un mode d'emploi, on le refait.
- Toujours dans les catalogues de traduction (`docs/i18n.md`) ; prévoir 30 % de place en plus.

## 7. Le mouvement

Une animation montre **d'où vient** une chose et **où elle va**. Sinon, il n'y en a pas.

| Geste | Mouvement |
|---|---|
| Ouvrir une conversation | Elle glisse depuis la droite ; revenir fait l'inverse |
| Ouvrir une carte ou un outil | L'écran s'ouvre depuis l'objet touché et y retourne |
| Changer d'onglet | Le contenu suit le sens de l'onglet, la pastille glisse |
| Un même visage sur les deux écrans | Il se déplace de l'un à l'autre |
| Changer d'espace, finir l'accueil | Fondu en trame de pixels |
| Une liste change d'ordre | Les lignes rejoignent leur place |
| Ouvrir une fiche | Elle monte du bas (téléphone), elle grandit au centre (ordinateur) |

- De 160 à 480 ms. Un geste fait pendant une animation passe tout de suite.
- Seuls la position, l'échelle, l'opacité et la découpe s'animent, jamais la mise en page.
- Rien ne bouge si l'appareil demande moins d'animations.
- Revenir en arrière rend la position de défilement.

## 8. Les outils d'expert

Code, Devtools, Design, mini-apps et Objectifs sont de **vrais outils**, plus denses.

- Tout est visible et exact : valeurs au chiffre près, contenu brut, coûts, durées.
- Clavier complet, raccourcis affichés, panneaux redimensionnables.
- **Code** suit l'esprit de T3 Code, pas d'un générateur de sites : conversations par projet et par
  branche, agent felis ou harness (Claude Code, Codex, OpenCode), diff commentable, terminal, Git.
- **Devtools** garde chaque étape de chaque requête et le contenu de la fenêtre de contexte à ce
  moment-là.
- Même habillage et mêmes briques que le reste.

## 9. Groupes d'agents

Un groupe, ou un salon à plusieurs agents, a **toujours un chef**, montré par une couronne : le
premier agent ajouté, tant qu'on n'en nomme pas un autre. Retirer le chef oblige à choisir qui prend
la suite ; s'il ne reste qu'un agent, il devient chef. Le dernier agent ne se retire pas, on supprime
le groupe. Le serveur applique cette règle, pas seulement l'écran.

## 10. Ce que les agents dessinent

felis utilise **A2UI 1.0** (D-047). AG-UI est un autre protocole (le transport des événements entre
un agent et une application), felis ne s'en sert pas.

1. **L'agent choisit une recette et donne les données.** Ni couleur, ni taille, ni marge.
2. **Felis met en page** avec les briques de ce guide, en clair, en sombre et sur téléphone.
3. **Felis vérifie avant d'afficher.** Une description qui enfreint une règle vérifiable est refusée
   avec la raison et la correction attendue ; l'agent recommence, l'utilisateur ne voit rien.

Recettes : Comparer, Demander, Régler, Lister, Montrer, Avancer, Informer, Voter. Si aucune ne
convient, l'agent répond en texte.

Dix règles :

1. **Une question par interface.** Ce qui ne sert pas à décider reste dans le texte.
2. **Un seul bouton principal**, qui dit ce qui va se passer : « Choisir Graça », jamais « Valider ».
3. **Le plus important se voit en premier.** Trois tailles de texte au plus.
4. **Lisible dès 280 px.** Les colonnes s'empilent, un tableau devient une liste, jamais de
   défilement de côté.
5. **Des doigts, pas une souris.** Tout ce qui se touche fait au moins 44 px.
6. **La couleur a un sens.** Vert : fait. Jaune : besoin de toi. Le reste est neutre.
7. **Trois choix, six champs au plus.** Au-delà, l'agent trie ou pose deux questions.
8. **De vraies données.** Un manque s'écrit « à confirmer ». Ni chiffre inventé, ni émoji décoratif.
9. **Un graphique dit sa conclusion.** Son titre est la phrase à retenir.
10. **Une réponse laisse une trace.** Une fois envoyée, il ne reste que le choix.

Vérifiables par le code : 2, 4, 5, 7, 10 et les émojis de la 8. Les autres sont des consignes
données à l'agent, contrôlées sur des exemples.

Une page HTML libre, une mini-app ou un design suit les mêmes règles, sauf la 1 et la 7, avec les
couleurs et les polices fournies par Felis.

## 11. Le décor des apps

Avant d'entrer dans Felis, sur Mac comme sur téléphone, il n'y a qu'un paysage en gros pixels
(`apps/desktop/src/scene/`, D-413). Une maison est un Felis, et elle
reste une vraie maison : seuls les chats ont des oreilles.

- **Les chats sont toujours les vraies mascottes**, dessinées par le code des portraits et aussi fines
  que l'écran, jamais réduites aux gros pixels du décor. Ceux de la maison attendent devant la porte.
- **La maison dit l'état** : fenêtres allumées quand Felis répond, tramées quand on attend,
  éteintes hors ligne ; pointillés là où rien n'est construit ; antenne pour un serveur au loin,
  cheminée pour cet ordinateur.
- **Le chat dit où on en est** : il va vers ce qu'on regarde, attend devant la porte, dort quand
  personne ne répond, entre quand c'est prêt.
- **On passe d'un écran à l'autre en déplaçant la caméra**, sans changer d'image.
- Les mots et les boutons restent sous la ligne de sol, jamais dans le dessin.
- **Les mots disent ce qui se passe, sans image** : « Démarrage de Felis », « Connexion à ton Felis »,
  jamais « On rentre à la maison ». C'est le dessin qui raconte, pas le texte.
- Rien n'est joué pour faire joli à la place d'une vraie information : progression, décompte et
  lumière suivent ce qui se passe.
- Animations réduites : tout est déjà en place, et les textes suffisent seuls.

## 12. Avant de proposer un écran

- [ ] J'ai ouvert l'écran le plus proche dans la maquette et repris ses briques.
- [ ] J'ai listé les fonctions de l'écran actuel ; chacune a encore une place, et je dis où.
- [ ] Je l'ai regardé à 320, 390 et 1 440 px, en clair et en sombre, avec beaucoup d'éléments
      (douze agents, cinquante espaces, un nom très long) et sans aucun.
- [ ] Rien ne se touche, les bords sont alignés, rien ne dépasse.
- [ ] États prévus : vide, en attente, erreur, sans droit, déjà répondu.
- [ ] Tout se fait au clavier, le focus se voit, chaque bouton sans texte a un nom.
- [ ] Un seul bouton principal par zone, aucune couleur écrite à la main, aucun texte en dur.
- [ ] Les animations suivent le tableau, et disparaissent si l'appareil le demande.
- [ ] La PR montre une capture au téléphone et une sur ordinateur.
