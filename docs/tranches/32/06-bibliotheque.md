# PR 6 : documents liés aux personnes, graphe des liens

Branche `feat/people-library-links` depuis `dev` après la PR 5.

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

- **Un document de la bibliothèque** = le fichier, rangé sous `documents/`, plus une note
  compagnon Markdown dont l’en-tête porte `type`, `people` (ids de membres), `date` et la source.
  Le graphe et la recherche existants fonctionnent donc sans nouveau moteur.
- **Personnes dans le graphe** : nœuds virtuels `person:<memberId>` (non éditables comme notes),
  `LibraryGraph` gagne `kind: "note" | "document" | "person"`.
- **Classement à l’arrivée** : une tâche d’agent par fichier reçu : extraction de texte (outil
  existant ou `pdftotext` sur l’ordinateur de l’agent), type et personnes par sortie structurée
  (zod), rapprochement des noms par la PR 7 ; tant que la PR 7 n’est pas là, seulement les
  personnes du fil.
- **Types** : vocabulaire ouvert, avec une liste suggérée dans le catalogue i18n.
- **`docScope: mine`** (PR 3) s’appuie désormais sur `people`.
- Chaque classement → journal (PR 2).

## Tests

- Un PDF reçu dans un fil Gateway devient un document typé lié à la personne du fil.
- Une personne « seulement les siens » ne retrouve pas le document d’une autre.
- Le graphe d’une fiche renvoie ses documents et ses proches ; celui d’un document, ses personnes.
