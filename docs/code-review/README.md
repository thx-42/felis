# Revues de code de Felis sur `dev`

## Revue courante — 15 décembre 2026 (`8c114830`)

Revue complète post-`#32` couvrant l’ensemble du dépôt (`server`, `web`, `spawner`, `desktop`, `shared`, Docker, CI/CD, migrations SQL et licences). **60 constats structurés** (26 haute priorité, 29 priorité moyenne, 5 regroupements mineurs).

| Document | Contenu |
|---|---|
| [Suivi des corrections](SUIVI.md) | Liste à cocher par lots d’exécution (Lots 1 à 5) |
| [Sécurité, permissions & supply chain](03-securite-permissions.md) | Constats `D1`–`D22` : coffre-fort, `authorize()`, garde secret, artifacts/preview, SSRF, Git, Desktop, CI et licences |
| [Cœur serveur, infra & frontend](04-coeur-infra-front.md) | Constats `E1`–`E22` (runs, concurrence, migrations/index SQL, proactif, projets, VM/SSH, spawner, Desktop) et `F1`–`F16` (frontend, perf, A11y, i18n, thème, CI et tests) |

---

## Archive — Revue initiale (`473203d1`, corrigée dans `#32`)

Révision [473203d1](https://github.com/thx-42/felis/tree/473203d1e363256215db74ca96fc88ca3dba0ea4), le 15 décembre 2026. Les **42 constats** (21 prioritaires, 18 suivants, 3 simplifications) ont été intégrés dans `#32` (`207c6715`).

| Rapport | Périmètre | Priorité | Suite | Simplifications |
|---|---|---|---|---|
| [Première revue](01-revue.md) | Automatisation, mémoire, interface, machines, projets, objectifs, tableau, bibliothèque et fournisseurs | A1–A8, B1–B10 | A9–A16, B11–B16 | A17, B17–B18 |
| [Seconde passe](02-coeur.md) | Conversations, exécutions, profils, permissions, mémoire, propositions et flux | C2, C3, C5 | C1, C4, C6, C7 | — |

### Méthode et contrôles (archive `473203d1`)

Les premières lectures spécialisées ont couvert les sessions Git, l’éditeur, les objectifs et le tableau. Après rédaction du premier rapport, huit sessions indépendantes de DeepSeek V4.1 Flash via OpenCode Go ont relu la file, la fin de tour, le flux, les profils, les conversations, la mémoire, les décisions et les connexions MCP. Chaque signalement a été confronté au code appelant. La seconde passe détaille les hypothèses écartées ou réduites. C1 provient de la relecture du serveur et du client.

| Contrôle | Résultat et portée |
|---|---|
| Nouvelle exécution de `pnpm check` sur une archive propre de `dev` | Succès, 1 645 tests réussis, 33 ignorés |
| Essais supplémentaires de cette passe, hors dépôt | Trois tests ciblés échouent comme décrit en C2, C4 et C6. Ils ont été ajoutés dans la copie temporaire après la suite standard. |
| Parcours de la revue précédente sur cette révision | Chromium 72/72, spawner Docker 30/30, MCP et IMAP 11/11. Certains tests se recoupent avec la suite standard. |
| Modèle réel lors de la revue précédente | 8/9 avec OpenCode Go. Voir A15 pour le cas restant. Aucun nouveau parcours en direct de Felis durant la seconde passe. |
