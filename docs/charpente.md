# Charpente

Les décisions qui coûteraient cher à changer plus tard. Tout le reste se décide quand sa tranche
arrive. Les raisons détaillées sont dans `decisions.md`.

## 1. Pile

- **TypeScript partout, Node 26 LTS**, monorepo **pnpm**. Node exécute le TypeScript directement
  (suppression des types) : pas d'étape de compilation pour le serveur, `tsc` ne sert qu'à vérifier.
- **Serveur** : Hono. **Base** : SQLite (un fichier) par Drizzle. **Comptes** : Better Auth.
  **Modèles** : Vercel AI SDK. **Validation** : zod. **Tests** : Vitest. **Lint/format** : Biome.
- **Front** : React, Vite, TanStack Router et Query, Tailwind, shadcn/ui restylé par nos tokens.
- **Contrat client-serveur** : le client RPC typé de Hono (`hc`) et des schémas zod partagés.
  Pas de génération de code, pas de protocole maison.
- **Temps réel vers le navigateur** : un flux SSE par client, repris avec `Last-Event-ID`.
  Les machines (plus tard) parlent au serveur en WebSocket.

```
apps/server     Hono : API, auth, runs, sert aussi le front compilé
apps/web        React (navigateur, plus tard app Mac et mini-apps iPhone)
packages/shared schémas zod et types partagés
data/           volume : felis.db, agents/, vault.key   (jamais commité)
```

En tranche 1, **un seul conteneur** : le serveur sert le front. Le `spawner` et les computers
arrivent avec leur tranche.

## 2. Tout appartient à un workspace ; les agents sont des membres

- Chaque donnée (salon, fil, message, run, secret, fournisseur) porte un `workspace_id`.
- Un **membre** relie une identité à un workspace. Une identité est un **humain** (`user`) ou un
  **agent**. Les messages ont pour auteur un membre, jamais « l'utilisateur » ou « l'assistant ».
- Les `@handle` forment **un seul espace de noms** pour humains et agents (table `handle`), unique
  sur l'instance, comme sur Discord. Pseudo, avatar et handle d'un humain sont modifiables par lui (D-043) ;
  celui d'un agent ne change que sur un clic humain (le fichier est alors renommé).
- Identifiants : UUID v7 (triables par date), en texte.

## 3. Les agents sont des fichiers `.md`

`data/workspaces/<ws>/agents/<handle>.md` : un en-tête YAML (validé par zod) et un corps Markdown
(rôle, personnalité, consignes). Le fichier est la source de vérité ; la base n'en garde qu'un index.

- **Zone de pouvoir** : les champs de l'en-tête qui donnent du pouvoir ou coûtent de l'argent
  (handle, propriétaire, modèle, fournisseur et effort de réflexion, permissions, computer, MCP, sous-agents, `reports_to`,
  heartbeat, budget). Seul un humain les modifie, par l'interface.
- **Zone de texte** : nom, description, corps. L'agent pourra la modifier (outil `edit_self`, plus tard).
- Garantie : toute écriture d'un agent passe par `authorize()`, qui compare l'en-tête avant et
  après et refuse tout changement de la zone de pouvoir.
