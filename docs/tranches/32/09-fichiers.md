# PR 9 : fichiers lus, notés et retrouvés

Branche `feat/library-files` depuis `dev`, worktree `.worktrees/library-files`. Dépend seulement de
la PR 2 (journal). Peut partir avant les PR 1, 3 et 5. La PR 6 (personnes et types des documents)
s’appuie dessus.

## But (ce que Teo voit)

Écran « Fichiers » de la maquette : Bibliothèque › onglet **Fichiers**, en trois colonnes.
- **À gauche** : la liste des fichiers et une recherche « Chercher dans le contenu, les notes… ».
  La recherche parcourt le texte du fichier (texte du PDF, ou lu par reconnaissance de texte sur un
  scan ou une photo), ses notes, les données relevées, ses personnes et son nom. Chaque résultat
  dit **où** il a trouvé (« Trouvé dans le texte : … garantie pièce 2 ans »), mot surligné.
- **Au centre** : l’aperçu du fichier, le mot cherché surligné.
- **À droite**, trois onglets :
  - **Résumé** : deux phrases de l’agent, « Ce que <agent> a relevé » (montant, date, échéance,
    garantie… avec l’endroit du fichier), les personnes (vers leur fiche), « Lié à » (événement
    d’agenda, rappel, habitude, e-mail envoyé).
  - **Notes** : notes de l’agent et des humains, avec auteur et date ; « Ajouter une note ».
    L’agent relit les notes chaque fois qu’il retrouve le fichier et en ajoute quand il apprend
    quelque chose qui s’y rapporte (« Le technicien s’appelle Karim »).
  - **Texte lu** : le texte exact que la recherche parcourt, et comment il a été obtenu.
- « Ajouter des fichiers » ; les fichiers reçus dans une conversation, par une messagerie ou en
  pièce jointe d’un e-mail suivi arrivent ici aussi.

Côté agent : quand il cherche un fichier, il le retrouve par son contenu, ses notes et ses
personnes, et lit les notes avec le texte. Il n’oublie donc pas ce qui se rapporte à un fichier.

## Existant à connaître

- Bibliothèque : notes Markdown dans un dossier (`apps/server/src/library/library-store.ts`),
  index plein texte SQLite FTS5 `library_fts` (`library-index.ts`, colonnes `title`, `body`,
  `remove_diacritics`), outils d’agent (`library-tools.ts`), cible de bibliothèque par agent
  (`libraryTargetOf`, D-290 : bibliothèque propre aux agents personnels).
- Fichiers reçus : `apps/server/src/chat/uploads.ts`, `apps/server/src/api/files.ts`, fichiers
  Gateway (`gateway/files.ts`), pièces jointes des capteurs (`proactive/gmail-message.ts`,
  `imap.ts`).
- Front : `apps/web/src/library/` (onglets Notes, Mémoire, Skills ; `library-page.tsx`).
- Aucune lecture de PDF, de `.docx` ni de reconnaissance de texte aujourd’hui.

## Conception (tranchée)

- **Un fichier de la bibliothèque** = le fichier rangé sous `documents/` + une **note compagnon**
  Markdown (`documents/<nom>.md`). En-tête : `file`, `type`, `date`, `source` (conversation,
  messagerie, e-mail), `summary`, `data` (liste `{ key, value, where }`), `read`
  (`pdf-text` | `ocr` | `docx` | `plain`). Corps : les notes, une par bloc avec auteur et date.
  La PR 6 ajoute `people` à cet en-tête. Le graphe et les liens wiki existants marchent sans
  nouveau moteur.
- **Texte extrait** : rangé dans une table `document_text` (`workspaceId`, `path`, `text`,
  `method`, `pages`, `extractedAt`), pas dans la note (qu’il alourdirait).
- **Extraction**, dans une file de travail en arrière-plan, **un fichier à la fois** (machine de
  8 Go) :
  - PDF : texte par `unpdf` (MIT, pdf.js sans navigateur, maintenu par unjs). Page avec moins de
    20 caractères utiles : page scannée, ses images (`extractImages` d’`unpdf`) passent à l’OCR.
  - Images (JPEG, PNG, WebP) : OCR direct.
  - `.docx` : texte brut par `mammoth` (BSD-2).
  - Texte et Markdown : tels quels.
  - **OCR** : `tesseract.js` (Apache-2.0) dans un `worker_thread`, langues fournies par les
    paquets `@tesseract.js-data/fra` et `@tesseract.js-data/eng` (aucun téléchargement à
    l’exécution, marche hors ligne). Aucun envoi d’image à un service extérieur.
- **Lecture par l’agent** (après extraction) : une tâche d’agent par fichier produit `type`,
  `summary` et `data` par sortie structurée (zod, sur le texte extrait, tronqué). Elle consomme
  des jetons du fournisseur du workspace : un appel court par fichier ajouté, à dire à Teo.
- **Index** : nouvelle table FTS5 `document_fts` (`name`, `text`, `notes`, `data`, même
  `tokenize`). La recherche de la bibliothèque interroge les deux index ; `snippet()` par colonne
  donne le « Trouvé dans … ». Tri : nom > données > notes > texte, puis BM25.
- **Outils d’agent** (via `authorize()`, actions `library.read` / `library.write`, chaque écriture
  au journal de la PR 2) :
  - la recherche existante renvoie aussi les fichiers, avec l’extrait et l’endroit ;
  - `document_read` : résumé, données, notes et texte (paginé) d’un fichier ;
  - `document_note` : ajoute une note signée par l’agent. La description de l’outil demande de
    noter tout fait appris qui se rapporte à un fichier.
- **API** : `GET /api/workspaces/:ws/library/documents` (liste, recherche `q`),
  `GET …/documents/:path` (en-tête, notes, texte), `POST …/documents/:path/notes`, envoi de
  fichiers par la route d’envoi existante.
- **Front** : onglet Fichiers dans `library-page.tsx`, trois colonnes (liste, aperçu, onglets).
  Aperçu : images et PDF par le navigateur (`<iframe>` sur la route de fichier existante, avec le
  bon `Content-Disposition`), `.docx` par son texte.
- **Visibilité** : celle de la bibliothèque du workspace ou de l’agent personnel (D-290) ; la PR 3
  ajoute « seulement les siens », la PR 6 les personnes.
- Dépendances (`unpdf`, `mammoth`, `tesseract.js`, `@tesseract.js-data/*`) à noter dans
  `docs/decisions.md`, avec leur taille dans l’image Docker (objectif < 300 Mo).

## Tests

- Un vrai PDF texte → texte extrait, cherchable par un mot de la page 2, extrait renvoyé.
- Une vraie image de ticket (fichier de test) → OCR, cherchable par « TOTAL ».
- Une note ajoutée par l’agent → le fichier est retrouvé par un mot de la note, « Trouvé dans une
  note » ; entrée au journal.
- La lecture par l’agent avec un modèle simulé (`ai/test`) remplit `summary` et `data`.
- Un fichier d’un autre workspace n’est jamais renvoyé.
- Parcours navigateur : envoyer un PDF, le chercher par son contenu, ajouter une note.
