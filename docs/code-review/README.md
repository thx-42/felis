# Revue de Felis sur dev

Révision [473203d1](https://github.com/thx-42/felis/tree/473203d1e363256215db74ca96fc88ca3dba0ea4), le 15 décembre 2026. La documentation est portée par une branche issue de main. Les chemins et numéros de ligne désignent dev.

**42 constats retenus**, dont 21 à traiter en priorité, 18 à traiter ensuite et 3 simplifications. Les deux rapports distinguent essais et lecture de code. Les conséquences possibles sont séparées des effets effectivement observés.

| Rapport | Périmètre | Priorité | Suite | Simplifications |
|---|---|---|---|---|
| [Première revue](01-revue.md) | Automatisation, mémoire, interface, machines, projets, objectifs, tableau, bibliothèque et fournisseurs | A1–A8, B1–B10 | A9–A16, B11–B16 | A17, B17–B18 |
| [Seconde passe](02-coeur.md) | Conversations, exécutions, profils, permissions, mémoire, propositions et flux | C2, C3, C5 | C1, C4, C6, C7 | — |

## Ordre de correction conseillé

1. **Préserver les données.** Commencer par B1 à B5 et C2. Avant suppression ou écrasement, vérifier que la sauvegarde, la version ou l’état du fil sont toujours valides. Inclure A8 pour les rattachements du bureau.
2. **Uniformiser la confidentialité.** Vérifier C3 avec les mêmes critères pour la recherche et le contexte, puis B6 après réouverture du registre. Aucun secret réel n’est nécessaire aux tests.
3. **Garantir les reprises.** Traiter C5 avec C7, puis les déclenchements A1 à A7 et B7 à B10. Vérifier les états persistés après panne et le nombre de départs réels.
4. **Fiabiliser les interactions et réduire les coûts.** Prioriser les cas reproduits C4 et C6. Mesurer les lectures sur les gros tableaux et les reconnexions avant de changer les requêtes. Les gains annoncés pour A17 et B18 sont des estimations.

## Méthode et contrôles

Les premières lectures spécialisées ont couvert les sessions Git, l’éditeur, les objectifs et le tableau. Après rédaction du premier rapport, huit sessions indépendantes de DeepSeek V4.1 Flash via OpenCode Go ont relu la file, la fin de tour, le flux, les profils, les conversations, la mémoire, les décisions et les connexions MCP. Chaque signalement a été confronté au code appelant. La seconde passe détaille les hypothèses écartées ou réduites. C1 provient de la relecture du serveur et du client.

| Contrôle | Résultat et portée |
|---|---|
| Nouvelle exécution de pnpm check sur une archive propre de dev | Succès, 1 645 tests réussis, 33 ignorés |
| Essais supplémentaires de cette passe, hors dépôt | Trois tests ciblés échouent comme décrit en C2, C4 et C6. Ils ont été ajoutés dans la copie temporaire après la suite standard. |
| Parcours de la revue précédente sur cette révision | Chromium 72/72, spawner Docker 30/30, MCP et IMAP 11/11. Certains tests se recoupent avec la suite standard. |
| Modèle réel lors de la revue précédente | 8/9 avec OpenCode Go. Voir A15 pour le cas restant. Aucun nouveau parcours en direct de Felis durant la seconde passe. |

Les tests standard réussis ne couvrent pas tous les ordres d’exécution imposés par les essais ciblés. Les tests de fournisseurs simulés établissent le comportement de Felis face aux réponses injectées. Ils ne mesurent ni la fréquence des pannes réelles ni les performances en production. La revue porte sur le code et les contrôles défensifs. Elle ne constitue pas une certification de sécurité. Aucun changement de comportement ni test permanent n’est inclus.
