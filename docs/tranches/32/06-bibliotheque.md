# PR 6 : documents liés aux personnes, graphe des liens

Branche `feat/people-library-links` depuis `dev` après les PR 5 et 9 (la PR 9 crée les fichiers de la bibliothèque, leur note compagnon, l’extraction du texte et l’onglet Fichiers ; celle-ci y ajoute les personnes et le classement).

## But (ce que Teo voit)

- Fiche › « Documents liés » : chaque document a un **type** (avis d’imposition, pièce
  d’identité, facture, courrier, bilan, Kbis…) et ses **personnes** ; filtres par type.
- L’agent **classe tout seul** chaque document qui arrive (pièce jointe d’une conversation, fichier
  reçu par la Gateway, pièce jointe d’un e-mail suivi par un capteur), marqué « ✦ Classé par … »,
  modifiable.
- **Graphe des liens** de la bibliothèque : les personnes y entrent (ronds) à côté des documents
  (carrés). Sur une fiche, la personne au centre avec ses proches et ses documents ; sur un
  document, ses personnes autour.

## Existant à connaître

- Bibliothèque = notes Markdown dans un dossier (`apps/server/src/library/library-store.ts`), liens
  wiki (`wikilinks.ts`), graphe local (`apps/web/src/library/link-graph.tsx`, type `LibraryGraph`
  dans `packages/shared`).
- Fichiers reçus : `apps/server/src/chat/uploads.ts`, fichiers Gateway (`gateway/files.ts`),
  capteurs e-mail (`apps/server/src/proactive/gmail.ts`, `imap.ts`).

## Conception (tranchée)

- **Un document de la bibliothèque** = le fichier sous `documents/` et sa note compagnon (créés
  par la PR 9) ; cette PR ajoute `people` (ids de membres) à l’en-tête.
  Le graphe et la recherche existants fonctionnent donc sans nouveau moteur.
- **Personnes dans le graphe** : nœuds virtuels `person:<memberId>` (non éditables comme notes),
  `LibraryGraph` gagne `kind: "note" | "document" | "person"`.
- **Entités tirées des documents** : la lecture d’un fichier relève aussi ses **parties** (émetteur
  d’une facture, agence d’un bail, médecin d’une ordonnance, entreprise cliente d’un contrat),
  chacune `person` ou `company`. Rapprochée d’une fiche existante (PR 7) : liée. Sinon : fiche
  créée « À vérifier » (`status: provisional`, `originDocPath`), sans question (la liste « À
  vérifier » en tient lieu). Les données relevées (adresse, SIREN, contact) deviennent des faits
  sourcés de la fiche. L’onglet Fichiers montre « Personnes et entreprises » sous le résumé.
- **Classement à l’arrivée** : la lecture de la PR 9 (texte, type, données) gagne les personnes par sortie structurée
  (zod), rapprochement des noms par la PR 7 ; tant que la PR 7 n’est pas là, seulement les
  personnes du fil.
- **Types** : vocabulaire ouvert, avec une liste suggérée dans le catalogue i18n.
- **`docScope: mine`** (PR 3) s’appuie désormais sur `people`.
- Chaque classement → journal (PR 2).

## Tests

- Un PDF reçu dans un fil Gateway devient un document typé lié à la personne du fil.
- Une facture d’une entreprise inconnue crée une fiche « À vérifier » avec l’adresse relevée ; une
  seconde facture de la même entreprise se lie à cette fiche au lieu d’en créer une autre.
- Une personne « seulement les siens » ne retrouve pas le document d’une autre.
- Le graphe d’une fiche renvoie ses documents et ses proches ; celui d’un document, ses personnes.
