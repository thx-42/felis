# PR 5 : fiches de personnes

Branche `feat/people-cards` depuis `dev` après les PR 1 et 2. Non critique pour l’essentiel :
schéma et routes par l’orchestrateur, écrans délégables (consignes locales).

## But (ce que Teo voit)

Écrans « Personnes » et « Fiche » de la maquette. Barre latérale › **Personnes** : une fiche pour
chaque membre, et pour chaque personne ou entreprise que l’agent a rencontrée sans qu’elle soit
membre (filtres Tout, Membres, Personnes, Entreprises). Paramètres › **Membres** reste la liste de
ceux qui parlent à l’agent, avec leur rôle. Fiche : onglets Infos, Documents, Notes, Liens.
- **Fiches sans compte (entités)** : un plombier, une agence, un médecin, une entreprise cliente.
  Liées à aucun membre, seulement à des documents et à d’autres fiches. Celles que l’agent crée
  seul sont marquées « À vérifier » avec leur origine (« Ajoutée par Minou d’après « Facture
  chaudière.jpg » ») ; actions : C’est bon, Fusionner avec…, Supprimer, et pour une personne
  « Inviter à parler à <agent> » (elle devient membre, par code, PR 1, et garde sa fiche).
- **Cercles** : les fiches sont rangées par cercle (Famille, Location du studio, Maison et
  artisans, Santé ; Équipe, Clients, Locataires, Fournisseurs), dans Personnes comme dans
  Paramètres › Membres : un locataire n’est pas listé avec la famille. L’agent range chaque
  nouvelle fiche dans un cercle existant ou en propose un nouveau ; un humain la déplace (puce du
  cercle sur la fiche) et crée ou renomme les cercles. Un seul cercle par fiche.
- **Notes** sur toute fiche, de l’agent et des humains, signées et datées. L’agent les relit
  chaque fois qu’il est question de la fiche et en ajoute quand il apprend quelque chose.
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

- **Tables** : `card` (`id`, `workspaceId`, `kind` : `member` | `person` | `company`,
  `memberId` nul sauf pour un membre, `name`, `status` : `provisional` | `confirmed`,
  `originDocPath?`, `createdBy`, `createdAt`) ; `card_fact` (`id`, `cardId`, `key`, `value`,
  `source`, `sourceDocId?`, `confidence`, `addedByMemberId`, `addedAt`, `confirmed`) ;
  `card_name` (`cardId`, `audience` : `member:<id>` | `role:<id>` | `external`, `value`) ;
  `card_note` (`id`, `cardId`, `text`, `authorMemberId`, `at`), en ajout seul (une correction est
  une nouvelle note). La fiche d’un membre est créée avec lui ; inviter une entité « personne »
  la relie au nouveau membre (`memberId`), sans copier.
- **Cercles** : table `circle` (`id`, `workspaceId`, `name`, `position`, `createdBy`) et colonne
  `card.circleId` (non nulle ; un cercle « Autres » par défaut). Cercles proposés à la création
  du workspace selon son usage (famille ou entreprise), dans le catalogue i18n. L’agent choisit
  le cercle par sortie structurée à la création d’une fiche (outil `card.create`) ; déplacer une
  fiche ou gérer les cercles demande `manage`. Les cercles ne donnent aucun droit : les
  permissions restent celles du rôle (PR 3).
- **Fusion** : `mergeCards(from, into)` déplace faits, noms, notes et liens, garde l’ancien nom
  dans « Aussi appelé », journalisée ; jamais deux fiches membres fusionnées.
- **Visibilité d’une entité** : celle des documents qui l’ont fait naître (une fiche née d’un
  document de santé de Léa n’est visible que par Léa et les admins) ; les admins voient tout.
- **Questions** (infrastructure réutilisée par les PR 7 et 8) : table `person_question` (sujet,
  options, destinataires, `answeredBy`, `answeredAt`). Envoyée à la personne concernée et aux
  admins ; la première réponse tranche, les autres voient « Répondu par … ». Affichée dans
  Aujourd’hui ; par message seulement si la question le demande.
- **Outils d’agent** (via `authorize()`, action `card.read` / `card.write`) : chercher et lire
  une fiche (faits, notes, documents), proposer un fait avec une confiance (≥ 90 % : écrit ;
  sinon : question), ajouter une note, corriger à la demande de la personne elle-même. La
  création d’entités depuis les documents vient avec la PR 6.
- **Nommer** : outil `people.lookup` et une ligne dans le contexte dynamique « personnes de cette
  conversation et comment les appeler ici ».
- Toute écriture → `recordChange` (PR 2).
- Sources et confiance obligatoires côté zod : pas de fait sans origine.

## Tests

- Un fait sûr à 95 % s’écrit ; à 70 % il crée une question, pas un fait.
- Une entité fusionnée dans une autre : faits, notes et liens suivent, l’ancien nom est dans
  « Aussi appelé », une entrée au journal.
- Une note ajoutée par l’agent est retrouvée par la recherche de fiches.
- Visibilité : la personne voit la sienne, un admin toutes, un autre membre aucune (404).
- Deux destinataires d’une question : la première réponse ferme la question pour l’autre.
- Nom selon l’audience : l’agent reçoit « Maman » pour Teo, « Mme Martine Durand » pour un
  extérieur.