- **Agent chef** : un humain peut accorder à un agent la capacité de **gérer ses subordonnés**
  (ceux dont la chaîne `reports_to` mène à lui) : en créer, les modifier (zone de pouvoir
  comprise), les supprimer. Bornes : leur pouvoir reste **inclus dans le sien** (comme les
  workers), il ne touche jamais à sa propre zone de pouvoir ni à celle de son chef, et chaque
  changement passe par `authorize()` (demande d'approbation par défaut, réglable), laisse une
  trace et peut être annulé. Le fichier n'est **jamais monté en
  écriture** dans un computer.

## 3 bis. Mémoire et bibliothèque

- **Mémoire** : courte, **injectée dans le bloc `<felis-context>` en fin d'historique** (hors prompt système fixe, pour préserver le prompt cache et réduire l'autorité face aux injections, D-282), avec un budget de tokens. Une mémoire
  globale du workspace (lue par tous les agents) et une par agent. Chaque souvenir a un type
  (permanent, mentionné, déduit avec un niveau de confiance, temporaire avec expiration), une
  source (message d'origine), un auteur et une date. L'humain voit, corrige et efface tout.
- **Bibliothèque** : le second cerveau, longue et structurée, **jamais injectée en bloc** : les
  agents la consultent par outils (recherche plein texte, lecture, écriture). Des fichiers
  Markdown avec `[[wikiliens]]` dans `data/workspaces/<ws>/library/` (ou `data/agents/<id>/library/`
  pour la bibliothèque propre d'un agent personnel, D-285), au format d'un coffre
  Obsidian (on peut l'ouvrir dans Obsidian), indexés par SQLite FTS5.

## 4. Un seul point de contrôle des permissions

`authorize(actor, action, resource) → allow | deny | ask`. Toute action d'un agent y passe :
outils internes, et plus tard les demandes de permission des CLI (Claude Agent SDK `canUseTool`,
approbations de `codex app-server`, `requestPermission` d'ACP). `ask` produit une carte
d'approbation dans la conversation. **Les règles de l'utilisateur décident de tout**, y compris
« tout accepter ».

Tranche 1 : un agent peut seulement proposer des choix à cocher et son propre profil.
Tranche 2 : avec un computer, terminal et écriture de fichiers sont permis en **accès complet**
(défaut) ou passent par `ask` si l'agent est réglé sur « Demander » ; la lecture est libre. Tout
le reste est refusé.

## 5. Un run diffuse des événements, et son état survit

- Un **run** = un tour de travail d'un agent dans un fil. Il écrit des **événements** numérotés
  dans un journal SQLite en ajout seul (`event`) : début, texte (regroupé toutes les ~100 ms),
  outil, fin, erreur. Le navigateur s'y abonne en SSE et reprend où il en était après un
  rechargement ou une coupure réseau.
- Tranche 1 : le run s'exécute dans le processus serveur. Si le serveur redémarre, les runs
  `running` passent en `interrupted`, avec « Relancer un tour ».
- Les CLI d'abonnement tourneront aussi **dans le serveur** (D-036) : un redémarrage interrompt
  leurs runs comme les autres.

## 6. Secrets : des références au coffre

- Les secrets sont chiffrés (AES-256-GCM, `node:crypto`) dans la table `vault_secret`, avec une
  clé maîtresse dans `data/vault.key` (créée au premier démarrage) ou `FELIS_VAULT_KEY`.
- Partout ailleurs (config, en-tête d'agent, base) on ne stocke que `{{vault:nom}}`. La valeur
  n'est résolue qu'au moment de l'appel réseau, et **ne passe jamais** par le contexte d'un modèle.
- Le logger (pino) masque les champs sensibles et toute valeur du coffre chargée en mémoire.

## 7. Machines et computers (à partir de la tranche 2)

- Les computers et Docker sont des **processus séparés**. **Seul le `spawner` parle à Docker.**
- **Toute machine se connecte au serveur en sortant** (WebSocket), y compris la machine locale :
  le local n'est pas un cas particulier, et une machine distante s'enrôle sans ouvrir de port.
- **Le computer est un outil, pas l'agent** (D-036) : la boucle de l'agent, les appels au
  fournisseur et les identifiants (clés et connexions des CLI) restent dans le serveur ; l'agent
  n'y a jamais accès. Les outils intégrés des CLI (shell, fichiers) sont coupés et remplacés par
  les nôtres, qui agissent dans le computer.

## 8. Thème

Les tokens vivent dans `apps/web/src/theme/tokens.css` (variables CSS, v1.1 / D-144) et alimentent Tailwind
(`@theme`) et les composants. Aucun composant n'utilise de couleur, rayon ou ombre en dur.

**Direction (v1.1 / D-144)** : fond sombre gris-encre neutre ou papier clair sobre, accent **bleu pervenche**,
touches pixel et trames de dithering (Bayer 4×4) en matière de fond.

| Token | Clair | Sombre | Usage |
|---|---|---|---|
| `--bg` | `#f5f5f7` | `#0b0b0d` | fond de page |
| `--panel` | `#ffffff` | `#121216` | panneaux latéraux |
| `--surface` | `#ffffff` | `#17171c` | cartes, modales |
| `--raised` | `#ececf0` | `#1f1f26` | champs, pastilles |
| `--ink` | `#141418` | `#ededf2` | texte principal |
| `--ink-2` / `--ink-3` | `#52525e` / `#6f6f7d` | `#a1a1ad` / `#85858e` | texte secondaire / discret (AA) |
| `--line` | `rgb(20 20 24 / 0.09)` | `rgb(255 255 255 / 0.08)` | bordures |
| `--accent` | `#4a63e6` | `#7b93ff` | bleu pervenche : actions, focus |
| `--human` | `#198780` | `#2cc4ba` | sarcelle : marque des humains |
| `--ok` / `--warn` / `--danger` | `#1d8a4e` / `#b4690e` / `#c93333` | `#4ade80` / `#fbbf24` / `#f87171` | états |

| Token | Valeur |
|---|---|
| Polices | `Geist` (variable) pour le texte et `Geist Mono` pour le code et les chiffres. Licence OFL, embarquées, sans CDN |
| Rayons | `--r-xs` 6 px, `--r-sm` 8 px, `--r` 12 px, `--r-lg` 16 px, `--r-xl` 20 px, `--r-pill` 999 px |
| Tactile | `--touch: 44px` minimum ; zones sûres iOS (`viewport-fit=cover`, `env(safe-area-inset-*)`) |
| Mouvement | `prefers-reduced-motion` respecté |

**Têtes de chat** : les avatars classiques et les mascottes minimalistes partagent la même
silhouette en pixel art sur une grille de 32 pixels, oreilles pointues et joues légèrement
arrondies. Le style classique propose le pelage, les yeux, dix expressions et les accessoires.
La mascotte a une couleur unie et des yeux noirs ou blancs. Sans choix explicite, le style
reste classique et l’apparence dépend du handle. Un humain peut remplacer son avatar par une
photo. La teinte des agents reste libre. Le badge `AGENT` indique leur identité.
Au repos, clignements et frémissements d’oreille sont décalés entre les chats.
Le studio montre chaque option sur le chat courant et adapte ses colonnes à la place disponible.
Quand le pointeur approche, les pupilles et leurs reflets suivent ensemble la cible dans
l’iris fixe. La mascotte déplace ses yeux entiers. Les vignettes de choix restent immobiles
et les animations respectent la préférence de réduction des mouvements.

**Icône** : un chat noir aux yeux `^^` qui dépasse du bas, sur un fondu tramé roux. Les fichiers
sont dans `apps/web/public/` : `favicon.svg` suit le thème du système (sombre par défaut), les PNG
(favicon, écran d’accueil) sont en sombre. Sur un pelage noir, les avatars ont des yeux colorés.

**Thème** : suit le système par défaut (`prefers-color-scheme`), avec un choix explicite
clair / sombre / système dans les paramètres. Les deux thèmes sont livrés dès la tranche 1.
