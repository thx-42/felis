# PR 2 : journal des actions des agents

Branche `feat/agent-activity-log` depuis `dev`, worktree `.worktrees/agent-activity-log`. Peut
partir avant la PR 1 (la colonne « pour qui » accepte tout membre). Les PR suivantes y écrivent.

## But (ce que Teo voit)

Paramètres du workspace › Journal (écran « Journal » de la maquette, filtres par type et par agent, détail dépliable) : chaque action d’agent, la
plus récente en haut. Filtres : type (Outil, Commande, Agenda, Bibliothèque, Fiche, Envoi, Refus),
agent, personne, période. Une ligne dit quoi, quel agent, pour qui, ce qui l’a permis (rôle,
accord de quelqu’un, confiance) ; dépliée, l’avant et l’après. Export. Le journal ne se modifie
pas et n’affiche jamais un secret.

## Existant à connaître

- `toolCall` (`apps/server/src/db/schema.ts`) : chaque appel d’outil est déjà enregistré (outil,
  entrée JSON, résumé, verdict `allow/ask/deny`, statut, `decidedBy`, résultat). Les commandes
  bash sont des appels d’outil. C’est la moitié « Outil / Commande / Refus » du journal.
- Devtools (`apps/server/src/devtools/`, D-276) montre le contexte d’un run, pas un journal.
- Mutations faites par les agents dans felis : agenda (`apps/server/src/proactive/event-tools.ts`,
  `calendarEntry`), bibliothèque (`apps/server/src/library/library-tools.ts`), mémoire
  (`apps/server/src/memory/memory-tools.ts`).
- Masquage des secrets : chercher l’existant (`rg -n "redact|{{vault" apps/server/src`) et le
  réutiliser, ne pas en écrire un second.

## Conception (tranchée)

- **Lecture** : `toolCall` reste la source des outils et commandes ; pas de copie.
- **Écriture** : nouvelle table en ajout seul `activity_entry` : `id`, `workspaceId`, `at`,
  `agentMemberId` (nul si un humain a agi directement), `forMemberId` (le demandeur, nul pour un
  run sans humain), `kind` (`calendar`, `library`, `card`, `send`, …), `objectType`, `objectId`,
  `summaryKey` + `summaryParams` (i18n, jamais de texte en dur), `before`/`after` (JSON masqué),
  `allowedBy` (`role:<id>`, `approval:<memberId>`, `confidence:<n>`), `toolCallId`. Aucune route
  ne la modifie ni ne la supprime.
- **Une seule fonction** `recordChange(db, entry)` appelée par chaque mutation d’agent. Cette PR
  la branche sur l’agenda, la bibliothèque et la mémoire ; les PR 5 à 8 sur leurs objets.
- **Demandeur** : celui qui a parlé en dernier dans le fil du run (même règle que `humanAsked`,
  D-086). Fil Gateway : le membre lié.
- **Vue** : `GET /api/workspaces/:ws/activity?kind&agent&person&cursor` fusionne `toolCall` et
  `activity_entry` par date, 50 par page. Admins : tout ; un membre : ce qui a été fait pour lui
  ou par ses agents personnels.
- **Export** : JSON ou CSV de la vue filtrée, téléchargé par le navigateur.
- Raccourci assumé : pas de purge. À revoir si la base dépasse quelques centaines de Mo.

## Tests

- Une création d’événement d’agenda par un agent écrit une entrée avec avant/après et demandeur.
- Une entrée contenant une référence de coffre ne montre jamais la valeur.
- Filtres et pagination sur une vraie base ; un membre ne voit pas les actions faites pour un autre.
- Aucune route `PUT`/`DELETE` sur le journal (test qui le vérifie).

## Hors périmètre

Fiches, documents, envois (ils écriront dans le journal dans leurs PR).
