# Règles des interfaces faites par un agent

Proposition jointe à la maquette « Felis, plus simple », en attente de validation. Elle deviendra
une partie du guide d'interface une fois la maquette validée.

felis dessine ces interfaces avec **A2UI 1.0** (D-047). AG-UI est un autre protocole (le transport
des événements entre un agent et une application) : felis ne l'utilise pas et n'en a pas besoin ici.

## Qui fait quoi

1. **L'agent choisit une recette et donne les données.** Il ne choisit ni couleur, ni taille, ni
   marge, ni police.
2. **Felis met en page.** Les composants portent le style, le clair et le sombre, le téléphone.
3. **Felis vérifie avant d'afficher.** Une description qui enfreint une règle est refusée avec la
   raison et la correction attendue ; l'agent recommence. L'utilisateur ne voit jamais le brouillon.

## Huit recettes

| Recette | Quand |
|---|---|
| Comparer | Choisir entre quelques options |
| Demander | Obtenir plusieurs réponses d'un coup |
| Régler | Ajuster des valeurs et voir le résultat |
| Lister | Parcourir des éléments semblables |
| Montrer | Un chiffre, une évolution |
| Avancer | Suivre des étapes |
| Informer | Une fiche courte |
| Voter | Décider à plusieurs |

Si aucune ne convient, l'agent répond en texte.

## Dix règles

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

## Groupes d'agents

Un groupe, ou un salon à plusieurs agents, a **toujours un chef** : le premier agent ajouté, tant
qu'on n'en nomme pas un autre. Retirer le chef oblige à choisir qui prend la suite ; s'il ne reste
qu'un agent, il devient chef. Le dernier agent ne se retire pas, on supprime le groupe.

Aujourd'hui l'app accepte un groupe sans chef, et la suppression d'un agent laisse son salon sans
chef. À l'intégration : interdire ces deux cas côté serveur et nommer un chef dans les groupes
existants qui n'en ont pas.

## Mouvement

| Geste | Mouvement |
|---|---|
| Ouvrir une conversation | Elle glisse depuis la droite ; revenir fait l'inverse |
| Ouvrir une carte ou un outil | L'écran s'ouvre depuis l'objet touché et y retourne |
| Passer d'un onglet à l'autre | Le contenu suit le sens de l'onglet, la pastille glisse |
| Un même visage sur les deux écrans | Il se déplace de l'un à l'autre |
| Changer d'espace, finir l'accueil | Fondu en trame de pixels |
| Une liste change d'ordre | Les lignes rejoignent leur place |

Entre 160 et 480 ms, sans bloquer le geste suivant. Rien ne bouge si l'appareil demande moins
d'animations.
