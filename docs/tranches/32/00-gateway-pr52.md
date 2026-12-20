# Chantier A : terminer la Gateway (PR #52)

## Contexte

La Gateway permet de parler aux agents depuis Telegram, Discord, WhatsApp, iMessage (par l’app Mac
ou par Photon), Matrix et Slack. Branche `tranche-28`, worktree `.worktrees/tranche-28`, PR #52
vers `dev` : https://github.com/thx-42/felis/pull/52

## Fait le 2026-12-19

- `dev` fusionnée dans `tranche-28`, sans conflit.
- Pont iMessage de l’app Mac branché : `GET /gateway/imessage` liste les connexions de ce Mac,
  `ImessageSupervisor` (`apps/desktop/src/main/imessage-supervisor.ts`) lance un pont par
  connexion, démarre après le dernier message existant et garde son curseur.
- Message « Accès complet au disque » : le Mac remonte l’état (`POST /gateway/imessage/:id/status`),
  les réglages l’affichent.
- Aucune conversation Gateway ne crée de non-lu ni de notification dans l’app
  (`isGatewayThread`, `apps/server/src/chat/unread.ts`), anciennes sessions comprises.
- Fait par Codex dans le même fil : `/new`, `/status` et `/agent` montrent modèle et
  raisonnement (le lien « Ouvrir dans felis » est retiré) ; interrupteurs « message au démarrage »
  et « message à l’arrêt » par connexion (désactivés par défaut) ; plus de nom de connexion (on
  affiche l’agent).
- Invités Telegram retirés (316bfe68), remplacés par la tranche 32. Le message aux inconnus est
  remis pour toutes les messageries (fa428ff1).
- `pnpm test:browser` : 81/81. Transport Photon vérifié en réel (messages reçus, échos envoyés).

## Fusion

Fusionnée dans `dev` le 2026-12-19 (merge commit 882d4bcb), branche et worktree supprimés.

## Reste

1. Teo essaie l’app de test : `.worktrees/tranche-28/apps/desktop`, lancée avec
   `pnpm exec electron . --user-data-dir="$HOME/Library/Application Support/felis-tranche-28"`
   après `VITE_FELIS_VERSION=dev pnpm --filter @felis/web run build && node scripts/build.ts`.
   La base de test contient une table `gateway_guest` orpheline (migration annulée) : sans effet.
2. Pont iMessage par Messages jamais essayé en réel.
3. Supprimer `~/Library/Application Support/felis-tranche-28` quand Teo n’en a plus besoin ; supprimer le projet Photon de test ou régénérer son secret (passé en clair dans un
   fil).

## Démarrer

`cd .worktrees/tranche-28 && git pull`. Ne rien ajouter à la PR sauf correctif demandé par Teo.
