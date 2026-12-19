# PR 5 : fiches de personnes

Branche `feat/people-cards` depuis `dev` après les PR 1 et 2. Non critique pour l’essentiel :
schéma et routes par l’orchestrateur, écrans délégables (consignes locales).

## But (ce que Teo voit)

Écran « Fiche » de la maquette, ouvert en cliquant une personne dans Paramètres › Personnes ou dans la barre latérale ; onglets Infos, Documents, Liens :
- **Comment l’agent l’appelle, selon à qui il parle** (« Maman » avec Teo et Hugo, « Martine »
  avec Papa, « Mme Martine Durand » avec les extérieurs).
- **Aussi appelé(e)** : noms reconnus (PR 7 les remplit), ceux à confirmer en orange.
- **Ce qu’on sait** : informations avec leur source (« ✦ Paperasse, d’après l’avis
  d’imposition », ou le membre qui l’a saisie). L’agent ajoute seul ce dont il est sûr ; sinon il
  demande (bouton « Confirmer »).
- **Qui voit et modifie** : la personne voit et modifie la sienne (dans Paramètres du compte si
  elle a un compte, en le demandant à l’agent sinon), les admins toutes. Les autres ne la voient
  pas. Chaque changement indique qui l’a fait.
- Documents liés et graphe : PR 6.

## Existant à connaître

- Mémoire des agents : `apps/server/src/memory/` (blocs, notes, `personal-memory.ts`). La fiche
  n’est pas la mémoire : c’est une donnée partagée et sourcée, visible par la personne.
- Contexte d’un run : le contexte dynamique est hors du prompt système pour garder le cache
  (PR #64, `perf(runs)`). Ne rien ajouter au prompt système.
- Aujourd’hui (`apps/server/src/panel/`) pour les questions.

## Conception (tranchée)

- **Tables** : `card_fact` (`id`, `memberId`, `key`, `value`, `source`, `sourceDocId?`,
  `confidence`, `addedByMemberId`, `addedAt`, `confirmed`), `card_name` (`memberId`, `audience` :
  `member:<id>` | `role:<id>` | `external`, `value`).
- **Questions** (infrastructure réutilisée par les PR 7 et 8) : table `person_question` (sujet,
  options, destinataires, `answeredBy`, `answeredAt`). Envoyée à la personne concernée et aux
  admins ; la première réponse tranche, les autres voient « Répondu par … ». Affichée dans
  Aujourd’hui ; par message seulement si la question le demande.
- **Outils d’agent** (via `authorize()`, action `card.read` / `card.write`) : lire une fiche,
  proposer un fait avec une confiance (≥ 90 % : écrit ; sinon : question), corriger à la demande
  de la personne elle-même.
- **Nommer** : outil `people.lookup` et une ligne dans le contexte dynamique « personnes de cette
  conversation et comment les appeler ici ».
- Toute écriture → `recordChange` (PR 2).
- Sources et confiance obligatoires côté zod : pas de fait sans origine.

## Tests

- Un fait sûr à 95 % s’écrit ; à 70 % il crée une question, pas un fait.
- Visibilité : la personne voit la sienne, un admin toutes, un autre membre aucune (404).
- Deux destinataires d’une question : la première réponse ferme la question pour l’autre.
- Nom selon l’audience : l’agent reçoit « Maman » pour Teo, « Mme Martine Durand » pour un
  extérieur.
