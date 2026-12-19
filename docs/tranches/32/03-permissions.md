# PR 3 : ce que les agents peuvent faire pour chaque rôle

Branche `feat/people-role-permissions` depuis `dev` après la PR 1. Tâche critique (`authorize()`,
permissions) : l’orchestrateur la fait lui-même.

## But (ce que Teo voit)

Paramètres du workspace › Rôles › un rôle (écran « Rôle » de la maquette) : « Ce que les agents
peuvent faire pour eux », chaque ligne en **Oui / Avec accord / Non**, groupée : Parler, Documents,
Organisation, Actions, Workspace. Documents accessibles : « tous les documents partagés » ou
« seulement les siens ». Un résumé « Ce que <agent> fera pour <personne> ». Propriétaire : tout,
non modifiable. Rôles proposés à la création : Famille / Lecture seule / Admin et Associé /
Collaborateur / Client (valeurs dans `DEFAULTS` de la maquette).

## Les permissions

`talk`, `others` (voir les conversations des autres), `docScope` (`all` | `mine`), `create`,
`receive`, `send` (document à l’extérieur), `delete`, `calendar`, `mailread`, `mailsend`,
`remind`, `web`, `computer`, `pay` (jamais « Oui » : au mieux « Avec accord »), `vault`, `manage`.

## Existant à connaître

- `apps/server/src/permissions/authorize.ts` : `PermissionRequest`, verdicts `allow/ask/deny`,
  point de contrôle unique (règle 4 d’`AGENTS.md`). `actions.ts` : la liste des actions.
- Rôles (D-244) : `apps/server/src/roles/`, règles pures dans `packages/shared` (`role-rules.ts`).
- Le verdict `ask` passe aujourd’hui par l’accord de l’humain du fil.

## Conception (tranchée)

- **Stockage** : un JSON validé par zod sur le rôle (`agent_group.for_them`), schéma et valeurs
  par défaut dans `packages/shared`. Plusieurs rôles : le plus permissif gagne, ligne par ligne
  (`y` > `a` > `n`), comme les droits des salons (D-244).
- **Règle unique** : `authorize()` reçoit `requester?: { memberId, forThem }`. Table de
  correspondance action → permission dans `actions.ts`. Verdict final = le plus strict entre le
  verdict actuel de l’agent et celui du demandeur. `a` → `ask`, `n` → `deny` avec un message clair
  pour la personne (catalogue i18n).
- **Qui tranche un `ask` venant d’une personne** : jamais la personne elle-même. Jusqu’à la PR 4,
  le propriétaire du workspace ; la PR 4 généralise.
- **Sans demandeur** (workflow, heartbeat) : comportement actuel inchangé.
- **`docScope: mine`** : jusqu’à la PR 6, seulement les fichiers de ses propres conversations ;
  la PR 6 l’étend aux documents qui lui sont liés.
- Les agents personnels ne sont jamais concernés : ils ne se partagent pas (D-293).

## Tests

- Unitaires `authorize` : matrice permission × verdict de l’agent × verdict du rôle.
- Intégration : une personne « Lecture seule » demande la création d’un document → refus poli ;
  « Famille » demande un envoi extérieur → accord demandé au propriétaire, pas à elle.
- Deux rôles cumulés : le plus permissif l’emporte.
- `pay` ne peut pas valoir « Oui » (zod).

## Hors périmètre

Routage des accords et commun accord (PR 4), liens documents-personnes (PR 6), envoi d’e-mails (PR 8).
