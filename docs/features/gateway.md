# Gateway (connecteurs de messagerie)

Demande de Teo (2026-12-16) : pouvoir parler à ses agents depuis d’autres messageries que
l’interface web ou desktop de felis — **Telegram**, **Discord**, **WhatsApp** (numéro par défaut,
Agent WhatsApp en bêta, QR code, Business Cloud API), **iMessage** (via l’app Mac felis),
**Matrix** et **Slack** — avec plusieurs connexions possibles par messagerie. Les agents gardent
leurs outils, leur mémoire, leur ordinateur et les artefacts (envoyés en lien vers felis), mais
n’ont ni interface générative, ni prise en main, ni déverrouillage du coffre.

## Parcours

Maquette validée : `docs/maquettes/gateway.html` (D-285).

1. **Paramètres du workspace › Gateway** : visible par tous les membres. Les administrateurs
   (`workspace`) voient et gèrent toutes les connexions ; un membre normal choisit où ses agents le
   préviennent, relie son compte par code à usage unique, et peut ajouter un **Agent WhatsApp
   (bêta)** personnel.
2. **Plusieurs connexions par messagerie** : chacune porte son nom, son compte, son agent qui
   répond, sa politique de groupes (`mention`, `all`, `never`), sa liste de membres reliés et ses
   jetons dans le coffre.
3. **Refus par défaut** : un inconnu ne reçoit aucune réponse. Un membre génère un code à usage
   unique (10 min) dans felis et l’envoie en privé au bot/compte.
4. **Conversations unifiées** : chaque chat externe (ou fil Discord/Slack) correspond à un fil
   felis visible et continuable dans l’app.
5. **Commandes & accords** : `/new`, `/stop`, `/agent <handle>`, `/status`, `/limits` ; accords par boutons
   natifs (Telegram, Discord, Slack, Matrix) ou « oui » / « non » (WhatsApp, iMessage).
6. **Outils filtrés** : `show_ui`, `show_html`, `ask_choices`, `request_handover`, `mac_*`,
   `propose_*` et le déverrouillage du coffre sont retirés dans les fils Gateway ; les artefacts
   restent actifs et renvoient leur lien felis.

## Technique

Décision : D-285 (`docs/decisions.md`).
Bibliothèques serveur : `grammy` (MIT), `discord.js` (Apache-2.0), `@slack/socket-mode` +
`@slack/web-api` (MIT), `@whiskeysockets/baileys` (MIT), `matrix-js-sdk` (Apache-2.0), et pont
iMessage natif via l’app Mac (`apps/desktop`).

## Tâches

1. **Schémas partagés & base** : `packages/shared/src/gateway.ts`, tables `gateway_*` et migration
   SQL `0096_gateway.sql`.
2. **Cœur Gateway & filtrage des runs** : `apps/server/src/gateway/` (types, store, pairing,
   dispatch, commandes slash, approbations, lien avec `runs` et `agent-notices`), filtrage d’outils
   dans `runs/tools.ts` + `runs/tools-of-run.ts` + `runs/prompt.ts`.
3. **Routes API & webhooks** : `apps/server/src/api/gateway.ts`, route publique webhook WhatsApp
   Cloud/Agent et route pont Mac iMessage, câblage dans `app.ts`, `api.ts` et `main.ts`.
4. **Adaptateurs Telegram, Discord et Slack** : implémentation `GatewayAdapter` + tests unitaires.
5. **Adaptateurs WhatsApp (numéro, QR, Cloud, Agent bêta), Matrix et iMessage (+ pont desktop Mac)** :
   implémentation `GatewayAdapter` + pont Mac + tests unitaires.
6. **Interface Web & traductions (6 langues)** : onglet Gateway dans les paramètres du workspace,
   détail d’une connexion, assistant de connexion pour les 6 réseaux (et les 4 modes WhatsApp),
   dialogue d’appairage, catalogues `gateway.json` serveur & web dans les 6 langues.

## État

- Validé par Teo le 2026-12-16 : maquette `docs/maquettes/gateway.html` (plusieurs connexions par
  messagerie, WhatsApp par numéro par défaut, Agent WhatsApp bêta).
- Les six connecteurs, le filtrage des outils et l’interface en six langues sont implémentés.
- Les commandes indiquent le modèle actif ou prévu et le lien du fil (D-287).

## Messages privés et quotas

Dans Telegram, les échanges privés ont leur propre session sous le même agent dans felis.
Si une ancienne connexion utilise encore le fil principal, le prochain message ouvre une
session séparée. L’historique reste en place. Les réponses de cette session Telegram ne
déclenchent ni notification dans felis ni pastille de messages non lus.

En privé, `/limits` affiche les comptes de modèles accessibles au membre relié, comme le
panneau de felis. Selon le fournisseur, la réponse indique la part du quota consommée par
période, le solde restant ou l’absence de données. Les groupes ne reçoivent aucun quota.

## Présence et reprise

Au démarrage puis avant un arrêt normal, chaque connexion prévient les membres reliés dans
leur dernière conversation privée. Un groupe ne reçoit pas ces annonces. Une coupure brutale
empêche l’envoi du message de départ.

- `/new` ouvre une session sans effacer la précédente.
- `/sessions` liste les numéros et les titres de cette conversation. La coche indique la session active.
- `/resume 2` reprend la session 2 avec son historique. Le prochain message rejoint ce fil.

Chaque conversation externe, y compris chaque fil de groupe, a sa propre liste. Lors de la
mise à jour, seule la session encore reliée peut être identifiée avec certitude. Les anciennes
sessions restent consultables dans felis.

## Fichiers et images

Tout agent dans Gateway peut appeler `send_file` avec un chemin sur son ordinateur (`path`,
s’il dispose d’un ordinateur), une URL publique HTTP(S) (`url`, filtrée contre les adresses
privées) ou du texte généré (`content` + `name`). La destination est imposée par la
conversation active. Les fichiers de l’ordinateur passent par `computer.send` dans
`authorize()`, les URLs par `web.fetch`, et les fichiers texte par `message.post`. Un fichier
peut peser jusqu’à 20 Mio, sous réserve des limites du réseau.

Telegram, Discord, Slack, Matrix, WhatsApp (numéro, QR ou Cloud) et iMessage (Mac ou Photon)
acceptent les pièces jointes. Le pont Mac doit être à jour. Pour Slack, réappliquer le manifeste
et réinstaller l’application pour accorder `files:write` et enregistrer les nouvelles commandes.
Si un adaptateur ne prend en charge que le texte, Gateway propose un lien vers le fichier
protégé par les droits du fil. Le mode Agent WhatsApp bêta reste tributaire de la disponibilité
de son API d’envoi.
