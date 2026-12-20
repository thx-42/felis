# Chantiers ouverts

Point d’entrée pour reprendre le travail dans un nouveau fil, sans l’historique d’une conversation.
Chaque ligne renvoie à un plan autonome : contexte, choix de Teo, code existant, conception,
tests, critères de fin. Mettre à jour l’état ici dès qu’un chantier avance.

Dernière mise à jour : 2026-12-20.

## Comment reprendre dans un nouveau fil

1. Lire `AGENTS.md`, `.agents-local/consignes.md`, puis ce fichier.
2. Ouvrir le plan du chantier choisi et faire ce que dit sa section « Démarrer ».
3. Un chantier = une branche = une PR vers `dev`, dans son propre worktree.
4. En fin de chantier : mettre à jour l’état ci-dessous et la section « État » de la tranche.

Phrase à donner au nouveau fil : « Reprends le chantier <nom> de `docs/chantiers.md` ».

## Ordre et état

| # | Chantier | Plan | Dépend de | État |
|---|---|---|---|---|
| A | Gateway (tranche 28), PR #52 | `docs/tranches/32/00-gateway-pr52.md` | — | Fusionnée dans `dev` le 2026-12-19 (882d4bcb) ; reste le ménage (base de test, projet Photon) |
| B | Installation pnpm hors ligne | `docs/tranches/32/00-pnpm-allow-builds.md` | — | Fusionnée dans `dev` (#94, 572e1639) |
| 1 | Membres sans compte, liaison par code, création de compte plus tard | `docs/tranches/32/01-membres.md` | A | Fait (D-296), PR `feat/people-members` vers `dev`, à essayer par Teo |
| 2 | Journal des actions des agents | `docs/tranches/32/02-journal.md` | — | Fusionnée dans `dev` (#95, d78cb7bc), D-295 |
| 3 | Permissions « pour eux » par rôle | `docs/tranches/32/03-permissions.md` | 1 | À faire |
| 4 | Accords routés, premier qui répond ou commun accord | `docs/tranches/32/04-accords.md` | 1, 3 | À faire |
| 5 | Fiches de personnes | `docs/tranches/32/05-fiches.md` | 1, 2 | À faire |
| 9 | Fichiers : contenu lu (PDF, OCR), notes, recherche, onglet Fichiers | `docs/tranches/32/09-fichiers.md` | 2 | À faire (peut partir avant 1) |
| 6 | Documents liés aux personnes, graphe | `docs/tranches/32/06-bibliotheque.md` | 5, 9 | À faire |
| 7 | Qui est qui : rapprochement des noms | `docs/tranches/32/07-qui-est-qui.md` | 5, 6 | À faire |
| 8 | Suites d’un document : calendrier, rappels, e-mails, modèles et habitudes (quittances) | `docs/tranches/32/08-suites.md` | 3, 4, 6 | À faire |

Pas plus de deux chantiers en parallèle sur la machine (8 Go, un seul `pnpm check` à la fois).

## Références communes

- Décision de fond : D-293 dans `docs/decisions.md`.
- Tranche : `docs/tranches/32.md`.
- Maquette : `docs/maquettes/personnes-permissions.html`,
  https://claude.ai/artifact/7vSeDgZbHJWFVn4Y1x2gns (écrans : Membres, Ajouter une personne,
  Rôle, Accord, Fiche, Qui est qui, Suites, Journal, Créer son compte, Inconnu et code ; exemples
  Famille et Entreprise).
- Ces documents vivent sur la branche `docs/people-permissions-mockup` jusqu’à sa fusion dans
  `dev`.
