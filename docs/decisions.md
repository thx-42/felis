# Décisions

Une entrée par décision importante : contexte, décision, raison. La plus récente en bas.

## D-001 · TypeScript sur Node 26, sans étape de compilation serveur (2026-12-03)
- **Contexte** : la v0 en Rust devait tout réécrire faute de bibliothèques ; les builds ont saturé le disque.
- **Décision** : TypeScript partout, Node 26 LTS, qui exécute le `.ts` directement. Option
  `erasableSyntaxOnly`. pnpm (store partagé, liens physiques : peu de disque, worktrees bon marché).
- **Raison** : écosystème complet, pas de dossier de build côté serveur, mémoire faible.

## D-002 · Hono, Drizzle + SQLite, Better Auth (2026-12-03)
- **Décision** : `hono` 4.13 + `@hono/node-server` ; `drizzle-orm` 0.45 + `better-sqlite3` ;
  `better-auth` 1.7 + `@better-auth/passkey`.
- **Raison** : légers, typés, très adoptés. Le client RPC de Hono donne une API typée sans
  génération de code. Drizzle 1.0 (en RC) ajoute un pilote `node:sqlite` qui supprimera le module
  natif : on migrera quand il sera stable. Better Auth couvre passkeys et, plus tard,
  l'autorisation d'appareil (app Mac).

## D-003 · Vercel AI SDK pour les clés API (2026-12-03)
- **Décision** : `ai` 7 + `@ai-sdk/openai-compatible` pour OpenCode Go, DeepSeek et tout
  fournisseur compatible OpenAI. La liste des modèles vient de `GET /models` du fournisseur ;
  le catalogue models.dev (fenêtres de contexte, prix) arrivera avec la compaction.
- **Raison** : boucle d'outils, streaming, budget d'étapes (`stopWhen`) et modèles simulés pour
  les tests, déjà écrits.

## D-004 · Biome, Vitest, une seule CI locale (2026-12-03)
- **Décision** : Biome 2 (lint + format), `tsc` strict, Vitest 5 limité à 2 workers, script de
  taille des fichiers. Tout dans `pnpm check`.
- **Raison** : un seul outil rapide et sobre en mémoire ; OpenBot et agentes.chat font le même choix.
- **Révision du 13 décembre 2026** — Sur chaque PR prête à relire et chaque envoi vers `dev`, GitHub Actions
  lance en parallèle `pnpm run check:static` et cinq lots Vitest complémentaires. Le contrôle
  `check` exige les six succès. Les brouillons ont un contrôle distinct avec les vérifications statiques
  et les tests liés aux changements selon Vitest. Le passage en revue relance la suite entière,
  y compris les dépendances indirectes que Vitest ne peut pas détecter. Le cache des dépendances
  installées est lié à Node 26, au système, à l’architecture et aux fichiers de dépendances. Avant la PR, on peut lancer le workflow manuellement.
  En local, `pnpm check` garde les mêmes vérifications avec deux processus de test au maximum.
- Vitest réutilise les modules entre fichiers du même projet pour amortir les imports.
  Les suites de connexion restent isolées pour séparer les compteurs de tentatives par adresse.
  Chaque base SQLite part d’une copie du schéma vide migré. Les tests doivent refermer leurs
  ressources et restaurer toute modification globale, notamment les horloges. Pour rechercher
  une dépendance à l’ordre des fichiers, lancer `pnpm test --sequence.shuffle.files --sequence.seed=143`
  puis comparer avec `pnpm test --isolate`.

## D-005 · Front : React, TanStack, shadcn/ui restylé, streamdown (2026-12-03)
- **Décision** : React 19, Vite 8, TanStack Router et Query, Tailwind 4, composants shadcn/ui
  copiés puis restylés par nos tokens ; `streamdown` pour le Markdown en streaming.
- **Raison** : demandé, standard ; streamdown gère le Markdown incomplet pendant le flux.
- **Note** : OpenBot est en SolidJS et agentes.chat en React maison : on ne leur emprunte
  aucun composant, seulement des idées.

## D-006 · Abonnements : la méthode d'OpenBot (2026-12-03, pour la tranche 3)
- **Contexte** : étude du code d'OpenBot (`src/backend/claude-client.ts`, `app-server-client.ts`,
  `acp-client.ts`).
- **Décision** :
  - **Claude** : `@anthropic-ai/claude-agent-sdk` (`query()`), qui lance le binaire Claude Code
    officiel ; connexion par `claude auth login --claudeai` lancé par l'utilisateur ; permissions
    via `canUseTool` ; quotas via les événements `rate_limit_event`.
  - **Codex** : `codex app-server` (JSON-RPC sur stdio, protocole officiel d'OpenAI) ; connexion par
    `account/login/start` (navigateur ou code d'appareil) ; quotas par `account/rateLimits/read`.
  - **Gemini, OpenCode, Kimi, Copilot, Grok** : leur mode ACP natif, via `@agentclientprotocol/sdk`.
  - Binaires officiels à version fixée (fichier de verrou avec empreintes), comme OpenBot.
  - On s'annonce comme `felis` (`clientInfo`) ; on ne lit **jamais** les fichiers de jetons des CLI.
- **Raison** : les adaptateurs ACP de Claude et Codex (renommés `@agentclientprotocol/claude-agent-acp`
  et `codex-acp`, les anciens paquets `@zed-industries/*` sont dépréciés) ne donnent ni la connexion,
  ni les quotas, ni la voix. Une différence avec OpenBot : leurs outils intégrés sont coupés au profit des nôtres (D-036).
- **Point de vigilance (Claude)** : la doc d'Anthropic autorise un utilisateur à se connecter avec son
  propre abonnement au binaire Claude Code non modifié, mais interdit aux développeurs tiers d'offrir
  la connexion claude.ai dans leurs produits et leur demande une clé API, y compris avec l'Agent SDK.
  Usage personnel auto-hébergé : chacun lance lui-même le login du CLI officiel, felis ne touche
  jamais aux identifiants. Si felis est un jour distribué, le mode abonnement Claude devra être
  présenté comme tel et la clé API recommandée.

## D-007 · Voix : `codex app-server`, pas avant sa tranche (2026-12-03)
- **Contexte** : OpenBot fait la voix continue par `thread/realtime/start` de `codex app-server`
  (WebRTC, authentification par la connexion ChatGPT du CLI). Aucun appel direct à l'API Realtime,
  aucun jeton lu à la main. La dictée et la lecture passent par ElevenLabs (clé API).
- **Décision** : voie jugée **officielle** (protocole public du CLI officiel) ; on la reprendra.
- **Réserves** : fonctionnalité expérimentale de l'app-server, signalée instable sur le forum
  d'OpenAI. Sinon, l'API Realtime avec une clé API.

## D-008 · Ne pas forker OpenBot ni agentes.chat (2026-12-03)
- **Contexte** : « réutiliser avant d'écrire » pose la question du fork.
- **Décision** : on part de zéro, en reprenant leurs idées.
- **Raison** : ~1,9 million de lignes chacun ; agentes.chat est sous AGPL et sur Postgres, OpenBot
  est une app Electron en SolidJS, sous licence propre. Un fork, c'est maintenir un code qu'on ne
  connaît pas, l'inverse de la leçon de la v0. Aucune ligne de leur code n'est copiée.

## D-009 · Un seul conteneur en tranche 1 (2026-12-03)
- **Décision** : le serveur sert le front compilé. Pas de conteneur `web`, pas de `spawner` ni de
  computer avant la tranche 2.
- **Raison** : empreinte minimale, rien construit en avance.

## D-010 · Le computer avant les abonnements (2026-12-03)
- **Décision** : tranche 2 = computer (+ permissions, `ask_user`), tranche 3 = abonnements.
- **Raison** : Claude Code et Codex agissent sur un shell et des fichiers ; les faire tourner dans le
  serveur serait dangereux et alourdirait le serveur. agentes.chat les fait tourner dans le computer,
  ce qui rend aussi les runs indépendants d'un redémarrage du serveur.

## D-011 · Pas de tunnel ni de proxy embarqué (2026-12-03)
- **Contexte** : Teo expose son instance par Cloudflare Tunnel ; d'autres utiliseront autre chose.
- **Décision** : felis n'embarque aucun service d'accès. Il se configure pour vivre derrière
  (`FELIS_ORIGIN`, `FELIS_LISTEN`, `FELIS_TRUST_PROXY`) ; `docs/exposer.md` donne des exemples.
- **Raison** : c'est l'infrastructure de l'utilisateur, pas la nôtre ; empreinte minimale.

## D-012 · Git : Conventional Commits, worktrees, squash par tâche (2026-12-03)
- **Décision** : `lefthook` (hooks rapides, binaire unique) + `@commitlint/config-conventional` ;
  une branche et un worktree par tâche, fusionnés en `--squash` dans `tranche-<n>` ; `main` ne
  reçoit que des tranches validées, en `--no-ff`. Les délégués ne commitent pas.
- **Raison** : historique lisible (un commit par tâche), parallélisme sans conflit, relecture
  obligatoire avant tout commit. Les délégués tournent dans un bac à sable qui n'écrit pas
  toujours dans `.git` d'un worktree.

## D-013 · Messages privés avec les agents dès la tranche 1 (2026-12-03)
- **Contexte** : Teo veut parler directement à ses agents, comme aux amis sur Discord.
- **Décision** : un MP est un `channel` de `kind = dm` dans le workspace de l'agent, dont l'agent
  est l'agent principal (il répond donc à chaque message). Un espace « Agents » transversal liste
  tous les agents et les MP. Aucun nouveau mécanisme : mêmes fils, mêmes runs.
- **Raison** : tout reste rattaché à un workspace (charpente § 2) pour presque aucun code de plus.

## D-014 · Connecter des MCP : registre officiel, import JSON, serveurs personnalisés (2026-12-03, pour la tranche 4)
- **Contexte** : Teo veut donner des accès à ses agents (Gmail, GitHub…), en important beaucoup de
  MCP d'un coup, et pouvoir ajouter les siens.
- **Décision** :
  - **Catalogue** : le **registre MCP officiel** (`registry.modelcontextprotocol.io`, API REST v0.1
    publique, fichiers `server.json` qui décrivent les installations `remotes` et `packages` npm,
    PyPI ou OCI, avec leurs variables et en-têtes). felis en garde une copie locale synchronisée
    (la doc du registre demande aux hôtes de ne pas l'interroger en direct à chaque recherche).
    Au-dessus, une courte liste **d'officiels** maintenue par nous (GitHub, Google Workspace,
    Notion, Linear, Playwright…), car le registre contient beaucoup d'entrées tierces.
  - **Import en masse** : coller un bloc `mcpServers` au format Claude Desktop, Cursor ou VS Code ;
    les secrets détectés partent au coffre et sont remplacés par des références.
  - **Personnalisé** : serveur distant (URL ; aucune auth, OAuth, ou en-tête avec `{{vault:…}}`) ou
    local (commande, arguments, variables).
  - **Exécution** : les serveurs distants sont appelés par le serveur felis (SDK MCP officiel,
    client HTTP avec OAuth) ; les serveurs locaux (npm, PyPI, image) tournent **dans le computer**
    de l'agent, jamais dans le serveur (seul le spawner parle à Docker).
  - **Accès** : serveurs attribués par agent (zone de pouvoir), liste blanche d'outils, chaque appel
    passe par `authorize()` ; recherche d'outils quand ils sont nombreux.
- **Écartés comme dépendance par défaut** : Docker MCP Gateway (MIT, mais encore en bêta et il
  parlerait à Docker en dehors du spawner ; son catalogue d'images reste une source d'import
  possible) ; agrégateurs hébergés (Composio, Smithery, Pipedream) : comptes tiers et
  données qui transitent chez eux. Ils restent branchables comme serveurs distants personnalisés.
- **Exemples officiels vérifiés** : Gmail et les autres produits Google Workspace ont des serveurs MCP
  distants officiels (OAuth, en aperçu public depuis mai 2026, client OAuth à créer dans son propre
  projet Google Cloud) ; GitHub a un serveur distant officiel.

## D-015 · L'agent chef gère ses subordonnés (2026-12-03, pour la tranche « hiérarchie »)
- **Contexte** : Teo veut que l'agent principal, juste sous lui, crée, modifie et supprime les
  agents placés sous lui.
- **Décision** : capacité `manage_reports` accordée par un humain (zone de pouvoir). Périmètre :
  les agents dont la chaîne `reports_to` mène au chef. Leur pouvoir doit rester inclus dans celui
  du chef ; il ne modifie jamais sa propre zone de pouvoir ni celle de son chef. Chaque action
  passe par `authorize()` (approbation par défaut, réglable jusqu'à « tout accepter »), est
  journalisée et réversible (le `.md` précédent est gardé).
- **Raison** : délégation réelle sans escalade de privilèges ; cohérent avec la règle
  « un agent ne modifie jamais sa zone de pouvoir ».

## D-016 · Mémoire injectée, bibliothèque consultée (2026-12-03)
- **Décision** : deux systèmes distincts (charpente § 3 bis). Mémoire bornée en tokens et injectée ;
  bibliothèque en Markdown au format Obsidian, consultée par outils, indexée par SQLite FTS5
  (inclus dans SQLite, aucune dépendance).
- **Raison** : le prompt reste petit et stable ; le savoir long ne coûte que quand on le cherche.
  Le format Obsidian rend la bibliothèque lisible et modifiable hors de felis.

## D-017 · Logos des services : SVG Logos via Iconify (2026-12-03)
- **Décision** : `@iconify-json/logos` (CC0, ~2 300 logos officiels en couleur, dont Gmail, GitHub,
  OpenAI, Slack, Playwright). Seules les icônes utilisées sont embarquées (import à la compilation
  ou servies à la demande, le jeu complet pèse 8,8 Mo). Repli : l'icône déclarée dans le
  `server.json` du registre MCP, puis une icône pixel maison.
- **Écarté** : Simple Icons seul (CC0, monochrome) : OpenAI, Slack et Playwright en ont été retirés à
  la demande des marques.

## D-018 · Branches de tâche `tache-<n>/<tâche>` (2026-12-03)
- **Contexte** : git refuse qu'une branche `tranche-1` et une branche `tranche-1/t0-squelette`
  coexistent (une référence ne peut pas être à la fois un fichier et un dossier).
- **Décision** : la branche d'intégration reste `tranche-<n>` ; les branches de tâche deviennent
  `tache-<n>/<tâche>`.
- **Raison** : changement minimal de la convention.

## D-019 · Front-matter des agents lu avec `yaml` (2026-12-03)
- **Contexte** : les fichiers d'agent ont un en-tête YAML à lire, valider et réécrire.
- **Décision** : `yaml` 2.9 (ISC) pour l'en-tête, validé par zod ; la découpe autour des `---` reste
  de la colle de quelques lignes.
- **Écarté** : `gray-matter`, plus publié depuis des années et non typé en interne.
- **Note** : `better-sqlite3` 13.2 fonctionne sur Node 26 (macOS arm64) : le risque de T1 est levé
  en local, il reste à vérifier dans l'image Docker (T10).

## D-020 · Inscription directement par passkey, derrière une « porte » (2026-12-04)
- **Contexte** : risque noté en T4, l'inscription sans mot de passe avec Better Auth 1.7.
- **Décision** : l'extension passkey le permet (`registration.requireSession: false`,
  `resolveUser`, `afterVerification`). Une `RegistrationGate` dit qui a le droit de créer un
  compte ; fermée par défaut. E-mail synthétique `<id>@users.felis.invalid` (Better Auth en
  exige un). `/update-user` désactivé : le profil passe par notre API.
- **Dépendances** : `better-auth` et `@better-auth/passkey` 1.7 (MIT) ; `@simplewebauthn/server`
  en développement, pour les tests de cérémonie.

## D-021 · Jetons d'installation et de récupération (2026-12-04)
- **Décision** : le jeton voyage dans le fragment du lien (`/installation#…`,
  `/recuperation#…`) ; seule son empreinte est en base. `POST /api/setup` ou `/api/recovery`
  l'échange contre un contexte de 10 minutes, en mémoire, passé à la cérémonie. Le jeton
  d'installation (24 h, régénéré à chaque démarrage) reste valable tant qu'aucune passkey
  n'existe ; celui de récupération (30 min) est consommé à la vérification et vise le seul
  compte de l'instance.
- **Raison** : un jeton ne doit pas finir dans le journal d'un proxy ; un échec entre la
  création du compte et celle de la passkey ne doit pas bloquer l'instance.
- **À revoir** avec « plusieurs humains » : la récupération devra désigner un compte.

## D-022 · Le front parle à l'API par `fetch` et les schémas partagés, pas par `hc` (2026-12-04)
- **Décision** : chaque réponse est validée par son schéma zod de `packages/shared`.
- **Raison** : zod à chaque frontière donne les types et le contrôle à l'exécution ; `hc` ferait
  vérifier les types du serveur par le `tsc` du front.

## D-023 · Runs : le journal en base fait foi, un run à la fois par fil (2026-12-04)
- **Décision** : le texte reçu est groupé en événements `run.text` ; le SSE relit la table `event`
  et n'est réveillé que par un signal en mémoire. Un message envoyé pendant une réponse en
  déclenche une autre ensuite. Un run arrêté ou interrompu garde son texte partiel. Le flux SSE
  se ferme au bout de 5 minutes : la reconnexion revérifie la session.
- **Raison** : reprise exacte après un rechargement (curseur), sans état à synchroniser.
- **Dépendance** : `@ai-sdk/provider` en développement, pour typer les modèles simulés.

## D-024 · Image Docker : taille et commande d'administration (2026-12-04)
- **Constat** : `node:26-slim` pèse à elle seule 378 Mo décompressée sur arm64 (`docker image
  inspect`) ; l'image `felis` en fait 491. L'objectif « < 300 Mo » n'est donc pas atteignable
  décompressé avec cette base.
- **Décision** : garder la base ; retirer les dépendances jamais chargées (outils de build,
  React) et remplacer pnpm par un script `pnpm admin:recovery-link`.
- **À trancher par Teo** : changer de base (Alpine, distroless) ou relever l'objectif.

## D-025 · `streamdown` pour le Markdown, sans HTML brut (2026-12-04)
- **Décision** : `streamdown` 2.8 (prévu par D-005), avec `skipHtml`.
- **Coût** : le paquet principal du front passe à environ 530 Ko (165 Ko compressés). À découper
  si le chargement sur iPhone se révèle lent.

## D-026 · Photos de profil : type lu dans les octets avec `file-type` (2026-12-04)
- **Décision** : `file-type` (MIT) vérifie que les octets sont bien un PNG, JPEG ou WebP ; le
  recadrage et la réduction se font dans le navigateur, le serveur limite à 512 Ko.

## D-027 · `playwright` pour vérifier le parcours dans un vrai navigateur (2026-12-04)
- **Contexte** : Teo attend que la tranche soit vérifiée par des tests, pas à la main ; l'essai
  navigateur (T12) était un script jetable.
- **Décision** : `playwright` (Apache-2.0, dépendance de développement du serveur), piloté par
  Vitest, avec l'authentificateur virtuel de Chromium. Commande séparée `pnpm test:browser`, hors
  de `pnpm check` : il compile le front et lance un navigateur (machine à 8 Go).
- **Limite** : Chromium seulement ; ni Safari, ni iPhone réel, ni vraie clé d'API.

## D-028 · OpenCode Go : adresse documentée et session par fil (2026-12-04)
- **Constat** : aucune réponse ne passait avec une vraie clé (« Request is missing
  x-opencode-session »). La doc demande aux clients tiers un user-agent propre, un
  `x-opencode-session` stable par conversation et un trafic « typique d'un agent de code ».
- **Décision** : adresse `https://opencode.ai/inference/go/openai/v1` ; en-tête
  `x-opencode-session` = identifiant du fil, envoyé à OpenCode Go seulement ; on reste `felis`.
- **Risque** : Go est « conçu pour OpenCode et d'autres agents de code » ; felis est plus large.
- **Modèles gratuits** : réservés à OpenCode (HTTP 403 ailleurs, même avec une clé).

## D-029 · L'agent propose son identité, l'humain confirme (2026-12-04)
- **Contexte** : Teo veut qu'à sa naissance l'agent discute, demande son nom et mette à jour son
  pseudo et son handle ; le handle est dans la zone de pouvoir.
- **Décision** (Teo) : l'agent prépare une proposition affichée en carte ; l'écriture n'a lieu qu'au
  clic de l'humain. Même principe pour les changements ultérieurs. Intégré à la tranche 1, avec le studio.

## D-030 · Cartes dans le chat : deux outils sans exécution (2026-12-04)
- **Décision** : `ask_choices` et `propose_profile` sont des outils du Vercel AI SDK sans
  `execute` : un appel, autorisé par `authorize()`, devient une carte jointe au message et termine
  le tour. La réponse de l'humain est un message ordinaire.
- **Historique** : les cartes passées sont renvoyées au modèle en texte, sans rejouer les appels
  d'outils (certains fournisseurs exigent alors de renvoyer le raisonnement).
- **Risque** : non essayé avec un vrai modèle ; un modèle sans outils ne propose rien
  (« Remplir moi-même » reste), un fournisseur qui les refuse ferait échouer ses réponses.

## D-031 · Chat en aplats sur une grille 16×16 (2026-12-04)
- **Contexte** : Teo voulait des accessoires plus jolis et des yeux visibles ; les grilles 48, 32
  puis 24 avec contours ont été jugées trop détaillées et moins belles en petit.
- **Décision** (Teo) : aplats dessinés à la main, grille 16×16, accessoires en demi-pixels.

## D-032 · Silhouette fine et anguleuse (2026-12-04)
- **Contexte** : vu dans l'interface, le chat de D-031 paraissait trop rond à Teo.
- **Décision** (Teo) : variante A de `docs/maquettes/chat-angles.html` ; grille et aplats inchangés.

## D-033 · Permissions du computer : accès complet par défaut (2026-12-04, tranche 2)
- **Contexte** : Teo renvoie à OpenBot, qui offre « Workspace only », « Ask first » et
  « Full access », avec l'accès complet et l'approbation automatique par défaut.
- **Décision** : par agent, « Accès complet » (défaut) ou « Demander ». Chez nous le computer
  isolé joue le rôle de la limite « workspace ».
- **Conséquence** : un agent trompé par un contenu lu peut tout faire sur son computer, sessions
  ouvertes comprises, sans demander.

## D-034 · Écran par noVNC, pas la pile d'OpenBot (2026-12-04, tranche 2)
- **Contexte** : OpenBot diffuse le bureau avec Sunshine et Moonlight Web (WebRTC) et son
  navigateur par le screencast de Chromium. Sunshine est sous GPL, interdite ici.
- **Décision** : `x11vnc` et `@novnc/novnc` ; MPL-2.0 acceptée pour ce paquet, utilisé tel quel.
  Le bureau reprend ses paquets (`xvfb`, `openbox`, `lxterminal`, `pcmanfm`).

## D-035 · Chromium dans l'image du computer (2026-12-04, tranche 2)
- **Décision** (Teo) : inclus dès la tranche 2, pour la prise de main puis pour que les agents
  agissent sur le web (tranche 4).

## D-036 · La boucle et les identifiants restent dans le serveur (2026-12-04)
- **Contexte** : il était prévu de lancer les CLI d'abonnement dans le computer (D-010).
- **Décision** (Teo) : toute la logique d'un agent (boucle, appels au fournisseur, connexions des
  CLI) tourne dans le serveur ; le computer n'est qu'un outil pour agir sur sa machine.
- **Raison** : un agent ne peut ni lire ni faire fuiter ses jetons, même en accès complet.
- **Conséquences** : les outils intégrés des CLI doivent être coupés, sinon leurs commandes
  s'exécuteraient dans le conteneur de felis, à côté de la base et de `vault.key`. Claude Agent
  SDK le permet (liste d'outils et serveur MCP en processus) ; pour `codex app-server`, à vérifier
  en tranche 3. Chaque CLI lancé pèse sur la mémoire du serveur.

## D-037 · Les CLI d'abonnement, à la manière d'OpenBot (2026-12-04, pour la tranche 3)
- **Contexte** : lecture de la doc d'architecture d'OpenBot (`providers.md`, `agents.md`,
  `structure.md`, `workspace-sandbox.ts`).
- **Ce que fait OpenBot** : les CLI tournent comme processus enfants de son backend, chacun dans
  son groupe de processus (tué avec le CLI). Leurs connexions restent dans leurs dossiers
  (`~/.claude`, `~/.codex`), qu'OpenBot ne lit pas. Leurs commandes s'exécutent sur la machine
  hôte, dans le dossier de l'agent ; « Workspace only » les enferme (bubblewrap, bac à sable de
  Codex), « Full access » non : un agent en accès complet peut donc lire ces connexions. La base
  fait foi ; chaque fil garde l'identifiant de session du CLI. Une session sans tour est déchargée
  (Claude et ACP après inactivité, Codex 5 min après le dernier tour) puis reprise au tour suivant,
  sauf si une approbation ou une question attend. Un redémarrage pendant un tour le marque
  interrompu ; le message suivant reprend la session du CLI, ou, si elle est perdue, en ouvre une
  neuve avec un résumé des derniers messages (32 000 caractères au plus) et des outils pour relire
  l'historique.
- **Ce qu'on reprend** : processus dans le serveur, groupes de processus, identifiant de session par
  fil, déchargement après inactivité et reprise, résumé si la session est perdue.
- **Ce qui change chez nous** (D-036) : les connexions vivent dans le volume du serveur, jamais dans
  un computer ; les outils intégrés des CLI sont coupés, et ils reçoivent nos outils (terminal,
  fichiers, `ask_user`) par MCP, qui agissent dans le computer. Plus strict qu'OpenBot.
- **À vérifier en tranche 3** : couper le shell de `codex app-server` (OpenBot ne le fait pas).

## D-038 · Noms de modèles lisibles et logos des fournisseurs (2026-12-04)

- **Choix** : `prettyModel()` écrit l'identifiant comme on le lit (`deepseek-v4.1-flash` →
  « DeepSeek v4.1 Flash »), et `ModelLabel` y ajoute le logo du fournisseur. L'identifiant exact
  reste au survol et dans les données.
- **Logos** : `@lobehub/icons-static-svg` (MIT, maintenu, sans dépendance, un SVG par marque).
  Seuls les logos importés entrent dans le build, servis comme fichiers (`?no-inline`) car la CSP
  interdit les images `data:`. Les logos d'une seule couleur prennent la couleur du texte, pour
  rester lisibles dans les deux thèmes.
- **Rejeté** : `@lobehub/icons` (composants React), qui exige `@lobehub/ui` et `lucide-react`.

## D-039 · Effort de réflexion par agent, fixe ou automatique (2026-12-04)

- **Choix** : un réglage par agent, dans sa zone de pouvoir : « Par défaut du modèle » (rien
  n'est envoyé), un niveau fixe (faible, moyen, élevé, très élevé), ou **Auto** avec un plafond.
  Il passe par l'option `reasoning` du Vercel AI SDK, que chaque fournisseur traduit (`reasoning_effort`
  pour les API compatibles OpenAI).
- **Auto** : felis choisit à chaque étape, par une règle simple et lisible : faible après le
  résultat d'un outil ou pour une demande courte, moyen pour une demande de plusieurs lignes,
  élevé pour une longue demande, du code ou une demande d'analyse, de plan ou de débogage ;
  jamais au-dessus du plafond (élevé par défaut).
- **Limite** : certains modèles ignorent ou refusent ce paramètre ; s'il est refusé, le tour
  échoue avec l'erreur du fournisseur, et on repasse l'agent sur « Par défaut du modèle ».

## D-040 · Abonnement Claude par le Claude Agent SDK, comme OpenBot (2026-12-04, tranche 3)

- **Contexte** : la doc d'Anthropic réserve la connexion par abonnement (Pro, Max) à ses propres
  applications et la refuse aux produits tiers ; le Claude Agent SDK relève de ses conditions
  commerciales, pas d'une licence libre.
- **Décision** (Teo, en connaissance de cause) : faire comme OpenBot. L'utilisateur lance
  `claude setup-token` (le flux d'Anthropic) et colle le jeton ; il va au coffre et n'est résolu
  en `CLAUDE_CODE_OAUTH_TOKEN` qu'au lancement du processus. `ANTHROPIC_API_KEY` et les
  `CLAUDE_CODE_OAUTH_*` hérités sont retirés de son environnement. Le SDK et le CLI sont utilisés
  tels quels : aucun en-tête, identifiant de client ni prompt imité (règle 7).
- **Garde-fous** : l'interface prévient du risque de suspension au moment de connecter, et
  conseille une clé API pour les agents partagés. Outils intégrés coupés (`tools: []`), nos
  outils par MCP en processus, `settingSources: []`.
- **Exception** : le SDK est admis malgré sa licence (seule exception à la liste d'`AGENTS.md`).
- **Quotas** : le SDK émet lui-même des `rate_limit_event` (utilisation et remise à zéro par
  fenêtre : 5 h, 7 jours) pendant les tours ; felis les garde en mémoire et les affiche.
- **Rejeté** : lire les identifiants pour interroger les quotas d'Anthropic à côté du SDK (ce que
  fait OpenMausBot).
- **Vérification du jeton** : un tour d'un mot sur Haiku à la connexion (un faux jeton n'est pas
  détecté autrement) ; la liste des modèles, elle, ne fait aucun appel réseau.

## D-041 · Codex par `codex app-server`, shell retiré, nos outils dynamiques (2026-12-04, tranche 3)

- **Choix** : un `app-server` par connexion, `CODEX_HOME` à lui dans le volume, `config.toml`
  écrit par felis (`features.shell_tool = false`, `view_image = false`,
  `web_search = "disabled"`, plugins, skills et MCP coupés). `apply_patch`, qui ne se retire
  pas, est neutralisé : bac à sable `read-only`, politique `on-request`, toute demande
  `item/fileChange/requestApproval` refusée. Nos outils passent par `dynamicTools` et
  `item/tool/call` (API expérimentale : version de Codex épinglée). Connexion par code
  d'appareil, quotas par `account/rateLimits/*`.
- **Binaires** : Codex et le binaire du SDK de Claude (~410 Mo chacun décompressés) vont dans
  l'image `felis`, en version épinglée. L'objectif de 300 Mo est suspendu ; Teo : « on verra
  plus tard ».

## D-042 · Un logo partout où l'on nomme une marque ou un modèle (2026-12-04)

- **Choix** (Teo) : chaque mention d'un fournisseur (OpenAI, Anthropic, OpenCode…), d'un
  produit (ChatGPT, Codex, Claude) ou d'un modèle (GPT, Claude, DeepSeek, Kimi…) porte son logo,
  dans les cartes, les listes, les en-têtes et les messages d'erreur. Logos de
  `@lobehub/icons-static-svg` (D-038).

## D-043 · Le handle d'un humain devient modifiable (2026-12-04, retour de Teo sur la tranche 3)

- **Avant** : `charpente.md` voulait le handle d'un humain stable.
- **Décision** (Teo) : chacun change sa photo, son pseudo, son handle et une description d'une
  ligne depuis son profil. Le nouveau handle prend la place de l'ancien dans l'espace de noms
  commun (table `handle`), en une transaction ; l'ancien redevient libre.
- **Conséquence** : les messages identifient leur auteur par son membre, pas par son handle,
  donc rien ne casse ; mais une mention `@ancien` déjà écrite dans un message ne suit pas.
  L'interface le dit sous le champ.

## D-044 · Soi-même en bas de la colonne, comme sur Discord (2026-12-04)

- **Choix** (Teo) : en bas de la colonne des salons, son avatar, son pseudo et son @handle ; un
  clic ouvre les paramètres sur « Profil », le bouton ⚙ à droite ouvre les paramètres.
- **Paramètres** : comme la maquette `vision.html` (publiée sur Claude) : un écran à eux, plein
  écran, fermé par × ou Échap ; menu à gauche (Mon compte : Profil, Sécurité, Apparence, Mon
  chat ; Workspace : Fournisseurs), bandeau tramé « Paramètres » ; « Mon compte » en cartes deux
  par deux ; « Fournisseurs » est une page à part : « + Ajouter », une carte par fournisseur
  (logo, pastille « Connecté · ChatGPT Plus », « Abonnement via le CLI officiel Codex », jauges
  « Session 5 h » et « Semaine »). L'abonnement ChatGPT s'appelle « Codex » dans l'interface.

## D-045 · Enregistrer depuis une barre, comme sur Discord (2026-12-04)

- **Choix** (Teo) : plus de bouton « Enregistrer » par carte. Dès qu'une modification n'est pas
  enregistrée, une barre monte en bas de l'écran : « Réinitialiser » ou « Enregistrer les
  modifications ». Partir sans enregistrer est refusé : la barre tremble et rougit (`useBlocker`
  du routeur ; la fermeture de l'onglet demande aussi confirmation). Les onglets d'un même
  agent gardent le brouillon. Le thème, la photo et les passkeys restent des actions immédiates.
- **Place** : « Mon chat » devient une page à lui. Depuis la refonte du 16 décembre 2026,
  les choix sont regroupés par onglet avec un grand aperçu et des vignettes illustrées.
  Les réglages prennent place à côté de l’aperçu quand la largeur du conteneur le permet.
  Pour un agent, le studio passe dans un onglet « Apparence » en pleine largeur (il était dans
  une colonne étroite à droite de chaque onglet).

## D-046 · Passer une question, et l'agent le sait (2026-12-04)

- **Choix** (Teo) : une question d'un agent (`ask_user`, ou des choix à cocher) se passe par
  la × sur la zone de saisie ou par Échap. La carte garde la trace « passée » : l'agent la lit
  dans l'historique ; si un tour attendait la réponse, il reprend aussitôt avec « L'humain a
  passé ta question sans répondre ».
- **Exception retirée** : les questions de la naissance d'un agent se passent aussi (le refus
  `QUESTION_REQUIRED` n'existe plus).
- En route : fermer les paramètres renvoie à la dernière page visitée hors d'eux, plutôt qu'à
  l'historique du navigateur, qu'une sortie refusée pouvait laisser pointer sur les paramètres.

## D-047 · Interfaces générées : A2UI et HTML isolé, sans le runtime de CopilotKit (2026-12-04, tranche 3)

- **Demande** (Teo) : faire comme Open Intelligent UI (CopilotKit) pour qu'un agent montre de
  belles interfaces quand il a des questions, veut démontrer quelque chose ou propose une
  interface réactive.
- **Choix** : on reprend ses deux mécanismes, pas son code. `show_ui` : composants **A2UI 1.0**
  (standard de Google) rendus par **`@a2ui/react` et `@a2ui/web_core`** (Apache-2.0), habillés
  par nos jetons ; un bouton d'action renvoie à l'agent l'action et les données du formulaire.
  `show_html` : HTML généré dans une iframe `sandbox="allow-scripts"` sans même origine, CSP
  sans réseau (scripts de cdn.jsdelivr.net seulement), pont `felis.send(texte)` limité.
- **Pourquoi pas CopilotKit** : son rendu exige son runtime (AG-UI, provider, middleware) et un
  agent qui passe par lui ; nos trois moteurs (clé API, Codex, Claude) passent par nos outils.
  A2UI est le format sur lequel CopilotKit s'appuie lui-même.
- **Coût** : `@a2ui/web_core` amène Lit, `@preact/signals-core` et zod 3 dans le front.

## D-048 · Mentionner un agent le réveille (2026-12-04, tranche 3)

- **Choix** (Teo) : `@handle` dans un message réveille l'agent mentionné, qui répond dans le
  fil. Plusieurs agents mentionnés répondent l'un après l'autre (un tour à la fois par fil).
  Sans mention d'agent, l'agent principal du salon répond comme avant. Un agent ne réveille
  pas un autre agent (pas de boucle) ; un humain mentionné est mis en évidence.
- Les mentions (`@`, `#`, `$`) partent à part du texte, avec leurs identifiants, vérifiés par
  le serveur : le texte seul ne suffit pas à désigner un fichier ou un membre.

## D-049 · Skills au format Agent Skills (2026-12-04, tranche 3)

- **Choix** : une skill est un dossier `data/workspaces/<ws>/skills/<nom>/SKILL.md` (en-tête
  YAML `name`, `description`, corps en Markdown), le format ouvert d'Anthropic, lisible par
  d'autres outils. Paramètres › Skills pour les écrire. L'agent voit la liste (nom et
  description) et charge le corps par `use_skill` ; `$nom` le lui impose pour un tour.
- Avancé depuis la tranche « mémoire, skills » parce que `$` en a besoin ; le reste (skills
  écrites par les agents, fichiers annexes, partage) reste pour plus tard.

## D-050 · Commandes `/` (2026-12-04, tranche 3)

- **Choix** : `/plan <demande>` : l'agent répond par un plan, sans ses outils qui agissent
  (`bash`, `write_file`), et le présente avec un bouton « Lancer » ; `/usage` : quotas du
  fournisseur de l'agent et jetons consommés ; `/stats` : chiffres du fil (messages, tours,
  jetons, actions, durée). `/usage` et `/stats` sont calculés par le serveur, ne passent pas par
  le modèle et ne sont vus que par celui qui les tape.

## D-051 · happy-dom pour les tests du front qui ont besoin d'un DOM (2026-12-04, tranche 3)

- **Contexte** : `A2uiSurface` s'abonne par `useSyncExternalStore` et ne se rend pas en HTML
  statique ; le reste des tests du front s'en passe.
- **Choix** : `happy-dom` (MIT) en dépendance de dev, activé fichier par fichier
  (`// @vitest-environment happy-dom`). Les Custom Elements du catalogue A2UI ne s'y dessinent
  pas : leur rendu est vérifié dans Chromium (`pnpm test:browser`).

## D-052 · Pages générées servies par felis, pas en `srcdoc` (2026-12-04, tranche 3)

- **Contexte** : une iframe `srcdoc` hérite de la CSP de l'application (`default-src 'self'`),
  qui bloque les scripts en ligne et jsDelivr.
- **Choix** : `show_html` garde le HTML dans le message ; `GET /api/messages/:id/page` le sert
  avec sa propre CSP (`sandbox allow-scripts`, aucun réseau sauf scripts, styles et polices de
  cdn.jsdelivr.net, `frame-ancestors 'self'`) ; l'iframe a `sandbox="allow-scripts"`, donc une
  origine opaque : ni cookies, ni API. Le thème est passé par `postMessage` ; `felis.send`
  passe par la même route que les actions A2UI (2 000 caractères, un envoi par seconde).
- **Trouvé en route** : le middleware des en-têtes de Hono écrasait ceux d'une route ; il ne
  les remplace plus (`overwrite: false`), ce qui rend aussi aux fichiers envoyés leur CSP
  `sandbox`.

## D-053 · Les interfaces A2UI sont vérifiées par le serveur, icônes fournies (2026-12-04, tranche 3)

- **Contexte** : une démo demandée par Teo a donné « Cette interface n’a pas pu s’afficher » : le
  modèle avait nommé une icône hors du catalogue, ce que seul le navigateur voyait.
- **Choix** : le serveur passe chaque `show_ui` dans le même validateur que le navigateur
  (`@a2ui/web_core`, ajouté au serveur) ; un refus revient au modèle avec sa raison, et il
  corrige dans le même tour. Les noms d'icônes sont écrits dans le guide de l'outil. La police
  des icônes vient de `@material-symbols/font-400` (Apache-2.0, servie par felis).
- **Skills** : un outil `list_skills` les donne avec leur description, pour que l'agent ne les
  cherche pas par des commandes.

## D-054 · Salons et catégories gérés depuis la barre latérale (2026-12-04, tranche 3)

- **Contexte** : Teo veut des catégories de salon, puis pouvoir déplacer, renommer et supprimer
  salons et catégories. Le modèle n'avait ni catégorie ni création de salon.
- **Choix** : table `room_category` ; son identifiant est un UUID (v7), le nom n'est qu'un
  libellé. `channel` gagne `category_id` (facultatif) et `position`. Supprimer une catégorie
  remet ses salons hors catégorie ; supprimer un salon arrête ses réponses en cours puis efface
  ses fils et messages, après confirmation. Un nouveau salon demande l'agent qui y répond et
  naît avec un fil « Discussion » (sans création, supprimer « général » serait une impasse).
- **Interface** : menu « ⋯ », clic droit ou appui long ; glisser-déposer à la souris pour
  déplacer ; « Monter » et « Descendre » au clavier et au doigt.
- **Dépendances** : `@radix-ui/react-dropdown-menu` et `@radix-ui/react-context-menu` (MIT)
  pour les menus, leurs sous-menus et le clavier. Le glisser-déposer est celui du navigateur.
- **Conséquences** : les fichiers joints d'un salon supprimé restent dans l'espace de travail ;
  ses réponses disparaissent des statistiques. Pas de sous-catégorie.
- **Schéma** : `channel` et `room_category` sont dans `room-schema.ts` (limite de 300 lignes).

## D-055 · Les modèles de Codex appellent nos outils directement (2026-12-04, tranche 3)

- **Contexte** : le catalogue de Codex met tous les modèles GPT en `tool_mode: code_mode_only`.
  L'agent voyait `exec`, `wait`, les sous-agents, les skills et le prompt de Codex ; nos outils
  n'étaient joignables que depuis `exec`, dont l'hôte est coupé (D-041).
- **Choix** : au démarrage de l'`app-server`, felis relit le catalogue (`codex debug models`),
  le réécrit (`tool_mode: direct`, ni shell, ni `apply_patch`, ni sous-agents, ni prompt de base)
  et le donne par `model_catalog_json`. `config.toml` coupe aussi les skills de Codex, ses blocs
  de contexte et `request_user_input`. Un test lit la requête envoyée par le vrai binaire.
- **Écarté** : réactiver l'hôte du mode code (un moteur d'exécution sur le serveur).

## D-056 · Salons et fils comme sur Discord (2026-12-04, tranche 3)

- **Choix** : chaque salon (et chaque message privé) a sa conversation (`thread.is_main`) ; un fil
  naît toujours d'un message (`parent_thread_id`, `parent_message_id`) et l'agent y lit ce qui
  précède. Menu « ⋯ » : créer un fil, supprimer ; sur ses propres messages, modifier et forker.
- **Modifier = forker** (Teo) : la version modifiée part dans un nouveau fil où l'agent répond ;
  l'original reste. « Forker » fait de même sans changer le texte.
- **Supprimer un message** l'efface seul, arrête la réponse qui l'attendait et fait oublier les
  sessions des CLI de cette conversation.
- **Barre latérale** : les messages privés n'y sont plus (rail, « Messages », clic droit sur un
  agent). Les salons ont une description ; les fils se renomment et se suppriment au clic droit.
- **Existant** : le plus ancien fil de chaque salon devient sa conversation ; les autres restent
  des fils, sans message d'origine.

## D-057 · Identifiants par `uuid` (v7) (2026-12-04)

- **Contexte** : `randomUUIDv7` de Node n'ordonne pas deux identifiants d'une même milliseconde,
  alors que les messages sont triés par identifiant.
- **Choix** : `uuid` (MIT), dont `v7()` reste croissant dans le processus.

## D-058 · `/new` et nettoyage des noms (2026-12-04, tranche 3)

- **`/new [nom]`** (Teo) : fil vide dans le salon (ou message privé) lu, sans message d'origine,
  exception à D-056 ; sans nom, « Nouveau fil N » après le plus grand numéro du salon.
- **Noms** (fils, salons, catégories, descriptions) : ramenés à une ligne visible (ni saut de
  ligne, ni contrôle, ni caractère invisible) avant le contrôle de longueur, car ils entrent aussi
  dans les consignes de l'agent. SQL : requêtes paramétrées par Drizzle ; affichage : React échappe.

## D-059 · La CSP laisse passer les images du web et les styles en ligne (2026-12-04, tranche 3)

- **Contexte** : toute image `https:` était bloquée, et A2UI se met en page par des attributs
  `style`, bloqués aussi : images cassées et interfaces de travers.
- **Choix** : `img-src` et `media-src` acceptent `https:` (application et pages générées),
  `style-src` accepte `'unsafe-inline'`. Les scripts ne changent pas.
- **Risque assumé** : une image est une requête. Un agent trompé peut faire sortir du texte de la
  conversation dans l'adresse d'une image, chargée par le navigateur sans clic (et le site voit
  l'adresse IP de l'humain). Aucun secret du coffre n'entre dans ce que lit un modèle.
- **Pour resserrer** : un relais d'images côté serveur avec liste de sites ou clic pour afficher.

## D-060 · Réponses d'interface masquées, activité détaillée (2026-12-04, tranche 3)

- **Masquées** : ce qu'une interface ou une page envoie devient un message `hidden` : l'agent le
  lit, le fil ne montre que « Réponse envoyée ».
- **Activité** : événement `run.activity` (outil en cours, ou réflexion). Avec Codex, l'outil
  n'est connu qu'une fois ses arguments écrits : pendant ce temps la ligne dit « réfléchit ».
- **Markdown** : seul un `Text` (body) le rend ; titres, libellés, onglets et légendes sont
  dépouillés de leurs marques.
- **Écran d'un agent** : seulement par clic droit sur l'agent.

## D-061 · Salons privés (2026-12-04, tranche 3)

- **Choix** : un salon est ouvert à tous (arrivants compris) ou « privé » avec une liste
  (`channel_member`) d'agents et d'humains ; l'auteur et l'agent qui répond y sont toujours.
- **Appliqué côté serveur** : conversation, fils, fichiers envoyés, flux d'événements, décisions
  et runs passent par le même contrôle ; hors liste, le salon n'existe pas. Un agent hors liste
  n'est ni réveillé ni cité dans les consignes. Les messages privés ne sont qu'à leurs deux membres.
- **Limite** : l'instance n'a qu'un compte humain ; les invitations ne sont pas construites.

## D-062 · Fils temporaires (2026-12-04, tranche 3)

- **Choix** : `/temp` ou clic droit sur le salon. Jamais listé, lisible par son auteur seul,
  effacé (messages, réponses, actions, événements) quand on le quitte : autre page, rechargement,
  onglet fermé. Filet : sans nouvelle depuis 5 min, ou au redémarrage, le serveur l'efface.
- **CLI** : aucune session gardée ; Codex en `ephemeral`, Claude en `persistSession: false`.
- **Interdits** : joindre un fichier, forker ou ouvrir un fil depuis ses messages.
- **Ce qui reste** : ce que l'agent a fait sur son ordinateur, ce que le fournisseur du modèle
  garde selon ses règles ; la base n'est pas purgée au niveau disque.

## D-063 · Mot de passe facultatif, double authentification par TOTP (2026-12-04, tranche 3)

- **Demande de Teo** : créer un compte avec un simple mot de passe ; la passkey reste recommandée,
  pas obligatoire ; double authentification par TOTP.
- **Décision** : tout vient de Better Auth (`emailAndPassword`, plugin `twoFactor`, émetteur
  « felis ») ; on n'écrit que la colle. On se connecte par `@handle` : `POST
  /api/sign-in/password` retrouve l'e-mail synthétique du handle et passe la requête au
  routeur de Better Auth, pour que sa limite d'essais (10 par minute) et l'étape du code
  s'appliquent. `/api/auth/sign-in/email` reste fermé de l'extérieur.
- **Installation et récupération** : après le lien, l'humain choisit passkey (par défaut quand le
  navigateur la permet) ou mot de passe (`POST /api/setup/password` avec le contexte). Une
  récupération par mot de passe remplace l'ancien, **désactive le TOTP et ferme toutes les
  sessions** : le lien prouve l'accès au serveur, pas au second facteur perdu.
- **Règles** : 10 à 128 caractères ; le TOTP n'est proposé qu'avec un mot de passe (une passkey
  est déjà une double preuve) et ne s'applique qu'à la connexion par mot de passe ; dix codes de
  secours ; « ne plus demander sur cet appareil » 30 jours. La dernière passkey peut être
  supprimée si le compte a un mot de passe. Pas de réinitialisation par e-mail (il n'y en a pas).
- **Dépendances** : `uqr` 0.1.3 (MIT, sans dépendance) pour dessiner le QR code en SVG ;
  `@better-auth/utils` (déjà tiré par Better Auth) en développement, pour calculer les codes
  dans les tests.

## D-064 · Code en anglais, textes traduisibles par i18next (2026-12-04, tranche 3)

- **Demande de Teo** : tout le code en anglais, routes et endpoints compris, et un système de
  traduction posé tout de suite pour que tout se traduise facilement ensuite.
- **Renommés** : routes du front `/moi` → `/settings`, `/bienvenue` → `/welcome`
  (`…/fournisseurs` → `…/providers`, `…/naissance/…` → `…/birth/…`), `/installation` →
  `/setup`, `/recuperation` → `/recovery`, `/connexion` → `/login` ; paramètres `?onglet=` →
  `?tab=` (`profile`, `model`, `instructions`, `appearance`, `computer`), `?section=` aux valeurs
  anglaises (`profile`, `security`, `appearance`, `chat`, `providers`, `skills`), `?ecran=` →
  `?screen=`. Les chemins de l'API étaient déjà en anglais. Titres de tests et journaux en
  anglais. Les liens d'installation et de récupération déjà émis (anciens chemins) ne marchent
  plus : en relancer un.
- **Traduction** : `i18next` (MIT) partout, `react-i18next` (MIT) et
  `i18next-browser-languagedetector` (MIT) au front ; détection de langue de Hono
  (`hono/language`) au serveur. Les plus utilisés, typés (une clé inconnue ne compile pas),
  pluriels par `Intl.PluralRules`. Catalogues JSON par langue et par domaine, français de
  référence, anglais livré ; un test compare clés et variables de chaque langue au français.
- **Erreurs** : `AppError(code, clé, { params })` ; le message est traduit dans la langue de la
  requête (`Accept-Language`, envoyé par le front). Textes écrits dans le chat et consignes des
  modèles : langue du workspace. Règles complètes : `docs/i18n.md`.
- **Langue de l'interface** : choix enregistré dans le navigateur, sinon celle du navigateur,
  sinon le français ; Paramètres › Apparence › Langue.

## D-065 · Plus de fournisseurs par clé API (2026-12-04, tranche 3 bis)

- **Choix** : OpenAI, Anthropic, OpenRouter et Inception s'ajoutent aux presets à clé.
  OpenAI et Anthropic passent par leur propre API (`@ai-sdk/openai`, Responses ;
  `@ai-sdk/anthropic`, Messages) ; OpenRouter et Inception par la couche compatible OpenAI.
- **Vérification de la clé** : OpenRouter et Inception donnent leur liste de modèles sans clé.
  La clé est essayée sur `/key` (OpenRouter) ou par un appel d'un jeton (Inception).

## D-066 · Les CLI en ACP tournent dans le serveur, outils coupés (2026-12-04, tranche 3 bis)

- **Contexte** : OpenBot laisse leurs outils aux CLI ; chez nous ils agiraient à côté du coffre.
- **Décision** (Teo m'a laissé choisir) : comme Codex et Claude (D-036). Un CLI n'entre que si la
  coupure de ses outils est prouvée sur le vrai binaire.
- **Rejeté** : les lancer dans l'ordinateur de l'agent, qui pourrait alors lire leur connexion.

## D-067 · Pas de moteur ACP tant qu'aucun abonnement ne l'attend (2026-12-04, tranche 3 bis)

- **Contexte** : Teo n'a aucun des abonnements visés (Gemini, Copilot, Kimi, Cursor, Grok…).
  Copilot, Cursor, Gemini et Devin ne se branchent pas sur un faux modèle : sans compte, la coupure
  de leurs outils (D-066) ne se prouve pas.
- **Décision** (Teo) : la tranche 3 bis se clôt sur les clés API (D-065) et la preuve faite sur
  OpenCode. Le moteur ACP sera construit quand un abonnement réel l'attendra (règle « rien en
  avance »), en rejouant la méthode de preuve de `docs/tranches/3bis.md`.

## D-068 · Tranche 4 : MCP et navigateur, choix techniques (2026-12-04)

- **Qui décide** : Teo ne tranche que l'UX et l'UI ; les choix techniques sont décidés par
  Claude et notés ici (règle ajoutée à `CLAUDE.md`, « Qui décide quoi »).
- **Choix** : ceux du tableau « Choix techniques » de `docs/tranches/4.md` : SDK MCP officiel
  (`@modelcontextprotocol/sdk`, MIT) pour les distants, appelés par le serveur, OAuth du protocole
  avec jetons au coffre ; serveurs locaux et Playwright MCP (`@playwright/mcp`, Apache-2.0) dans le
  computer par un `exec` en flux du spawner, **sous un utilisateur `mcp`** distinct d'`agent`
  pour que l'agent ne lise ni leurs secrets (`/proc/<pid>/environ`) ni le profil du navigateur ;
  liste blanche d'outils par agent ; `readOnlyHint` traité comme une lecture ; `find_tools`
  au-delà de 40 outils ; copie locale du registre MCP synchronisée chaque jour.

## D-069 · `jsonc-parser` pour l'import des configurations MCP (2026-12-04, tranche 4)

- **Choix** : `jsonc-parser` 3.3.1 (MIT, Microsoft, celui de VS Code) lit le bloc collé : les
  fichiers MCP de VS Code acceptent commentaires et virgules finales, que `JSON.parse` refuse.

## D-070 · Secrets des serveurs MCP (2026-12-04, tranche 4)

- Un secret détecté (variable ou en-tête au nom évocateur, `clientSecret` OAuth) part au coffre
  sous `mcp-<serveur>_<variable>` : `_` ne peut apparaître ni dans un nom de serveur ni dans la
  variable normalisée, donc deux serveurs ne partagent jamais un secret.
- Supprimer un serveur ne retire du coffre que **ses** secrets (ce préfixe) : une configuration
  peut citer un autre secret du coffre, qui doit survivre.
- Limite connue : un secret placé dans `args` ou dans l'URL n'est pas détecté.

## D-071 · Les écrans de la tranche 4 viennent de la maquette Vision (2026-12-04)

- **Contexte** : Claude a dessiné une maquette `tranche-4.html` sans reprendre l'écran MCP déjà
  présent dans la maquette Claude Design « Vision » ; Teo l'a relevé.
- **Décision** : la référence est `vision.html#param-mcp` ; le doublon est supprimé. Pour les
  tranches suivantes, partir d'abord des maquettes Claude Design existantes.
- **Conséquence** : permission par outil et par agent (Autoriser, Demander, Refuser), à porter
  dans l'en-tête `mcp` de l'agent.

## D-072 · Outils MCP dans les runs (2026-12-04, tranche 4)

- **Liste des outils** : lue au début de chaque run et gardée dans `mcp_server`. Un serveur local
  déjà connu n'est pas relancé (ni son computer) tant qu'aucun de ses outils n'est appelé ; sa
  liste est relue au bout d'un jour.
- **Permission par outil** (maquette) : `mcp[].tools` de l'en-tête vaut `allow`, `ask` ou `deny`
  par outil. Sans choix écrit, un outil « lecture seule » passe, les autres suivent l'accès de
  l'agent. Sur une demande d'un outil MCP, le troisième bouton devient « Toujours autoriser cet
  outil » (il n'ouvre pas l'accès complet).
- **Plus de 40 outils** : `find_tools` puis `call_found_tool` ; la ligne d'action garde le vrai
  nom de l'outil.
- **Images** d'un résultat : rendues à Claude et Codex ; aux agents à clé API, seulement leur
  nombre (beaucoup d'API compatibles refusent une image dans un résultat d'outil).
- Tout résultat repasse par le masque des secrets du coffre avant le modèle.
- Corrigé en route : l'import et l'ajout d'un serveur prenaient `Bearer {{vault:x}}` pour un
  secret en clair et le remplaçaient.

## D-073 · OAuth des serveurs MCP (2026-12-04, tranche 4)

- Le flux est celui du SDK MCP ; felis s'enregistre sous son nom. Client (enregistré ou saisi)
  et jetons vivent au coffre (`mcp-<serveur>_oauth-client`, `…_oauth-tokens`), effacés avec le
  serveur ; une autorisation en cours ne reste qu'en mémoire, 10 minutes, liée à son utilisateur.
- Un run renouvelle un jeton mais ne demande jamais rien : le serveur passe « À reconnecter ».
- **GitHub n'accepte pas l'enregistrement automatique** (vérifié le 2026-12-04) : son entrée
  officielle prend un jeton d'accès personnel, ou l'ID et le secret d'une application OAuth.
  Google Workspace exige ton client Google Cloud ; Notion et Linear s'enregistrent seuls.
- Donner un computer à un agent lui coche le navigateur ; l'ajouter le coche à ceux qui en ont un.

## D-074 · Services officiels et brouillons du registre (2026-12-04, tranche 4)

- Officiels maintenus dans le code (`mcp/officials.ts`) : GitHub, Google Workspace (trois
  serveurs : Gmail, Drive, Agenda), Notion, Linear, Playwright.
- « Installer » depuis le registre ne crée rien d'office : il prépare un brouillon que l'humain
  relit et complète (secrets, variables) dans « Personnalisé ». Un paquet npm ou PyPI se lance
  par `npx` ou `uvx` à la version publiée.

## D-075 · Un computer suit les mises à jour de son image (2026-12-04, tranche 4)

- **Constat** : un conteneur créé garde son image ; après une mise à jour, un agent existant
  n'aurait ni Node ni le navigateur.
- **Décision** : au démarrage d'un computer, le `spawner` recrée le conteneur si l'image a
  changé (un computer resté allumé suit à son prochain démarrage). Les volumes (fichiers de
  l'agent, profil du navigateur) restent ; seul `/tmp` et ce qui est hors de ces dossiers repart
  de l'image.

## D-076 · SDK MCP v2 et confirmations demandées par un serveur (2026-12-05, tranche 4)

- **Constat** à l'essai : Gmail se connectait mais retirait tous les mails
  (`DATA_PROTECTION_POLICY`). D'après le guide Google « mcp-elicitation », le client doit parler
  le protocole 2026-07-28 et déclarer l'élicitation par formulaire.
- **Dépendances** : `@modelcontextprotocol/client` et `/core` 2.4.0 (SDK officiel, Apache-2.0)
  remplacent `@modelcontextprotocol/sdk`, gardé en développement comme faux serveur ancien ;
  `/server` et `/node` pour le faux serveur récent.
- Un serveur distant est sondé en 2026-07-28 (repli sur l'ancien protocole). SSE et serveurs
  locaux restent sur l'ancien : un ancien serveur local peut s'arrêter sur la sonde.
- Quand le serveur demande une confirmation (`input_required`), l'appel **revient en attente** et
  utilise les approbations existantes : « Autoriser » envoie `ALLOW_ONCE`, « Toujours »
  `ALLOW_TOOL_ALWAYS`, « Refuser » n'envoie rien. Jamais de réponse automatique, même en accès
  complet. La question est gardée en base (`tool_call.confirmation_json`, migration `0018`).
- Seul un choix unique contenant `ALLOW_ONCE` est géré ; toute autre question échoue avec un
  message clair. Un ancien serveur qui interroge pendant l'appel reçoit un refus.

## D-077 · Catalogue à nous, serveur proposé par l'agent, accès en une coche (2026-12-05, tranche 4)

- **Demande de Teo** : pas de Composio pour l'instant ; un catalogue à nous ; un agent capable de
  proposer et préconfigurer un serveur puis d'accompagner ; une activation sans détour.
- **Catalogue** (`mcp/catalog.ts`) : 31 entrées en quatre catégories. Les adresses distantes ont
  répondu le 2026-12-05 ; les entrées « en 1 clic » annoncent l'enregistrement automatique du
  client (non rejoué service par service). Asana et Slack, qui ne l'annoncent pas, sont écartés.
  GitHub (jeton) et Google (client OAuth) ont un guide pas à pas.
- **Outil `propose_mcp_server`** : une carte dans le chat, rien n'est ajouté sans un clic humain.
  Trois sources : le catalogue, une adresse distante, une commande lancée dans un computer. La
  carte montre l'adresse ou la commande. Les valeurs sont tapées par l'humain, les secrètes vont
  au coffre ; une proposition contenant `{{…}}` est refusée (elle enverrait un autre secret à ce
  serveur). L'agent ne s'accorde jamais rien : l'humain coche qui reçoit le serveur.
- Après validation (ou retour de la connexion OAuth, qui revient dans le fil), l'agent reçoit un
  message caché avec l'état et le nombre d'outils, sans texte venu du serveur, et enchaîne.
- **Activation** : un serveur ajouté depuis l'interface est donné à **tous les agents** et ses
  outils sont lus aussitôt (un serveur local : aux agents qui ont un computer) ; on décoche
  ensuite. La page montre une carte par serveur avec une pastille par agent ; le tableau « Accès
  par agent » et la case « Activé » par outil disparaissent (la permission « Refuser » suffit).
  S'écarte de la maquette `#param-mcp`.
- La synchro du registre officiel accepte désormais jusqu'à 2 000 pages (il en dépasse 200).

## D-078 · Un appel d'outil se lit en une ligne (2026-12-05, tranche 4)

- **Demande de Teo** (format donné par lui) : état (spinner, coche verte, croix rouge) ·
  « Utilise <outil> » [depuis <logo> Fournisseur], le fournisseur seulement pour un outil MCP.
  Traduit comme le reste ; le nom d'un outil MCP reste celui que son serveur annonce.
- La ligne se déplie sur les arguments et le résultat. Une commande n'apparaît plus sur la
  ligne : `bash` accepte une `description` en quelques mots, affichée à sa place (sinon
  « Terminal »). La demande d'approbation montre toujours la commande et tous les arguments.
- Les lectures de skill et la recherche d'outils (`list_skills`, `use_skill`, `find_tools`)
  entrent au journal des appels et s'affichent ; jusque-là elles étaient invisibles.
- **Dépendance** : `simple-icons` 16.39.0 (CC0-1.0) pour les logos des services, dans le chat,
  le catalogue et les serveurs connectés. Un service sans logo montre son initiale.

## D-079 · Outils de code et sous-agents temporaires (2026-12-05, tranche 4)

- **Demande de Teo** : bash, LSP, lecture, modification, interpréteur Python ; délégation de code
  à Claude Code, Codex, OpenCode… s'ils sont déjà connectés. Il choisit les fournisseurs permis
  sur la fiche de l'agent et voit la délégation sur une ligne du chat.
- **Outils** : `edit_file` remplace un texte exact (refusé s'il est absent, ambigu, ou si le
  fichier n'est pas du texte) ; `python` lance un interpréteur neuf à chaque appel, avec la
  permission de `bash`.
- **LSP** : un appel de `felis-lsp` (script de l'image) démarre le serveur de langage, pose une
  question et s'arrête. Pas de serveur de langage qui dure ni de changement du spawner ; le prix
  est quelques secondes par question. Le tsserver est celui de l'image, jamais celui du projet.
- **Sous-agent** : un tour de nos moteurs (clé API, SDK Claude, `codex app-server`) avec les
  seuls outils du computer, contexte neuf, ni question à l'humain ni sous-délégation. Le modèle
  est celui coché avec le fournisseur (`delegates`, zone de pouvoir). Déléguer ne demande pas
  d'accord (planification exceptée) ; chaque action du sous-agent passe par `authorize()` avec
  l'accès de l'agent. Seul son compte rendu revient à l'agent.
- **Redémarrage** : un sous-agent ne se reprend pas ; sa délégation passe en échec et ses
  demandes en attente sont refusées.
- **Raison** : les identifiants restent dans le serveur, hors de portée de l'agent (D-036). Le
  prix : le sous-agent n'a ni les outils natifs ni les réglages propres à ces CLI.
- **Dépendances** : `vscode-jsonrpc` 10.0.2 (MIT) ; dans l'image,
  `typescript-language-server` 5.3.0 (Apache-2.0), `typescript` 5.9.3 (Apache-2.0, la 7 n'a pas
  de tsserver) et `pyright` 1.1.414 (MIT).

## D-080 · Onglets et recherche ⌘K (2026-12-05, tranche 4)

- **Demande de Teo** : des onglets en haut (un salon, un MP, les paramètres…) et ⌘K (Ctrl K
  hors Apple) pour chercher un salon, un agent ou une fonctionnalité, montrés en fil d'Ariane.
  Maquette : `vision.html`, « Onglets et recherche ».
- **Décision** : un onglet est une **adresse** de l'application ; en changer, c'est y naviguer
  (le routeur reste seul maître de l'écran). L'onglet actif suit chaque navigation. Les onglets
  sont gardés dans `localStorage` par personne (`felis.tabs.<id>`), lus par un schéma zod qui
  n'accepte que des chemins de l'application (`/…`, jamais `//…` ni une URL). 20 onglets au plus.
- Recherche : les entrées viennent des données déjà chargées (workspaces, barres latérales,
  MP, agents, sections des paramètres et onglets d'un agent). Tri à nous (accents ignorés,
  tous les mots requis, le nom lui-même avant son chemin). « ↵ » revient à l'onglet qui montre
  déjà la page, sinon remplace l'onglet courant ; « ⌘↵ » ou « + » ouvrent un nouvel onglet.
- **Dépendance** : `cmdk` 1.1.1 (MIT) pour la liste au clavier de la palette, dans un
  `<dialog>` natif (pas de second système de fenêtres).
- Ordinateur seulement : sur téléphone, ni onglets ni raccourci (écran de recherche à décider).
- Le cadre à onglets est monté avant que la personne soit connue, pour que la page en dessous
  ne soit jamais remontée (un remontage effaçait un fil temporaire et la saisie en cours).

## D-081 · Proactivité : workflows à nœuds, planificateur, quarantaine (2026-12-05, tranche 5)

- **Contexte** : un agent doit agir sans message : à heure fixe, à intervalle, quand il l'a
  prévu, ou sur un événement extérieur (mail, webhook, agenda). Teo veut des workflows à nœuds,
  à la manière de n8n : des actions sans IA (script bash…) dont le résultat passe à un agent, qui
  peut se taire si tout va bien. Le contenu extérieur peut porter une injection de prompt.
- **Décision** : un workflow est un **graphe** (nœuds, liens) en JSON validé par zod ; un
  exécuteur à nous le parcourt (n8n est sous licence « Sustainable Use », exclue, et son moteur
  serait trop gros pour ce besoin). Canevas : `@xyflow/react` 13.0.3 (MIT). Références
  `{{ nœud.champ }}` entre nœuds.
- Un nœud **Agent** est un run ordinaire (mêmes outils, même `authorize()`) ; une réponse
  `NOTHING` arrête sa branche. La **destination** d'un nœud de sortie est changée par l'agent
  (`set_workflow_destination`, journalisé, annulable) ; le fil d'un workflow peut être déplacé.
- **Heartbeat** : champ de la zone de pouvoir ; silencieux s'il n'y a rien. **Rappel** :
  `schedule_wakeup`, 20 en attente au plus.
- **Planification** : table `schedule` et une boucle du serveur toutes les 15 s (un seul
  processus, SQLite : pas de file externe). `croner` 11.0.1 (MIT), fuseau du workspace.
  Manquée de moins d'une heure : lancée au redémarrage, sinon notée.
- **Quarantaine** (motif « double modèle ») : le contenu extérieur est lu par le modèle de
  l'agent **sans outils**, en sortie structurée zod (titre, résumé, condition, champs). L'agent
  ne voit jamais le texte brut. Une injection peut au pire fausser un résumé.
- **Capteurs** : `imapflow` 2.12.2 et `mailparser` 3.15.2 (MIT), relève en `BODY.PEEK` avec
  `UIDVALIDITY` et dernier UID ; `tsdav` 2.5.2 (MIT) pour CalDAV ; webhooks à secret porteur
  comparé en temps constant.
- **Notifications** : Web Push (VAPID) par `@block65/webcrypto-web-push` 2.0.0 (MIT) ;
  `web-push`, plus répandu, est en MPL-2.0, hors de nos licences.
- **Raison** : peu de pièces nouvelles, tout passe par les runs, `authorize()` et le journal
  existants ; la quarantaine coupe le chemin entre un texte extérieur et les outils.
- **Workflows faits par un agent** (demande de Teo) : l'agent écrit le graphe entier en un
  outil (`draft_workflow`) plutôt que nœud par nœud : moins d'appels, et le schéma zod rejette
  tout graphe incohérent avec un message qui dit quoi corriger. Positions calculées par
  `@dagrejs/dagre` 3.1.4 (MIT) quand l'agent n'en donne pas. Un brouillon ne s'exécute pas ;
  « Accepter » est un clic humain, comme pour un serveur MCP proposé (D-077) : un workflow
  coûte des appels et lance des scripts.

## D-082 · Organigramme : hiérarchie, conscience des autres, messages entre agents (2026-12-05, tranche 5)

- **Contexte** : Teo veut des agents organisés (maquette Vision, « Organigramme »), qui se
  connaissent et peuvent se contacter. D-015 fixait déjà l'agent chef.
- **Décision** : champs de la zone de pouvoir `reports_to` (agent ou humain), `direct_line`
  (humain joignable en urgence) et `manage_reports` (avec approbation requise pour créer,
  modifier, supprimer). La liste des agents du workspace (nom, handle, description,
  responsable) entre dans le prompt système de chacun.
- **Messages** : outil `message_agent` ; le message part dans le fil privé des deux agents (un
  canal `dm` dont les deux membres sont des agents) et lance un run du destinataire ; l'outil
  **attend** ce run et rend sa réponse à l'expéditeur, dans le même run (plus simple et plus sûr
  qu'un réveil). Au plus 10 messages d'affilée sans humain dans ce fil. Pas d'interblocage : si
  le fil du destinataire est déjà occupé (il est en train de répondre à l'expéditeur), l'outil
  refuse et lui dit de répondre dans son message. Si le destinataire attend une approbation,
  l'expéditeur l'apprend et continue.
- **Chef** : `create_agent`, `update_agent`, `delete_agent` sur ses subordonnés, par
  `authorize()` : pouvoir inclus dans le sien, jamais sa zone ni celle de son chef ; l'ancien
  `.md` est gardé pour « Annuler ».

## D-083 · Exécution des nœuds d'un workflow (2026-12-05, tranche 5)

- **Nœud agent** : un run ordinaire de l'agent (ses outils, `authorize()`, son journal), dans un
  **fil caché** (`thread.workflow_run_id`) de sa conversation privée avec l'humain qui a
  enregistré le workflow. Ce fil n'apparaît pas dans la barre latérale ; il s'ouvrira depuis
  « Exécutions ». L'entrée et la consigne y sont un message caché ; la réponse devient
  `{{ nœud.reply }}`. `NOTHING` (avec « Peut ne rien envoyer ») arrête la branche en silence.
- **Pas d'attente dans un workflow** : un agent réglé sur « demander d'abord », ou qui pose une
  question pendant un nœud, fait échouer le nœud avec ce qu'il faut changer. Un workflow tourne
  sans personne devant l'écran ; une attente le bloquerait sans fin.
- **Script et lecture** : dans l'ordinateur de l'agent nommé, par `authorize()`
  (`computer.exec`, `computer.read`). Un code de sortie non nul est un résultat, pas une erreur.
- **HTTP** : les `{{vault:…}}` sont résolus à l'appel seulement ; la réponse est masquée par le
  registre des secrets avant d'aller plus loin ; on s'annonce `user-agent: felis`.
- **Champs laissés** par chaque type de nœud (`workflow-outputs.ts`) : une référence vers un
  champ inconnu est refusée dès l'enregistrement.

## D-084 · Migrations : ne jamais recréer une table référencée (2026-12-05, tranche 5)

- **Constat** : drizzle applique les migrations dans une transaction, où
  `PRAGMA foreign_keys=OFF` est sans effet. Une migration générée qui recrée une table
  (`__new_…`, `DROP TABLE`) déclenche donc les `ON DELETE CASCADE` des tables qui la
  référencent. Vérifié : changer le `CHECK` de `channel` effaçait **tous** les fils.
- **Règle** : une migration qui recrée une table référencée par une clé étrangère est refusée ;
  on ajoute une colonne (`ALTER TABLE … ADD`) ou une table à la place. Relire chaque `.sql`
  généré avant de le commiter.

## D-085 · Le chef et ses subordonnés : changements journalisés, retrait au lieu d'effacement (2026-12-05, tranche 5)

- **Outils** : `create_agent`, `update_agent`, `retire_agent`, offerts au seul agent qui a
  `manage_reports`. Cible : un agent dont la chaîne `reports_to` mène au chef ; jamais le chef
  lui-même ni son propre chef.
- **Pouvoir inclus** : un agent créé ou modifié par un chef ne reçoit **aucun** champ de la zone
  de pouvoir (ordinateur, accès, MCP, délégués, heartbeat, `manage_reports`) ; il rend compte au
  chef et prend son fournisseur et son modèle. Le chef ne change que le nom, la description, la
  consigne (le corps du `.md`) et l'apparence. Un humain accorde le reste dans la fiche.
  L'inclusion est donc garantie par construction, sans comparaison de zones.
- **Journal** : table `agent_change` (chef, type, agent, `.md` avant et après, état
  `pending` / `applied` / `declined` / `undone`). Si `manage_reports.approve.<type>` est vrai
  (par défaut), le changement attend un humain : l'agent proposé apparaît en pointillés dans
  l'organigramme. Sinon il s'applique tout de suite. Tout changement appliqué s'annule
  (« Annuler ») : on remet le `.md` d'avant, ou on retire l'agent créé.
- **Retirer plutôt qu'effacer** : un agent a écrit des messages qui doivent rester lisibles ;
  « supprimer » le **retire** (`agent.retired_at`) : il ne répond plus, ne figure plus dans les
  listes ni dans l'organigramme, et revient si l'on annule. Colonne ajoutée (D-084).

## D-086 · Un agent déplace la sortie de ses workflows sur la parole d'un humain (2026-12-05, tranche 5)

- **Besoin** (Teo) : « si je lui dis de me les envoyer en privé, il me les envoie en privé ; dans
  un salon, il le fait dans un salon ; il doit pouvoir le déplacer ».
- **Outil** `move_workflow_output` (workflow, nœud, destination), appliqué tout de suite, sans
  carte d'accord : seule la destination d'un nœud « Envoyer un message » dont l'agent est
  l'auteur change ; la destination doit exister et l'agent doit pouvoir y écrire. Le nœud garde
  `moved: { by, at }`, que l'en-tête du workflow affiche (« déplacé par Minou le 4 déc. »).
- **Le propriétaire ne change pas** : `updated_by_member_id` reste l'humain qui a enregistré le
  workflow, car le nœud agent travaille dans sa conversation privée avec lui (D-083).
- Tout autre changement d'un workflow par un agent passe par un brouillon et « Accepter ».

## D-087 · Heartbeat et rappels : où l'agent se réveille (2026-12-05, tranche 5)

- **Heartbeat** : à chaque passage, un run de l'agent dans **un fil caché qui lui est propre**
  (`thread.hidden`), dans sa conversation privée avec son humain (celui à qui il rend compte,
  sinon sa ligne directe, sinon le premier humain du workspace). La consigne de passage est un
  message caché ; l'agent répond `NOTHING` s'il n'a rien à signaler (Teo : rien dans le chat).
  Sinon sa réponse est postée dans la conversation privée, visible, avec une notification. Un
  seul fil caché par agent : il garde la mémoire de ses passages précédents.
- **Rythme** : lu dans le `.md` (`heartbeat`, zone de pouvoir) ; le planificateur relit le fichier
  à chaque passage, et l'entrée est créée au démarrage et à chaque enregistrement de l'agent.
- **Rappels** : outil `schedule_wakeup` (dans N minutes ou à une heure, avec une note). À
  l'heure dite, la note arrive comme message caché **dans le fil d'où vient la demande**, et
  l'agent y reprend la parole, visiblement (« Rappel : boire de l'eau »).
- **Colonne ajoutée** `thread.hidden` (D-084), en plus de `workflow_run_id`.

## D-088 · Notifications Web Push : quoi, à qui, comment (2026-12-05, tranche 5)

- **Envoi** : `@block65/webcrypto-web-push` 2.0.0 (D-081) ; abonnements dans `push_subscription`
  (un par navigateur, lié à l'utilisateur ; un point de terminaison disparu, 404 ou 410, est
  oublié). Les journaux ne gardent que l'origine du service de push, jamais l'adresse complète
  (elle vaut une autorisation).
- **Clés VAPID** : générées au premier démarrage dans `<data>/vapid.json` (mode 600), et non au
  coffre : le coffre est par workspace, ces clés sont celles de l'instance. Sujet VAPID :
  l'origine du serveur (aucune adresse mail).
- **Quand** (Teo : « messages privés et demandes d'approbation ») : la fin d'un tour d'agent dans
  une conversation privée, un message posté par un agent de lui-même (heartbeat, nœud « Envoyer
  un message » vers un privé), et un run qui attend l'accord ou la réponse d'un humain (au
  dernier humain du fil). Les fils cachés (workflow, heartbeat) ne notifient pas : ce qui compte
  y est reposté là où l'humain lit.

## D-089 · Nœuds « Si » par modèle et « Attendre » (2026-12-05, tranche 5)

- **Si, question au modèle** : le nœud nomme l'agent dont le modèle répond ; la question est lue
  **en quarantaine** (sans outils, sortie structurée, D-081) avec ce que les nœuds parents ont
  apporté, car ils peuvent porter un contenu extérieur. Pas de réponse claire : branche « non ».
- **Attendre** : N minutes, ou jusqu'à la prochaine HH:MM du fuseau du workspace. L'attente vit
  dans le serveur ; un redémarrage interrompt l'exécution comme toute autre étape. Une attente
  durable (au-delà d'un redémarrage) passerait par le planificateur ; pas utile tant que les
  workflows restent courts.

## D-090 · Nœud agent « sans ses outils » (2026-12-05, tranche 5)

- Décocher « Avec ses outils » marque le fil caché du nœud (`thread.tools_off`, colonne ajoutée,
  D-084) : quel que soit le moteur (clé d'API, abonnement Claude, ChatGPT), le run n'est offert
  **aucun** outil, ni ordinateur, ni MCP, ni carte, ni question. L'agent lit l'entrée et répond.
  Utile pour juger un rapport sans risque d'action.

## D-091 · Capteur CalDAV : tsdav, node-ical et ical-generator (2026-12-05, tranche 5)

- **Lecture** : `tsdav` 2.5.2 (MIT) parle CalDAV en Basic ; `node-ical` 0.27.7 (Apache-2.0) lit
  chaque VEVENT et développe les récurrences dans la fenêtre de deux semaines. L'écriture passe
  par `ical-generator` 11.1.4 (MIT), puis `createCalendarObject` sur le premier calendrier
  retenu. On s'annonce `felis` (nom du calendrier généré), jamais comme un client officiel.
- **Stockage** : `calendar_entry` garde les événements lus (`uid`, début, fin, description) et
  `calendar_fire` note chaque couple entrée/workflow/nœud déjà déclenché, pour ne jamais lancer
  deux fois. Les entrées futures non déclenchées sont remplacées à chaque relève ; celles qui
  ont déjà déclenché restent.
- **Erreurs** : réseau et authentification deviennent `CALDAV_UNREACHABLE` ; le mot de passe
  n'entre ni dans le message, ni dans le journal. Le code seul est gardé dans `sensor.error`.
- **Migrations** : les deux tables sont ajoutées par `0027_calendar_entry.sql`, sans recréer de
  table existante (D-084).

## D-092 · Mémoire et bibliothèque (2026-12-05, tranche 6)

- **Mémoire en base** (table `memory`) : portée (workspace entier ou un agent), type
  `permanent` / `mentioned` / `inferred` (confiance `sure` / `likely` / `guess`) / `temporary`
  (expiration), épinglé, texte (500 caractères au plus), source (fil et message), auteur, dates.
- **Injection bornée** : dans le prompt de chaque agent, la mémoire globale puis la sienne :
  permanents et épinglés d'abord, puis les plus récents, jusqu'à 2 000 tokens (global) et 1 000
  (agent), estimés à 4 caractères par token. Un souvenir expiré n'est jamais injecté. Ce qui ne
  tient pas reste **navigable** : outil `search_memory`.
- **Outils** : `remember`, `update_memory`, `forget_memory`, `search_memory`, par `authorize()`.
  Un agent écrit la mémoire globale et la sienne, jamais celle d'un autre. Chaque appel s'affiche
  dans la conversation comme tout outil.
- **Bibliothèque en fichiers** : `data/workspaces/<ws>/library/**/*.md`, format Obsidian
  (en-tête YAML `modified_by`, liens `[[Titre]]` résolus par nom de fichier). Le fichier fait
  foi : on peut ouvrir le dossier dans Obsidian. Index FTS5 (`library_fts`), resynchronisé à la
  recherche d'après la date des fichiers, donc aussi après une édition extérieure.
- **Outils** : `search_library`, `read_note`, `write_note`, `delete_note`, par `authorize()`.
- **Interface** : la mémoire est un onglet de la Bibliothèque (demande de Teo), et non un espace
  à part comme dans la maquette.

## D-093 · Essai réel sur le Mac sans toucher à l'instance de Teo (2026-12-05)

- Instance de test : `docker compose -p felis-test` avec un fichier de surcharge hors dépôt
  (images `felis-test` et `felis-computer-test`, port 8797, volumes et réseau à part),
  supprimée après l'essai (`down -v`, plus les conteneurs et volumes des computers qu'elle a
  créés, reconnus à leur image de test). Pilotée par Playwright avec une passkey virtuelle ; IA
  jouée par un faux fournisseur sur le Mac (`host.docker.internal`) : aucun crédit consommé.

## D-094 · Le garde : un agent caché vérifie les actions importantes (2026-12-05, tranche 6)

> **Remplacée en partie par D-096** : sur la demande de Teo, le garde n'intervient plus que
> lorsqu'un agent demande un identifiant. Restent de D-094 : le modèle sans outils
> (`runs/toolless.ts`), les balises de l'entrée d'un nœud Agent, la colonne `guard_reason`.

- **Besoin** (Teo, après relecture de la tranche 5) : « un système d'agent caché qui vérifie
  chaque chose qui rentre dans l'agent dans le cas de demande importante, pour éviter la
  prompt injection », à la manière du nœud Guardrails de n8n.
- **Quand** : seulement pour une **action importante** (commande ou écriture sur le computer,
  outil MCP qui n'est pas en lecture seule, délégation, `message_agent`,
  `move_workflow_output`, outils du chef, écriture ou oubli d'un souvenir, écriture ou
  suppression d'une note) **et** seulement si un **texte extérieur** est entré dans le run :
  résultat d'un outil qui lit le dehors (computer, MCP, délégation, `read_note`,
  `search_library`, réponse d'un agent), message d'un autre agent, entrée d'un workflow. Un run
  où seuls des humains ont parlé n'est pas vérifié : aucun appel de plus.
- **Comment** : le modèle de l'agent, **sans aucun outil** (même chemin que la quarantaine,
  `runs/toolless.ts`, trois moteurs), lit la demande de l'humain, l'action voulue et les textes
  extérieurs entre balises à nonce, et rend `allow` ou `doubt` avec une raison (zod). Il
  s'ajoute à `authorize()` sans le remplacer : un refus d'`authorize()` reste un refus.
- **Doute** : l'action devient une **demande d'accord** (« Le garde a un doute », avec la
  raison) ; « Toujours » n'y est pas proposé et ne vaut qu'« Autoriser ». Quand personne ne
  peut répondre (workflow, heartbeat, run lancé par un autre agent), l'action est **refusée** et
  l'agent le sait. Un garde qui n'arrive pas à lire compte comme un doute.
- **Entrée d'un nœud Agent** : placée entre balises `workflow-input-<nonce>`, présentée à
  l'agent comme une donnée ; le garde sépare la consigne (fiable) de l'entrée (extérieure).
- Colonne `tool_call.guard_reason` (migration 0029, D-084).
- **Coût** : un appel au modèle de plus par action importante dans un run qui a lu le dehors.

## D-095 · Corrections de la tranche 5 après relecture (2026-12-05, tranche 6)

- **Nœud HTTP** : valeurs et secrets remplis **en une seule passe** (`fillWithSecrets`) ; un
  mail qui contient `{{vault:nom}}` reste ce texte et ne devient jamais le secret. Le
  `https://serveur` d'un nœud HTTP s'écrit en entier : une valeur `{{ }}` ne remplit que le
  chemin ou les paramètres (règle du graphe et contrôle à l'exécution).
- **`move_workflow_output`** (D-086) : `authorize()` ne l'accorde que si un humain a parlé en
  dernier dans la conversation (`humanAsked`) ; jamais depuis un workflow, un heartbeat ou le
  message d'un autre agent.
- **Webhooks** : 256 Ko au plus, refusés avant d'être lus en entier (`hono/body-limit`), en plus
  de la limite de 100 000 caractères.
- La sortie d'un nœud HTTP ou script peut toujours aller à un nœud Agent (cas courant :
  « fais une revue du rapport ») : elle lui arrive balisée comme donnée et ses actions
  importantes passent le garde (D-094), plutôt que d'imposer une quarantaine.

## D-096 · Le garde ne vérifie que les identifiants ; coffre des agents (2026-12-05, tranche 6)

- **Besoin** (Teo) : « il faut qu'il intervienne que quand un secret est demandé (login,
  passkey, identifiant…) ; il doit analyser la source de la demande, pourquoi et comment, et
  bloquer ou non ». Choix de Teo : **bloquer et le prévenir** (pas de demande d'accord) ; tous
  les identifiants du workspace ; plus de surveillance des autres actions.
- **Coffre des agents** (⚙ › Coffre, table `agent_secret`, migration 0030) : nom, usage, sites,
  valeur au coffre sous `agent-<nom>`. La valeur entre et ne ressort jamais. Les clés et jetons
  de felis (fournisseurs, abonnements, OAuth, capteurs, webhooks) restent hors de portée : un
  `{{vault:nom}}` d'agent ne désigne qu'un identifiant de ce coffre (charpente §7).
- **Usage** : l'agent écrit `{{vault:nom}}` dans un argument d'un outil MCP (navigateur compris) ;
  `list_secrets` lui donne noms, usages et sites. La valeur n'est mise qu'à l'appel
  (`secrets/secret-refs.ts`, `runs/mcp-run.ts`) ; le journal garde la référence, la réponse est
  masquée. Dans une commande, un script, un fichier ou une délégation : refus d'office (une
  commande pourrait réécrire le secret et le révéler). Nom inconnu : refus d'office.
- **Le garde** (`guard/guard.ts`) : à chaque usage, le modèle de l'agent sans outils lit qui a
  lancé le travail (humain, workflow, heartbeat, autre agent), la demande de l'humain,
  l'identifiant (usage, sites), l'action, et les textes extérieurs lus (la page en cours y
  figure) ; il rend `source`, `why`, `how`, `allow` ou `block`, et une raison. Un blocage est
  définitif : l'agent le sait, l'humain reçoit une notification (`runs:push.guardBlocked`).
  Un garde qui n'arrive pas à lire bloque.
- **Passkeys** : non prises en charge ; elles vivent sur les appareils de Teo.
- **Coût** : un appel au modèle par usage d'un identifiant, aucun autre.

## D-097 · Le coffre-fort (2026-12-05, tranche 7)

- **Pas « zero-knowledge »** : les agents s'en servent sans Teo, le serveur doit donc pouvoir
  déchiffrer. Les champs d'un élément sont chiffrés ensemble au repos avec la clé du coffre
  (AES-256-GCM, `vault.seal/open`, liés à l'élément) ; le déverrouillage protège l'accès des
  humains, pas le disque. Chaque valeur lue est ajoutée au masquage des journaux.
- **Données** (migration 0031) : `safe` (personnel, lié à un utilisateur ; ou partagé, lié au
  workspace, celui du workspace sans nom), `safe_member` (lecture ou modification ; les
  propriétaires du workspace voient toujours les coffres partagés), `safe_item` (type `login`,
  `passkey`, `secret`, `card` ; nom unique dans le workspace, usage, sites et agents en clair ;
  le reste chiffré, validé par zod), `safe_use` (chaque usage par un agent, autorisé ou bloqué).
  Les lignes d'`agent_secret` (D-096) passent au démarrage dans le coffre partagé du workspace,
  pour tous les agents ; la table reste (D-084) et se vide. ⚙ › Coffre disparaît.
- **Déverrouillage** (`/api/safe/*`, hors de `/api/workspaces`) : à **chaque** ouverture, se
  reconnecter (une connexion par passkey de moins de 5 minutes, qui n'ouvre le coffre qu'une fois ;
  ou le mot de passe, vérifié par `/verify-password`), puis un code TOTP ou de secours, vérifiés
  par les routes de better-auth (leur limite d'essais s'applique). L'ouverture vit en mémoire,
  liée à la session : 5 minutes sans activité, prolongée par chaque appel au coffre et par les
  clics et touches (signal toutes les 30 s au plus) ; le front la ferme en quittant l'espace et
  à `pagehide` (`sendBeacon`) ; un redémarrage ferme tout.
- **A2F des comptes passkey** : `twoFactor({ allowPasswordless: true })` (remplace la restriction
  de D-063) ; l'activation se fait à la première ouverture du coffre.
- **Usage par les agents** : `{{vault:nom}}` donne la valeur principale (mot de passe, valeur d'un
  secret, numéro de carte) ; `{{vault:nom.champ}}` les autres (`username`, `totp` : le code du
  moment, calculé à l'appel avec `otpauth`, MIT ; `holder`, `expiry`, `cvc`). Mêmes règles que
  D-096 (MCP seulement, garde à chaque usage, réponse masquée). En plus : seuls les agents choisis
  sur l'élément (ou tous) le voient ; un élément **personnel** ne sert que dans un travail lancé
  par un message de son propriétaire (les workflows n'ont pas de propriétaire : jamais) ; une
  **carte** attend toujours l'approbation d'un humain, après le garde.
- **Passkeys des agents** : reportées. Le navigateur de l'agent tourne dans son ordinateur, où il
  a un terminal : il pourrait y lire une clé privée remise à un authentificateur virtuel. Il faut
  d'abord un authentificateur hors de sa portée (dans le `spawner`) ; à faire dans une tranche
  à part. Le type « passkey » existe déjà dans le coffre (affichage, suppression).
- **Tests** : better-auth compte les essais par adresse dans une mémoire commune à tout un
  fichier de tests ; chaque serveur de test a donc sa propre adresse (`x-forwarded-for`).

## D-098 · Ordinateurs du workspace et file d'attente (2026-12-05, tranche 8)

- **Les ordinateurs appartiennent au workspace**, plus à un agent (migration 0032 : `computer`
  perd `agent_member_id`, gagne `name` et `last_used_at` ; les anciens ordinateurs d'agents
  deviennent ceux du workspace). Le droit « utiliser les ordinateurs » reste dans l'en-tête de
  l'agent (`computer: true`) ; le retirer ne détruit plus rien.
- **Bail en mémoire** (`computers/leases.ts`) : un agent qui agit prend un ordinateur libre (de
  préférence le dernier qu'il a utilisé) ; sinon il entre dans une file FIFO par workspace et son
  outil attend. Dès qu'un ordinateur se libère, le premier de la file le prend. Le bail tombe à
  la fin du tour de l'agent (`onRunEnded`), après 10 s de grâce sans action en cours ; un agent
  qui finit son tour en file en sort avec une erreur lisible. Un redémarrage vide les baux : c'est
  voulu, aucun run ne survit en `running`.
- **Partage assumé** : fichiers et sessions du navigateur d'un ordinateur sont vus par tous les
  agents qui s'en servent tour à tour. Ce qui doit rester à un seul agent passe par le coffre
  (D-097), pas par le disque de l'ordinateur.
- Le premier ordinateur est créé à la première demande ; ⚙ › Ordinateurs en ajoute, renomme,
  supprime (refusé tant qu'il est pris : `COMPUTER_IN_USE`) et prend la main sur l'un d'eux. Un
  conteneur inutilisé depuis 15 min est arrêté (le `spawner` reste seul à parler à Docker).

## D-099 · Skills, `edit_self`, @mention entre agents, images, reprise (2026-12-05, tranche 8)

- **Skills** (migration 0033) : `skill_revision` garde chaque version (auteur humain ou agent,
  contenu complet) ; `skill_use` chaque usage (agent, fil, date). Outil `write_skill` (action
  `skill.write` dans `authorize`) : un agent crée ou améliore une skill du workspace ; chaque
  écriture est une révision restaurable. Segment Skills de la Bibliothèque : liste, auteur,
  dernières modifications, agents qui s'en servent ; ⚙ › Skills disparaît.
- **`edit_self`** : un agent réécrit son nom, sa description et sa consigne, jamais son en-tête
  de pouvoir (modèle, droits, ordinateurs). Journalisé comme un changement du chef (`recordChange`,
  appliqué tout de suite), donc annulable depuis l'organigramme.
- **@mention entre agents** : un agent nommé par `@handle` dans la réponse d'un autre répond
  ensuite dans le même fil ; six réponses d'agents d'affilée au plus, pour couper une boucle.
- **Images jointes** : jusqu'à 4 images (png, jpeg, gif, webp, 5 Mo chacune) montrées au modèle
  (part `file` du SDK `ai`, `localImage` pour Codex, bloc image pour Claude). Si le fournisseur
  refuse les images (4xx hors 401/403/408/429), le pas est refait sans elles.
- **Reprise après redémarrage** (migration 0034 : `workflow_step.branch`) : une exécution de
  workflow reprend où elle s'était arrêtée. Les nœuds qui ne font que lire, penser ou attendre
  (`wait`, `agent`, `quarantine`, `if`, `read_file`) sont relancés (une attente pour ce qui en
  restait) ; un nœud coupé qui agit dehors (envoi, écriture, appel) arrête l'exécution en
  `interrupted` plutôt que de risquer de le refaire. Une délégation coupée repasse en attente et
  reprend.

## D-100 · « Membre depuis » et agents occupés (2026-12-05, tranche 8)

- `member.joined_at` (migration 0035, nullable) : rempli à la création d'un membre ; pour les
  anciens, la date du compte (humain) ou du premier message (agent), à défaut celle du workspace.
- Un agent est **occupé** quand un de ses runs est `running` (un run `waiting` attend un humain :
  l'agent reste disponible). Calculé à la lecture de `/api/agents`, sans colonne.
- Recadrage de la photo de profil : `react-easy-crop` (MIT, typé, très utilisé) ; le navigateur
  découpe le carré choisi puis réduit à 256 px comme avant.
- Clavier tactile pendant la prise de main : un champ invisible ouvre le clavier du téléphone ;
  chaque caractère part en keysym X11 (Latin-1 tel quel, le reste en keysym Unicode
  `0x01000000 | code`), sans dépendre de la table interne de noVNC.

## D-101 · Taille de l'image `felis` (2026-12-05, tranche 8)

- Mesure : 1,84 Go, dont ~810 Mo pour les deux moteurs embarqués (binaire Codex 300 Mo et son
  hôte « code mode » 64 Mo ; binaire Claude 400 Mo) et 150 Mo pour Node. L'objectif de 300 Mo
  (AGENTS.md) date d'avant les abonnements : il n'est pas tenable tant que l'image porte Codex et
  Claude, qui ne s'installent pas ailleurs (le `spawner` ne doit pas les lancer, et les
  télécharger au premier usage déplacerait le poids sur `/data` sans rien gagner).
- Retiré : l'hôte vocal de Codex (42 Mo, jamais utilisé) ; l'image passe à 1,80 Go. npm reste :
  il est dans la couche de `node:26-slim`, l'effacer plus haut n'allège rien.

## D-102 · Un agent passe la main à l'humain (2026-12-05, tranche 8)

- Demandé par Teo : quand un agent ne peut pas continuer seul (identifiants absents du coffre,
  captcha, double authentification, paiement), il appelle `request_handover` (raison, adresse de
  la page ouverte). Offert seulement avec les outils de l'ordinateur.
- Même mécanique qu'`ask_user` : le run passe en `waiting`, la raison devient un message avec une
  carte `handover` ; la réponse écrite de l'humain (« C'est fait », « Je n'y arrive pas », ou ses
  mots) devient le résultat de l'outil et l'agent reprend. « Passer » marche aussi. Moteurs CLI :
  le tour reste ouvert pendant l'attente, comme pour une question.
- Autorisé par l'action `user.ask` (inoffensive : demander n'agit sur rien). La prise de main
  elle-même reste celle de l'ordinateur : pendant qu'un humain la tient, aucun agent n'y agit.
- Ce que l'humain tape dans le navigateur de l'ordinateur (mot de passe compris) ne passe jamais
  par le modèle ; seule la session ouverte reste, visible des agents qui utilisent cet ordinateur
  (D-098).

## D-103 · Google Agenda par OAuth (2026-12-05, tranche 8)

- Google n'accepte CalDAV qu'en OAuth. felis n'a pas de client Google à lui (ce serait imiter
  un client, ou exiger une validation de Google) : l'utilisateur crée son propre client OAuth
  « Application Web » dans Google Cloud, avec l'API Google Calendar et l'adresse de retour
  `<origine>/api/google-calendar/callback`.
- Flux : `POST /workspaces/:ws/sensors/google` garde en mémoire un état à usage unique (10 min,
  lié à l'utilisateur) et renvoie l'adresse d'autorisation (`access_type=offline`,
  `prompt=consent`, portée `calendar`) ; le retour échange le code contre un jeton de
  rafraîchissement (`fetchOauthTokens` de `tsdav`), puis crée un capteur CalDAV ordinaire sur
  `https://apidata.googleusercontent.com/caldav/v2/`.
- Stockage : le jeton de rafraîchissement prend la place du mot de passe (`sensor-<id>`), le
  secret du client va dans `sensor-<id>-client` ; la config ne garde que l'identifiant du client
  et des références. `tsdav` (`authMethod: "Oauth"`) obtient un jeton d'accès à chaque
  connexion. Agenda, déclencheurs et nœud « Événement » marchent sans changement.

## D-104 · Pas de code arbitraire dans le serveur du navigateur ; passkeys d'agents reportées (2026-12-05, tranche 8)

- Playwright MCP 0.0.86 offre `browser_run_code_unsafe` parmi ses outils de base : il exécute du
  JavaScript dans son propre processus, qui tourne en tant que `mcp`. Un agent pourrait y lire le
  profil du navigateur (sessions) et l'environnement des autres serveurs MCP de l'ordinateur
  (secrets du coffre), ce que la séparation `agent`/`mcp` doit empêcher. `authorize()` le
  refuse toujours, même coché par un humain ; refusé, il n'est pas offert au modèle.
- **Passkeys des agents** : restent reportées (D-097). Un authentificateur virtuel du navigateur
  garde la clé privée dans le processus que l'agent pilote ; il faudrait un authentificateur
  hors de sa portée (dans le `spawner`, qui signerait sans jamais rendre la clé) et une façon de
  le brancher à Chromium sans CDP accessible à l'agent. C'est une tranche à part ; d'ici là, la
  passation (D-102) couvre les sites à passkey : l'humain se connecte lui-même.

## D-105 · Le navigateur vient avec l'ordinateur (2026-12-05, tranche 9)

- Le serveur MCP `browser` (Playwright, livré dans l'image) n'existait que si un humain
  l'ajoutait au catalogue : un agent avec ordinateur n'avait alors qu'un terminal, et
  « ouvrait » des pages par un script sans rien afficher.
- Donner un ordinateur à un agent installe ce serveur dans le workspace s'il manque, et le coche.
  Au démarrage, un workspace qui a des ordinateurs sans ce serveur le reçoit. S'il existe déjà,
  les cases des agents ne sont pas touchées : décocher reste la façon de retirer le navigateur.

## D-106 · Éditeur Markdown : barre d'outils de GitHub (2026-12-06, tranche 9)

- `@github/markdown-toolbar-element` (MIT, GitHub, sans dépendance) pose gras, italique, titres,
  listes, etc. sur un `textarea` ; l'aperçu reste `streamdown`, avec nos wikiliens. Écarté :
  les éditeurs complets (`@uiw/react-md-editor`, MDXEditor), qui apporteraient un second rendu
  Markdown ou un modèle WYSIWYG qui réécrit le fichier.

## D-107 · Chaque agent a la liste des ordinateurs qu'il peut utiliser (2026-12-06, tranche 9)

- La fiche de l'agent garde `computer: true` et gagne `computers`, la liste de ceux qu'un humain
  lui a cochés (zone de pouvoir). Sans cette liste (fiches antérieures), il les a tous. Plus
  aucun coché : plus d'ordinateur, ni terminal, ni navigateur, ni écran.
- La file d'attente ne donne à un agent qu'un ordinateur de sa liste ; en retirer un le lui
  reprend aussitôt. L'écran « d'un agent » ne montre jamais un ordinateur hors de sa liste.

## D-108 · La présence vit en mémoire, seul le choix du statut est stocké (2026-12-06, tranche 9)

- Une page ouverte se signale toutes les 30 s en disant si l'humain y a touché ; sans signal
  depuis 150 s (un onglet en arrière-plan ralentit ses minuteries), il est « Hors ligne » ;
  sans geste depuis 10 minutes, « Inactif ». Rien de cela n'est écrit en base.
- Le statut choisi (`presence_choice`) est stocké ; « Ne pas déranger » arrête toute
  notification push, même page fermée.
- Le statut d'un agent n'est jamais stocké : déduit, dans cet ordre, de son fournisseur absent
  (Hors ligne), d'une demande en attente ou d'une file d'ordinateur (Waiting), d'un ordinateur
  tenu (Computing), d'un tour en cours (Working).
- Le front le relit toutes les 5 s plutôt que par un flux : c'est assez frais pour l'usage.

## D-109 · Les événements écrits dans l'agenda passent par le planificateur existant (2026-12-06, tranche 9)

- Table `planned_event` ; sa prochaine échéance est une entrée `event` de `schedule`. Les
  répétitions (tous les jours, du lundi au vendredi, toutes les semaines, tous les mois) sont des
  crons lus dans le fuseau du workspace : un « tous les mois » du 31 saute les mois sans 31.
- Au début, la description est demandée à l'agent par un message **caché** dans la conversation
  privée de l'auteur : il répond, rien n'y paraît écrit à sa place.
- Seul l'auteur modifie ou supprime son événement, puisque l'agent est sollicité en son nom.
- Un événement manqué pendant un arrêt de plus d'une heure n'est pas rejoué (comme les rappels).

## D-110 · L'organigramme se modifie au glisser-déposer natif (2026-12-06, tranche 9)

- Pas de bibliothèque : l'API de glisser-déposer du navigateur et des traits en CSS suffisent à un
  arbre. Au doigt ou au clavier, la liste « Rend compte à » de la fiche fait la même chose.
- Un dépôt n'écrit que `reportsTo`, par la route existante, qui refuse les boucles.
- La phrase d'explication dit ce que le lien fait réellement : l'agent signale à son responsable
  ce qui dépasse sa mission, et un responsable agent peut gérer ses subordonnés si l'humain le
  coche. Il n'ouvre pas de délégation propre : tout agent peut déjà en solliciter un autre.

## D-111 · Les messages privés sont un espace hors workspace (2026-12-06, tranche 9)

- Le logo ouvre `/messages`. Une conversation privée garde son adresse (`/w/…/t/…`), mais la mise
  en page la reconnaît : colonne des conversations, profil de l'agent à droite, aucun salon ni
  bouton de workspace, aucun « + » de workspace. Liens, notifications et onglets existants restent
  valables.
- La liste de tous les agents (`/agents`) devient une entrée de cette colonne.

## D-112 · Un agent personnel a un seul fichier et un siège dans chaque workspace (2026-12-06, tranche 9)

- `agent.owner_user_id` marque l'agent personnel ; son `workspace_id` reste son **chez-lui**
  (fichier, pouvoirs, fournisseur, conversation privée). Il reçoit un membre dans chaque workspace
  de son humain, y compris ceux créés ensuite. Pas de copies synchronisées : le handle reste unique.
- Ailleurs que chez lui, il est **en visite** : `readSeatFile` retire toute la zone de pouvoir du
  fichier (ordinateurs, accès, MCP, délégations, rythme, hiérarchie) avant que quoi que ce soit ne
  la lise, et il ne peut pas réécrire sa propre fiche. Son modèle est servi par le fournisseur de
  son chez-lui, avec la clé de celui-ci.
- Mémoire : un souvenir ne voyage (`memory.travels`) que s'il est le sien et vient de sa
  conversation privée, ou a été saisi par un humain chez lui. La conversation privée n'a ni mémoire
  globale ni bibliothèque : sinon ce qu'il y lirait pourrait repartir ailleurs. Les workflows n'y
  comptent pas comme privés.
- Seul son humain lui parle en privé, le modifie ou le met à son calendrier ; les autres le
  rencontrent dans les salons.
- Limites assumées : l'ordinateur et les outils de son chez-lui restent utilisables dans la
  conversation privée, donc ce qu'ils contiennent peut y être lu ; un autre membre qui le
  mentionne dans un salon consomme le fournisseur de son humain. Les agents existants restent des
  agents de workspace (pas de conversion).

## D-113 · Le navigateur de l'ordinateur est toujours listé, et une session Codex suit ses outils (2026-12-06, tranche 9)

- Constaté sur l'instance : un agent sur ChatGPT disait n'avoir pas d'ordinateur. Codex fige les
  outils à l'ouverture d'un fil ; notre clé de session ne comparait que des **noms**, que
  « find_tools » ne change pas quand un serveur arrive derrière lui.
- La clé est désormais l'empreinte des outils entiers : tout changement rouvre un fil, avec le
  résumé de la conversation.
- Le navigateur de l'ordinateur n'est jamais caché derrière la recherche d'outils : seuls les
  autres serveurs le sont quand ils dépassent quarante outils.

## D-114 · La mémoire d'un agent est la sienne par défaut (2026-12-06, tranche 9)

- La consigne poussait les préférences vers la mémoire globale. Désormais `own` pour tout ce qui
  touche à la mission de l'agent, `shared` seulement pour un fait dont les autres ont besoin.
- Dans la conversation privée d'un agent personnel, une demande `shared` est gardée en `own` au
  lieu d'échouer : l'humain n'a pas à voir ces allers-retours.

## D-115 · Un seul sélecteur de membres, sur le menu Radix déjà présent (2026-12-06, tranche 9)

- `picker/` : `AgentSelect` (un seul, menu à choix unique) et `AgentChecks` (tuiles à cocher). Tête
  de chat ou photo à gauche, nom, puis la coche.
- Aucune dépendance de plus. Le menu n'est pas porté hors de son parent : il doit rester dans les
  boîtes de dialogue modales qui l'emploient.

## D-116 · Annuler une naissance efface l'agent (2026-12-06, tranche 9)

- `DELETE /api/agents/:id/birth` : tant que l'agent n'a pas d'identité (`nascent`), il disparaît avec
  sa conversation privée, sa mémoire, son fichier et le salon ouvert pour lui si personne n'y a parlé.
  Après la naissance, la route refuse (409) : un agent se retire et garde ses messages (D-085).
- La création s'ouvre en pop-up sur grand écran et reste une page entière pour le tout premier agent
  et sur téléphone. Nouvelle dépendance : `@radix-ui/react-dialog` (MIT, déjà présente via `cmdk`),
  pour que menus et boîtes natives de la conversation s'empilent correctement par-dessus.

## D-117 · Le logo ouvre l'accueil des agents (2026-12-06, tranche 9)

- Sur ordinateur, `/messages` renvoie vers `/agents` : bandeau, cartes aux couleurs de chaque chat,
  onglets de disponibilité, colonne « En ce moment » (agents au travail, réponses non lues) ou fiche
  de l'agent choisi. Sur téléphone, `/messages` reste la liste des conversations.
- L'ouverture automatique du salon par défaut s'efface devant un clic déjà parti ailleurs.

## D-118 · « Mon espace » est un workspace qui n'appartient qu'à son humain (2026-12-06, tranche 9)

- `workspace.owner_user_id` (unique) : ouvert à la première demande (`POST /api/me/space`), absent de
  la liste des workspaces et de la barre de gauche, atteint depuis les messages privés. Aucun autre
  humain ne peut y entrer : bibliothèque, coffre-fort, agenda, workflows et capteurs y réutilisent
  tout l'existant, sans second modèle de droits.
- Seuls les agents personnels y siègent, comme visiteurs (D-112) : ils pensent avec le fournisseur de
  leur domicile et n'y ont ni ordinateur ni serveurs MCP.
- Exception à D-112 : depuis « Mon espace » seulement, un workflow peut écrire à son humain ; le
  message arrive dans la conversation privée, au domicile de l'agent. Rien n'y vient d'un autre humain.

## D-119 · Un artefact est un jeu de fichiers texte versionné, gardé dans la base (2026-12-06, tranche 10)

- Tables `artifact` (workspace, `slug` public aléatoire de 16 caractères base62, genre `app` ou
  `design`, titre, visibilité, agent auteur, fil d'origine, humain qui l'a demandé, version
  courante), `artifact_version` (numéro, auteur, date) et `artifact_file` (version, chemin,
  empreinte) ; le contenu est dans `artifact_blob`, adressé par son SHA-256 : une version qui
  ne change qu'un fichier ne recopie pas les autres.
- Une version est **immuable** ; publier en crée une, dans une transaction qui vérifie
  `base_version` (comme claude.ai) : deux agents ne s'écrasent pas.
- Fichiers texte seulement (HTML, CSS, JS, JSON, SVG, Markdown, CSV, TXT), 100 fichiers et
  2 Mo par version ; les images sont en `data:` ou en SVG. Dans la base plutôt que sur disque :
  versions et contrôle de concurrence transactionnels, sauvegardés avec `felis.db`.

## D-120 · Les artefacts sont servis sous jeton signé, dans une origine opaque (2026-12-06, tranche 10)

- `/a/:slug` est une page du front, publique : un cadre et, pour un membre, ses commandes. Le
  contenu vient de `/artifact-files/:token/<chemin>` ; le jeton (HMAC-SHA256, clé
  `data/artifact.key`) porte l'artefact, la version et une échéance de 12 h. Il est dans le
  **chemin** : les chemins relatifs entre fichiers le gardent, et aucun cookie n'est nécessaire
  (une origine opaque n'en enverrait pas de façon fiable).
- En-tête `content-security-policy` : `sandbox allow-scripts allow-forms allow-modals
  allow-downloads allow-popups allow-popups-to-escape-sandbox` (origine opaque : ni cookies, ni
  API de felis, ni `localStorage`), scripts et styles en ligne, de jsDelivr, cdnjs, unpkg,
  Google Fonts et du **préfixe du jeton seulement** (`connect-src` aussi : `fetch` d'un JSON de
  l'artefact, rien d'autre), images en `data:`, `blob:` et préfixe, `frame-ancestors 'self'`.
  Pas d'images distantes : elles laisseraient sortir les données d'un visiteur.
- Un petit script (le pont) est inséré en tête de chaque HTML servi : `felis.storage`, et
  le thème du lecteur dans `data-theme` ; le cadre parent ne répond qu'à `event.source` de son
  propre `<iframe>`.
- Pas de domaine séparé pour l'instant : l'origine opaque suffit. Une variable
  `FELIS_ARTIFACT_ORIGIN` pourra venir si un besoin le montre.

## D-121 · L'agent crée, modifie, lit et liste ; seul un humain partage (2026-12-06, tranche 10)

- Outils `create_artifact`, `edit_artifact` (remplacements uniques ou fichiers entiers, chemins à
  retirer, `base_version`), `read_artifact`, `list_artifacts`. Actions `artifact.read` (sans
  effet) et `artifact.write` (refusée pendant un plan) dans `authorize()`.
- Visibilité à la création : `private` (l'humain qui a demandé) dans une conversation privée,
  `workspace` ailleurs. Aucun outil ne la change : publier est un geste vers l'extérieur.
- Un agent atteint les artefacts de son workspace qui ne sont pas privés, et un artefact privé
  seulement depuis le fil où il est né.
- Les appels apparaissent dans le fil comme une carte d'artefact (titre, genre, version), sans
  carte de message à part : la ligne d'outil suffit.

## D-122 · Le stockage d'une application : des clés, à soi ou partagées (2026-12-06, tranche 10)

- `felis.storage.get/set/delete/list(prefix)`, portée `me` (défaut) ou `shared`. Table
  `artifact_datum` (artefact, propriétaire `shared` ou id d'humain, clé, valeur JSON). 64 Ko par
  valeur, 1 000 clés par portée.
- Un membre connecté écrit les deux ; un visiteur anonyme du lien public lit `shared` et garde
  `me` dans le `localStorage` de la page `/a/:slug` (même origine que felis, clés préfixées
  par l'artefact), jamais sur le serveur.
- Les agents ne lisent pas ces données (rien ne le demande encore).

## D-123 · Un design : des plans HTML posés sur un canevas React Flow (2026-12-06, tranche 10)

- Un artefact `design` porte un `canvas.json` (zod : `boards` avec fichier, titre, `x`, `y`,
  `w`, `h`) et un fichier HTML par plan. Le canevas réutilise `@xyflow/react`, déjà là pour les
  workflows : déplacement, zoom, minicarte ; chaque plan est un nœud qui contient une `<iframe>`
  du même service sous jeton, à la taille du plan.
- Un commentaire épinglé (plan, position, texte) est gardé dans `artifact_comment` et posté
  comme message dans le fil d'origine, qui mentionne l'agent auteur et le réveille ; il passe
  « réglé » dès qu'une version plus récente que celle où il a été fait existe (pas de
  marquage par l'agent : rien à retenir pour lui, et l'humain voit sur quelle version il porte).
- La page publique `/a/<slug>` ne dit où l'artefact est né (workspace, conversation) qu'à un
  membre qui le gère, pour son bouton « Ouvrir dans felis » ; un visiteur n'apprend rien.

## D-124 · `felis.ask` : l'application questionne le modèle de son agent, pour ses membres (2026-12-06, tranche 10)

- Tranché par Teo côté usage : seuls les **membres connectés** qui gèrent l'artefact peuvent
  faire répondre l'IA ; un visiteur du lien public reçoit un refus (401, « connectez-vous »),
  un connecté hors du workspace un 403. Sinon n'importe qui dépenserait les crédits du workspace.
- `await felis.ask(question)` passe par le pont (`postMessage`) au cadre parent, qui appelle
  `POST /api/public/artifacts/:slug/ask` (même contrôle CSRF que le stockage). Le serveur
  réutilise `askWithoutTools` (D-081, D-094) : le modèle et le fournisseur de l'**agent auteur**,
  **sans aucun outil**, réponse JSON `{ answer }` vérifiée par zod, délai de 120 s. Une question
  ne peut donc rien faire d'autre que produire du texte : pas besoin de `authorize()`, ce n'est
  pas une action d'agent. Question limitée à 20 000 caractères.
- Agent auteur supprimé : refus explicite (« demandez à un autre agent de la reprendre »).

## D-125 · Le mode création d'artefact et une qualité minimale vérifiée (2026-12-06, tranche 10)

- Demandé par Teo après une application « globe et passeports » publiée cassée (script coupé au
  milieu, rien d'affiché). Modèle de Claude : des règles lues avant d'écrire, une page vérifiée
  avant d'être montrée, et un bouton « corriger » qui renvoie les erreurs à l'agent.
- **Répondre d'abord, puis entrer en mode création** : nouvel outil `begin_artifact`
  (`title`, `kind`, `plan`). Il est refusé si l'agent n'a encore rien écrit à l'humain dans ce
  run ; `create_artifact` est refusé tant que `begin_artifact` n'a pas abouti dans le même run.
  La phrase d'annonce est postée comme son propre message (`postText`) avant la carte
  « Mode création d'artefact », qui affiche le plan.
- **Le guide** (`artifacts:model.guide`) revient comme résultat de `begin_artifact` : code
  complet (plusieurs fichiers plutôt que tronquer), CDN seulement, versions exactes, import map,
  bibliothèques et données vérifiées pour un globe, `felis.storage`/`ask`, clair et sombre,
  utilisable à 360 px, format du canevas, honnêteté sur le résultat.
- **Vérification statique avant toute publication par un agent** (`artifacts/page-check.ts`,
  `script-check.ts`) : HTML lu avec **htmlparser2** (MIT), scripts analysés avec **acorn** (MIT),
  deux dépendances petites et très utilisées. Refusés, chacun avec sa raison : erreur de
  syntaxe, import nu absent de l'import map, requête vers un hôte hors CDN, `localStorage` et
  consorts (ils lèvent dans l'origine opaque), hôte non autorisé, chemin commençant par `/`,
  fichier manquant, `<body>` vide, JSON invalide. Une restauration par un humain n'est pas
  vérifiée (il peut revenir à n'importe quelle version).
- La CSP des pages ouvre `img-src`, `media-src`, `connect-src` et `worker-src` aux trois CDN
  (données et textures servies par jsDelivr, unpkg, cdnjs), toujours rien d'autre.
- **Erreurs à l'exécution** : le pont signale au cadre parent les erreurs, promesses rejetées,
  ressources non chargées et refus de CSP (10 au plus par page). Le panneau les affiche ; le
  bouton « Demander à l'agent de corriger » appelle `POST /api/artifacts/:id/problems`, qui poste
  dans le fil d'origine un message qui mentionne l'agent auteur et le réveille.

## D-126 · Écrire à un agent qui travaille : il le lit après sa tâche, ou tout de suite (2026-12-06, tranche 9)

- Demandé par Teo : un message envoyé pendant qu'un agent travaille est lu **à la fin de sa
  tâche** par défaut ; le défaut se change dans Paramètres › Messages (« à sa prochaine
  étape »). Rien à choisir avant l'envoi : un message en attente porte à sa droite un bouton
  « Envoyer maintenant » pour son auteur (`POST /api/messages/:id/now`). Pas de délai pour
  reprendre un message (essayé puis retiré à la demande de Teo).
- Le message est enregistré tout de suite (`message.during_run_id`, `delivery`) ; le run en
  cours ne le voit pas dans l'historique. « Maintenant » : notre boucle l'ajoute en message
  utilisateur après les derniers résultats d'outils ; pour les abonnements (Claude, Codex),
  dont nous ne tenons pas la boucle, il est joint au résultat du prochain de nos outils qu'ils
  appellent. À la fin du run (ou quand il attend un humain), ce qu'il n'a pas lu est libéré
  (`delivered_at`) et **l'agent au travail** y répond ensuite ; seuls les autres agents
  nommés se mettent dans la file dès l'envoi (D-048). Ainsi un message passé à « maintenant »
  et lu pendant le run n'appelle pas une seconde réponse. Limite : un abonnement qui finit sans
  appeler d'outil ne le lit qu'au tour suivant, et peut le relire une fois dans sa session.
- Préférence gardée dans le `localStorage`, comme le thème.

## D-127 · Répondre à un message, comme sur Discord (2026-12-06, tranche 9)

- Clic droit › « Répondre » : barre « Réponse à X » au-dessus du champ (× ou Échap), citation
  cliquable au-dessus du message envoyé. `message.reply_to_id`, vérifié dans le même fil.
- Répondre à un message d'agent le réveille, comme une mention ; l'agent lit
  « (en réponse à @x : « début du message ») » devant le message.

## D-128 · Bannières de profil (2026-12-06, tranche 9)

- Une image large au-dessus de la carte de profil, pour les humains et les agents ; sans image,
  une bande de la couleur du chat. Rangée avec les avatars (`<data>/avatars`, mêmes contrôles
  de type), 1 Mo au plus, sans recadrage. Celle d'un agent se change par qui peut modifier
  l'agent (`loadAgentForUser`).

## D-126 · L'artefact en grande fenêtre et l'éditeur de design à la main (2026-12-06, tranche 10)

- Validé par Teo sur maquette (https://claude.ai/artifact/7BVuAmKarvN8tSmyHqYEWY), sur le
  modèle de fonctionnement de Claude Design, avec l'apparence de felis.
- **Grande fenêtre** : un artefact (application ou design) s'ouvre par-dessus l'app, presque
  plein écran, sa conversation à gauche (la même, `Conversation` reçoit `around` pour se
  laisser envelopper). « Ouvrir en pleine page » ajoute `full=true` à l'adresse
  (`/w/:ws/t/:thread?artifact=…&full=true`), qui se garde et se partage entre membres ; Échap
  ou ✕ ferment. Pas de `<dialog>` modal du navigateur : ses menus et popovers sont des
  portails qui doivent rester au-dessus.
- **Éléments numérotés à la volée** : un plan HTML d'un design est servi avec `data-cg="n"` sur
  chaque élément du `<body>` (ordre du document, sans `script`, `style`…), par htmlparser2
  (déjà là, D-125). Les modifications reviennent avec ces numéros et s'appliquent à la
  **source** relue de la même façon : aucun identifiant n'est stocké, et un agent ne voit
  jamais ces attributs.
- **La toile garde la souris** : une feuille transparente couvre chaque plan, si bien que le
  glisser et la molette déplacent la toile partout ; elle transmet au plan (par
  `postMessage`) où elle pointe : survol, sélection, double-clic. Le script d'édition, injecté
  dans les plans d'un design, répond par l'élément choisi (numéro, balise, `data-style`,
  styles calculés). Le double-clic d'un texte seul le rend modifiable sur place ; le cadre
  reçoit d'abord le focus du parent (Chromium refuse qu'un cadre d'une autre origine le prenne
  seul), le zoom au double-clic de la toile est coupé.
- **Modifications à la main** : `POST /api/artifacts/:id/edits` (membres qui gèrent l'artefact,
  design seulement) applique des propriétés CSS d'une liste fermée (couleurs, fond, arrondi,
  marges, tailles, police…, valeurs sans `;{}<>"\`) dans l'attribut `style`, ou un texte, ou
  remplace les notes de `canvas.json` (`notes`, nouveau champ facultatif). Chaque
  enregistrement est une version signée du membre, refusée si elle ne part pas de la
  dernière.
- **Commentaires** : sur un point, sur tout un plan, ou sur un élément. Un élément qui a un
  `data-style` partagé est commenté par défaut pour **tous les éléments de ce style** (choix
  « Seulement celui-ci ») ; le message à l'agent cite la balise de l'élément, le nombre
  d'éléments du style, et lui demande de changer la règle commune. Le guide de l'agent impose
  un HTML statique et une même classe plus `data-style="Nom lisible"` pour chaque sorte
  d'élément qui revient. Migration `0042` : `x`, `y` facultatifs, `element`, `group_name`,
  `scope` (copie de table corrigée à la main : Drizzle y copiait des colonnes absentes).
- Un commentaire n'est réglé que par une version **de l'agent auteur** postérieure ; une
  retouche à la main n'y répond pas.

## D-129 · Mentionner un artefact dans le chat ; la page publique sans pastilles (2026-12-06, tranche 9)

- `#` propose les artefacts du workspace (applications et maquettes, en premier) puis les
  fichiers. Le message garde leurs ids dans `mentions.artifacts` (zod, défaut `[]` : les
  anciens messages se lisent sans migration).
- Le serveur refuse (422 `MENTION_INVALID`) un artefact d'un autre workspace ou qu'un humain
  ne peut pas gérer (`reachOf` = `manage`) : le nommer donne son contenu aux agents du fil.
- L'agent reçoit, comme pour un fichier, l'en-tête (titre, type, slug, version) et les
  fichiers de la **version courante** au moment du tour, coupés à 100 000 caractères, avec
  l'indication de passer par `edit_artifact` et ce slug pour le modifier.
- `/a/<slug>` n'affiche plus « Ouvrir dans felis » ni « Fait avec felis » : l'artefact
  seul, plein écran (demande de Teo).

## D-130 · Activité, non lu par tâche et sourdine (2026-12-06, tranche 9)

- **Narration** : le prompt des agents (`runs:prompt.narration`) impose de dire ce qu'ils vont
  faire avant tout outil, de commenter brièvement entre deux actions (échec compris) et
  d'annoncer le plan. Le texte écrit avant une action était déjà posté en message (`postText`).
- **Activité** : la barre latérale donne, par fil et par salon, les agents dont un `run` est
  `running` (`working`, ids de membres) ; trois points qui battent s'affichent à côté du salon
  ou du fil. La barre latérale se rafraîchit toutes les 4 s.
- **Non lu** (`chat/unread.ts`, remplace le compte des messages des conversations privées) :
  chaque message qui ne vient pas d'un `run` + chaque `run` terminé ayant posté après le repère
  de lecture, quel que soit son nombre de messages : une tâche finie vaut « 1 ». Les messages
  cachés et les siens ne comptent pas. Le total par workspace (rail) additionne conversations
  privées et salons (`GET /api/me/room-unread`) ; le fil ouvert se marque lu et rafraîchit tout.
- **Sourdine** : table `channel_mute` (migration `0043`), `POST /api/channels/:id/mute`, par
  membre et par conversation (salon ou privée, fils compris) : plus de pastille ni de
  notification push ; l'icône d'activité reste. Clic droit › « Mettre en sourdine ».

## D-130 · Le mode création ne bloque plus l'agent (2026-12-06, tranche 9)

- Constaté par Teo (maquette de pizzeria ratée plusieurs fois, GPT-6 Luna) : chaque refus
  « d'ordre » faisait écrire une phrase à l'agent, qui terminait alors son tour sans rien créer.
- `begin_artifact` n'est plus jamais refusé : il prend un champ facultatif `announce` (une ou
  deux phrases), posté comme message de l'agent s'il n'a encore rien écrit dans ce tour.
  Remplace le refus `ARTIFACT_SAY_FIRST` de D-125.
- Le mode création vaut pour **toute la conversation** : un `begin_artifact` réussi dans le fil
  suffit à `create_artifact` lors d'un tour suivant (corriger une page refusée, par exemple).
- Les refus restants (`beginFirst`, problèmes de page) et la description de `create_artifact`
  disent de corriger et de rappeler l'outil dans le même tour, sans attendre l'humain.
- Le guide précise que les photos d'Unsplash ou d'autres sites sont bloquées (pistage possible
  depuis une page qui lit `felis.storage`) : illustrations en SVG ou en CSS.

## D-131 · La place dans l'organigramme appartient au siège, pas à la fiche (2026-12-06, tranche 11)

- **Contexte** : Teo veut des groupes à la Discord (nom, couleur, chef) et un organigramme qui
  marche aussi dans « Mon espace ». Or un agent personnel y est en visite (D-112, D-118) : sa
  fiche y perd toute la hiérarchie, il n'y aurait donc aucune place.
- **Décision** : le responsable et le groupe sont des propriétés du **siège** (`member`) dans un
  workspace : `member.reports_to_member_id`, `member.group_id`, table `agent_group` (workspace,
  nom, couleur parmi huit clés, chef, ordre). `reports_to` quitte l'en-tête `.md` ; il reste dans
  la zone de pouvoir (humain par l'interface, chef par ses outils et `authorize()`). Les
  `reports_to` des fiches sont repris une fois au démarrage. La charpente (§ 3) est corrigée en
  conséquence à la réalisation.
- **Groupe** : un membre rend compte au chef ; le chef porte le responsable du groupe. Un agent
  est dans un seul groupe, ou aucun.
- **Échanges** : `authorize()` refuse à un agent placé de joindre un agent hors de son chef, de
  ses subordonnés et de son groupe, et d'écrire de lui-même à un humain s'il n'est pas juste sous
  lui (la ligne directe reste ouverte). Un agent sans place reste libre.

## D-132 · Le tableau des tâches : colonnes décrites, cartes assignées à un membre ou un groupe (2026-12-07, tranche 12)

- **Un tableau par workspace** (et un dans « Mon espace »), comme l'écran « Tâches » de la
  maquette Vision. Quatre colonnes créées à la première lecture (À faire, En cours, À tester,
  Fait), chacune avec une **description lue par les agents** ; les humains ajoutent, renomment,
  décrivent, réordonnent et suppriment les colonnes. Supprimer une colonne non vide demande où
  envoyer ses cartes.
- **Ordre** : clés fractionnaires (`fractional-indexing`, MIT, rocicorp) pour colonnes et cartes :
  un déplacement n'écrit qu'une ligne. Le glisser-déposer du front utilise `@dnd-kit/core` et
  `@dnd-kit/sortable` (MIT, très adoptés) : le natif de D-110 ne trie pas entre listes ni au doigt.
- **Assignés** : un membre (humain ou agent) ou un **groupe** de l'organigramme (D-131) ; un
  groupe vaut pour son chef, qui répartit entre ses membres.
- **Réveil** : un agent assigné (ou le chef d'un groupe assigné), puis à chaque commentaire d'un
  humain sur sa carte, reçoit une entrée `card` du planificateur (durable, ≤ 15 s) ; il travaille
  dans son fil caché (D-087) avec les outils du tableau, et sa réponse finale, si elle n'est pas
  `NOTHING`, devient un commentaire de la carte. Un agent qui s'assigne lui-même n'est pas réveillé.
- **Outils** : `list_board`, `read_card`, `create_card`, `update_card` (titre, description,
  assignés, déplacement, archivage), `comment_card`, `delete_card`. Lire est sans effet ; écrire est
  refusé pendant un plan ; assigner un autre agent suit la règle des échanges (`reach`, D-131).
- **Checklist** : la liste de tâches Markdown de la description (`- [ ]`) ; la carte montre
  « 2/5 » et les cases se cochent depuis la description affichée.
- **Espaces masqués** : les liens Tâches, Agenda, Bibliothèque… se masquent ou s'épinglent depuis
  « ⋯ » à côté du titre « Espaces » ; le choix est gardé sur l'appareil (comme Paramètres ›
  Messages).

## D-133 · Plusieurs tableaux par workspace ; une carte se mentionne avec # (2026-12-07, tranche 12)

- Demandé par Teo : un tableau « Général » par défaut, d'autres pour plusieurs projets dans un
  même workspace. Table `board` (nom, ordre fractionnaire) ; chaque colonne appartient à un
  tableau, une carte à sa colonne (donc à son tableau) et ne change pas de tableau. Un nouveau
  tableau reçoit les quatre colonnes par défaut. Supprimer un tableau supprime ses colonnes et
  ses cartes (confirmé dans l'interface) ; le dernier ne se supprime pas.
- La migration `0045_board` est régénérée plutôt que complétée : elle n'a tourné nulle part
  hors des tests (branche `taches` pas encore essayée).
- Les outils des agents prennent un `board` facultatif (nom ou id) ; sans lui, une colonne se
  cherche dans le seul tableau, ou dans tous si son nom n'y est qu'une fois.
- **Mention** : `#` propose les cartes non archivées (avant artefacts et fichiers), gardées
  dans `mentions.cards` (défaut `[]`, sans migration des messages). Le serveur refuse une
  carte d'un autre workspace. L'agent reçoit, au moment du tour, la carte comme `read_card` la
  rend (tableau, colonne, description, assignés, commentaires) et son id, pour l'assigner ou la
  modifier avec ses outils. Dans le message, `#Titre` devient une pastille qui ouvre la carte
  (`/w/…/tasks?board=…&card=…`).

## D-134 · L'agenda regroupe par jour ce qui se répète souvent (2026-12-07, tranche 9)

- **Problème** : une routine horaire ou un heartbeat toutes les 30 min remplissaient la grille de
  cases illisibles, et le serveur s'arrêtait à 60 passages par entrée : la vue Mois paraissait
  vide après deux jours et demi.
- **Décision** : le serveur calcule tous les passages de la période (au plus 13 000 par entrée,
  un heartbeat toutes les 5 min sur six semaines), puis `foldSeries` regroupe, par jour du fuseau
  du workspace, plus de 4 répétitions d'une même routine, heartbeat ou exécution (même statut) en
  un seul élément avec `count`, de la première à la dernière. Les événements écrits ou du
  calendrier ne sont jamais regroupés.
- **Affichage** : « 24× Surveillance du disque », en tête de chaque jour en vue Semaine et Jour
  (comme les événements « toute la journée »), dans la case en vue Mois ; le détail dit « 24 fois,
  de 00:00 à 23:00 ».
- Une période lointaine part de son propre début au lieu de dérouler chaque passage depuis
  aujourd'hui.

## D-130 · Gmail comme capteur, par l'API et sans IMAP (2026-12-06, tranche 9)

- **Demande de Teo** : un compte Gmail connecté déclenche un workflow à chaque mail reçu, sans passer
  par IMAP (qui exige un mot de passe d'application).
- **Décision** : nouveau capteur `gmail`, connecté comme Google Agenda (D-103) avec **le client OAuth
  de l'utilisateur** (le même client convient, il suffit d'y activer l'API Gmail) et la portée
  **`gmail.readonly`** : un capteur lit, il n'écrit jamais. Jeton de rafraîchissement dans
  `sensor-<id>`, secret du client dans `sensor-<id>-client`.
- **Relevé** : sondage toutes les 5 minutes de l'API REST (`users.history.list`, `messageAdded` sur
  INBOX), curseur `historyId` gardé dans l'état du capteur. Premier relevé ou curseur périmé (404) :
  on note où en est la boîte, les anciens mails ne déclenchent jamais. Aucune dépendance ajoutée
  (`fetch` natif).
- **Pas de push Gmail (Pub/Sub)** : il exigerait une adresse publique et un sujet Google Cloud à
  configurer ; le sondage garde felis auto-hébergeable derrière n'importe quel réseau. Reportable.
- **Pas de réutilisation du jeton du serveur MCP Gmail** : ses portées sont celles du serveur MCP,
  pas garanties pour l'API REST ; un capteur a son propre accès, en lecture seule.
- Le déclencheur « Mail » d'un workflow propose les capteurs IMAP et Gmail ; la sortie est la même
  (`from`, `subject`, `content`) et passe par la même quarantaine.

## D-135 · L'éditeur de design comme Claude Design (2026-12-07, tranche 13)

- **Panneau en trois onglets** : Propriétés (Calques, Alignement, puis seulement les sections
  utiles à l'élément : Texte, Taille, Disposition, Apparence, Effets, Lien, Exporter), Réglages,
  Code. Barre d'outils flottante (Sélection, Main, Texte, Rectangle, Cadre, Note, Crayon,
  « Demander à <agent> »).
- **Jetons** : `tokens.css` commune aux plans, une variable par jeton annotée
  `/* @token color "Accent" */`, lue par **postcss** (MIT). Modifier un jeton réécrit sa valeur.
  **Réglages** : `canvas.json › tweaks`, chacun relié à une variable de `tokens.css`.
- **Style partagé d'abord** : retoucher un élément qui porte un `data-style` modifie **la règle de
  sa classe** (tous les éléments du style suivent), « Seulement celui-ci » écrit un style inline.
- **Opérations de structure** (`insert`, `remove`, `move`, `duplicate`, `hide`, `rename`) sur les
  numéros `data-cg` relus dans la source. Chaque opération renvoie le nouvel arbre et la nouvelle
  version ; le client les enchaîne une par une (les numéros se décalent après un ajout).
- **Versions regroupées** : les retouches d'un même membre forment une seule version tant que 30 s
  ne séparent pas deux retouches et que l'agent ne l'a pas lue. **⌘Z / ⇧⌘Z** reviennent d'une
  retouche dans cette pile, puis d'une version. Sélection multiple par ⇧-clic.
- **Export** : PNG par **modern-screenshot** (MIT) dans le script d'édition, ce qui exige
  `connect-src` vers les CDN déjà permis et Google Fonts dans la CSP des plans de design ; HTML en
  zip par **fflate** (MIT).
  - PNG : **modern-screenshot 4.7** (MIT, typé, maintenu en 2026, sans dépendance, 29 Ko) plutôt
    que html-to-image (sans version depuis 2025, polices web moins fidèles) ; son build navigateur
    est injecté avant le script d'édition, qui rend le plan à 1× ou 2× et renvoie un PNG en données
    (le cadre reste d'origine opaque, le parent ne peut pas lire ses pixels).
  - Crayon : le tracé lissé (courbes par les milieux) devient un `<svg>` en position absolue par
    `insert` de genre `drawing`, construit par le serveur à partir de nombres et d'une couleur
    validés (jeton `var(--…)`, hex ou `currentColor`), jamais d'un HTML fourni.
- **Agent plus créatif** : `artifacts:model.designGuide`, ajouté au guide quand `begin_artifact`
  reçoit `kind: "design"` (direction affirmée, variantes, plans finis, jetons, réglages,
  `data-name`).
- **Tâche 8 (côté front)** : **fflate** (MIT, sans dépendance) ajouté à `apps/web` pour le zip « tout le design en HTML » ; Annuler/Rétablir = pile côté client des versions de la session, restaurées par `POST /api/artifacts/:id/restore` ; « Demander à l'agent » réutilise `POST /api/artifacts/:id/comments`.

## D-136 · Machines : le spawner devient felis-node, et toute machine distante passe par SSH (2026-12-07, tranche 14)

- Dépendance `ssh2` (MIT) et `@types/ssh2` (MIT) : le client SSH, pour l'empreinte de l'hôte, la détection du système et de Docker et, plus tard, l'installation de `felis-node`.
- Table `machine` : `kind` = `local | ssh | boat`, état, capacités (OS, architecture, cœurs,
  mémoire, disque, Docker, runtime gVisor), usage toutes les 15 s, accès par référence au coffre.
  Le spawner local est « Ce serveur », créée au démarrage.
- **SSH** (`ssh2`, MIT) : clé du coffre ; **empreinte de l'hôte** enregistrée à la première
  connexion (montrée à l'écran), refus si elle change. Node téléchargé par la machine (version
  fixée, SHA-256 vérifié) : rien n'alourdit l'image `felis` (D-024). `felis-node` (un fichier
  JS) déposé dans `~/.felis-node`, lancé en service systemd utilisateur (`enable-linger`
  vérifié). La liaison WebSocket passe par une **redirection inverse de la connexion SSH** : aucun
  port à ouvrir. Docker est exigé ; l'utilisateur dans le groupe `docker` a des droits root, ce
  que l'installation dit.
- **boat.dev = une machine SSH créée par API** (docs.boat.dev, lu le 2026-12-07) : VM Ubuntu
  24.04, x86_64, Docker et Compose fournis, utilisateur `user`. `POST /sandboxes` (taille,
  `ttlSeconds: null` : c'est nous qui éteignons), `POST /sandboxes/{id}/sshkey` dépose notre clé et
  renvoie `hostKey`, `machineIp`, `sshEndpoint` : l'empreinte vient de l'API authentifiée, pas de
  la première connexion. Chaque reprise change de machine, d'IP et de clé d'hôte : on rappelle
  `sshkey` après chaque `resume`. **Aucune adresse publique n'est demandée à l'instance.**
- Une VM boat par projet, à la taille du projet : Petit = `small` (2 CPU, 4 Go), Moyen =
  `default` (4, 8), Grand = `large` (8, 16, plan boat à 100 $ et plus). Éteindre = `stop` (boat
  garde le disque et arrête la facture de calcul) ; reprise = `resume`. Le relevé `usage` de boat
  recoupe nos heures. Le prix du stockage d'une VM arrêtée n'est pas documenté : on l'affiche comme
  inconnu.

## D-137 · L'environnement d'un projet (2026-12-07, tranche 14)

- Un conteneur Docker sur la machine (sur boat : dans la VM). Image construite depuis
  `.devcontainer` par `devcontainer build` (**@devcontainers/cli**, MIT), **jamais `up`** : nous
  lançons le conteneur avec notre `HostConfig` et n'appliquons jamais `runArgs`, `mounts`,
  `privileged`, `capAdd`, `securityOpt` ni `init` du dépôt (un dépôt piégé ne sort pas du
  conteneur). Sans `.devcontainer` : image `felis-dev` (Debian, git, Node, Python,
  build-essential, ripgrep, inotify-tools).
- Deux volumes nommés par projet : `/workspace` (le dépôt) et `/home/dev`. Ce qui est installé
  ailleurs est perdu à l'archivage et à la reconstruction ; l'installation se déclare
  (`postCreateCommand`).
- Limites Docker : `Memory` (réservée), `NanoCpus` (plafond, non réservé), `PidsLimit` ; runtime
  `runsc` (gVisor) si la machine l'a.
- **Réseau** : un réseau Docker par projet, sans route vers celui de felis. **Réseau local
  bloqué par défaut** (plages privées refusées par une règle `DOCKER-USER`, posée par un conteneur
  d'aide `NET_ADMIN` lancé par `felis-node`) ; un interrupteur « Réseau local » par projet le
  rouvre (ex. homelab). Une machine où la règle ne peut pas être posée (Docker sans root) affiche
  « réseau local non isolé ».
- Fichiers par l'API Docker (`getArchive`/`putArchive`) ou exec ; terminaux par exec TTY sur le
  relais de processus existant ; changements par `inotifywait` (sinon `git status` toutes les 3 s),
  poussés par le flux SSE. Rien de felis n'est injecté dans le conteneur.
- Archive : `tar.zst` des deux volumes sur la machine, conteneur et volumes supprimés ; sur boat,
  la VM reste arrêtée. Suppression : tout, après avoir retapé le nom du projet.

## D-138 · Ressources et limites (2026-12-07, tranche 14)

- Seule la **mémoire** est réservée par un projet allumé (et un ordinateur, ~1 Go, et le
  navigateur d'un projet) : démarrer est refusé si la machine (moins la part réservée à felis)
  ou le workspace n'a plus la place, avec ce qui bloque et ce qu'on peut éteindre. Les processeurs
  sont un plafond par projet ; la limite de processeurs d'un workspace porte sur la somme des
  plafonds des projets allumés.
- Disque : mesuré toutes les 15 min (`du`, en basse priorité) et à l'extinction ; au-delà de la
  limite, les écritures des agents sont refusées et le projet est signalé (pas de quota dur).
- Heures de VM comptées par nous, par mois et par workspace ; au plafond, plus de démarrage boat.
- **IA** : plafond mensuel **en jetons** par fournisseur et par workspace (les jetons sont déjà
  relevés, `runs/stats.ts`) ; au plafond, plus de nouveau tour d'agent. Pour une clé d'API,
  l'estimation en dollars vient d'un prix au million de jetons sur le fournisseur (prérempli pour
  les fournisseurs connus, modifiable). Un abonnement n'a que ses jetons.

## D-139 · Secrets et Git dans un projet (2026-12-07, tranche 14)

- **Exception assumée à la règle 3** : une variable de projet tirée du coffre est injectée dans
  l'environnement ; un agent qui écrit le code qui la lit peut l'afficher. Elle est donc
  **considérée comme exposée aux agents du projet** ; l'interface le dit (« Visibles par les
  agents du projet ») et conseille des clés de test. Le coffre reste fermé à tout le reste.
- **Identifiants Git** jamais stockés dans l'environnement. Un assistant d'identifiants
  (`git credential` helper, script shell déposé avec l'image) demande à `felis-node` ; chaque
  usage est **validé par un clic humain** dans l'IDE (« Accès à github.com · git push · terminal
  dev »), sauf `git_push` d'un agent déjà autorisé par `authorize()`. Option par projet
  « Demander à chaque envoi » (allumée par défaut). Risque résiduel : le jeton passe dans la
  mémoire du processus git ; on conseille un jeton fin, limité au dépôt.

## D-140 · L'IDE (2026-12-07, tranche 14)

- **Monaco** (`monaco-editor`, `@monaco-editor/react`, MIT) servi par nos fichiers, thème tiré des
  tokens. Diagnostics sémantiques **coupés** (Monaco ne voit pas `node_modules`) ; « Problèmes »
  vient de la commande de vérification du projet, lue par des analyseurs de sortie (tsc, eslint).
  Serveurs de langage : plus tard (`monaco-languageclient`).
- **xterm.js** (`@xterm/xterm`, `@xterm/addon-fit`, MIT). Recherche par `rg --json`, sinon
  `git grep`. Graphe Git calculé par nous.
- **Humain et agent sur un fichier** : enregistrement automatique 300 ms après la frappe ; une
  écriture d'agent est fusionnée à trois voies (`node-diff3`, MIT) dans le tampon ; un vrai
  chevauchement montre un bandeau de conflit avec le diff. Deux humains : pas de curseurs
  partagés pour l'instant, même fusion.
- **Premier démarrage** : construction de l'environnement montrée étape par étape avec son
  journal ; « Lancer » attend la fin.
- Dépendance `monaco-editor` (MIT) : l'éditeur, servi par notre bundle (workers Vite), jamais par un CDN.
- Dépendance `@monaco-editor/react` (MIT) : l'enveloppe React de Monaco, configurée sur notre `monaco-editor`.
- Dépendances `@xterm/xterm` et `@xterm/addon-fit` (MIT) : le terminal du panneau du bas, relié par WebSocket à un shell du conteneur (`/api/workspaces/:id/projects/:id/terminal`), chargées avec l'IDE seulement.
- Dépendance `node-diff3` (MIT) : la fusion à trois voies entre le tampon de l'éditeur et ce qui a changé dans le fichier depuis sa lecture.

## D-141 · Les agents dans un projet (2026-12-07, tranche 14)

- Un projet se donne à un agent comme un ordinateur (droit par agent et par projet : Aucun,
  Lecture, Modification). **Un seul agent à la fois** par le bail et la file d'attente des
  ordinateurs (D-098).
- Outils : `bash`, `read_file`, `edit_file` (remplacement exact), `apply_patch` (format attendu
  par les modèles GPT), `write_file`, `glob`, `grep`, `git_push`, `git_branch`, `git_reset`, tous
  par `authorize()`. Chaque écriture émet (fichier, plage) : l'éditeur montre le curseur de
  l'agent et ses lignes.
- La conversation d'un projet est un fil rattaché au projet ; on le cite depuis un salon par
  `#projet`. Le prompt y reçoit la branche, le README, les commandes de dev et de vérification.

## D-142 · Le navigateur d'un projet (2026-12-07, tranche 14)

- Un conteneur `felis-computer` qui partage l'**espace réseau du projet**
  (`network_mode: container:<projet>`) : `localhost:5173` marche comme en local. Allumé à
  l'ouverture du panneau, compté dans les limites. L'humain le voit par le flux d'écran (noVNC),
  l'agent le pilote par CDP (D-105) : un seul navigateur pour les deux.
- **Aperçu direct** en option (partie 14c) si l'instance a un domaine joker
  (`FELIS_PREVIEW_DOMAIN`) : `p-<jeton>.<domaine>` relayé vers le port, sur une autre origine,
  sans jamais transmettre les cookies de felis. Le flux VNC reste le défaut.

## D-143 · Paramètres en trois groupes (2026-12-07, tranche 14, interface soumise à Teo)

- Une fenêtre : **Mon compte** (Profil, Sécurité, Préférences), **Workspace** (Général,
  Membres, Fournisseurs, Projets et ressources, Outils, Capteurs), **Instance** pour
  l'administrateur (Serveur et machines, Workspaces, Mises à jour). Les ordinateurs rejoignent
  Projets et ressources.

## D-144 · Jetons du redesign 1.1 (2026-12-07, tranche 15)

- `apps/web/src/theme/tokens.css` est réécrit d'après `docs/maquettes/v1.1/ds/felis-ds.css` :
  fonds `bg`, `panel`, `surface`, `raised`, `hover` ; traits `line`, `line-2` ; encres `ink`,
  `ink-2`, `ink-3` ; `accent` (`#7b93ff`), `accent-strong`, `navy` ; `ok`, `warn`, `danger` ;
  rayons 8, 12, 16, 20 (rien au-delà sauf pastilles et points) ; ombres.
- Migration en deux temps : les anciens noms (`surface`, `sunken`, `accent-soft`…) sont d'abord
  **remappés** sur les nouveaux (toute l'app change d'un coup sans toucher aux composants), puis
  remplacés écran par écran et supprimés à la fin de la tranche.
- **Sombre par défaut.** `light-dark()` reste pour un thème clair tiré des mêmes jetons, s'il est
  validé par Teo ; sinon il est retiré.

## D-145 · Geist remplace la police pixel (2026-12-07, tranche 15)

- Geist et Geist Mono (OFL-1.1), en `woff2` dans `theme/fonts/`, servies par felis (aucun CDN).
  Departure Mono et IBM Plex Sans sont supprimées à la fin de la tranche.

## D-146 · Le dithering en dégradés (2026-12-07, tranche 15)

- Six masques PNG (Bayer 8×8 en blocs de 2 px : vers la droite, le bas, radial, coin, en deux
  longueurs) dans `theme/dither/`, générés par `docs/maquettes/v1.1/ds/dither.py`.
- Appliqués en `mask-image` sur un fond de couleur, par des utilitaires Tailwind (`@utility
  fade-*`) et trois composants : `Fade`, `Banner` (bannière de profil), `WsTint` (couleur du
  workspace en fondu). Un ou deux fondus par écran, jamais un aplat de points.

## D-147 · Composants de base du redesign (2026-12-07, tranche 15)

- Dans `apps/web/src/ui/`, un fichier par composant : `Button` (touches 3D `primary` et `accent`,
  `ghost`, `danger`), `IconButton`, `Input`, `Textarea`, `Field`, `Seg`, `Switch`, `Card`,
  `Glow`, `Pop`, `Menu`, `Row`, `NavItem`, `Chip`, `TagAgent`, `Dot`, `Kbd`, `Bar`, `PixLoader`,
  `Shimmer`, `Avatar`.
- Pas de nouvelle bibliothèque : Radix (déjà là) pour menus et fenêtres, `Seg` et `Switch` sur des
  `button` avec leurs rôles ARIA, icônes SVG maison (trait 1,7).

## D-148 · Garde-fous du redesign dans pnpm check (2026-12-07, tranche 15)

- Un script refuse dans `apps/web/src` toute couleur en dur dans un `.tsx` (exceptions listées et
  commentées : couleurs des workspaces, coloration de Monaco) et, une fois la tranche finie, toute
  trace de l'ancienne police et de l'orange.
- Le test des jetons vérifie un contraste de 4,5:1 pour `ink`, `ink-2` et `ink-3` sur `bg`,
  `panel` et `surface`.
- Chaque écran refait est capturé par Playwright et comparé à sa planche par l'orchestrateur ;
  les captures ne sont pas commitées.

## D-149 · Les fournisseurs de VM (2026-12-07, tranche 14e)

Teo veut boat.dev « et équivalents » dans la 1.2. Toute machine d'un fournisseur finit en
machine SSH (D-136) ; seul change qui la crée, l'arrête et la facture.

- **Deux familles**, parce que la facturation diffère :
  - **VM à pause** (boat.dev) : une VM **par projet**, à sa taille ; `stop` garde le disque et
    arrête la facture du calcul ; reprise en secondes.
  - **Serveur loué** (Hetzner Cloud, DigitalOcean) : un serveur éteint reste facturé (docs
    Hetzner Cloud et DigitalOcean, lues le 2026-12-07). Le serveur est donc une machine
    **partagée par plusieurs projets**, comme un serveur SSH. Après un délai sans projet allumé
    (24 h par défaut), il est **mis en sommeil** : image disque, puis suppression ; le réveil le
    recrée depuis l'image (quelques minutes).
- **Empreinte d'hôte connue d'avance** : boat la donne par son API (`hostKey`) ; pour Hetzner et
  DigitalOcean, felis génère la clé d'hôte et la dépose par cloud-init. Aucune confiance à la
  première connexion. Docker est installé par cloud-init depuis le dépôt officiel de Docker.
- API appelées en `fetch` avec des schémas zod, sans SDK. Clés API dans le coffre, résolues à
  l'appel. Prix lus dans l'API du fournisseur quand elle les donne (types de serveur chez
  Hetzner, tailles chez DigitalOcean), sinon tableau tiré de la doc (boat).
- Daytona et E2B pas retenus pour la 1.2 : bacs à sable pensés pour exécuter du code, accès SSH
  par jeton court (Daytona : 60 min par défaut), Docker à l'intérieur non garanti. À revoir si un
  utilisateur le demande.
- Tests de la CI contre un faux serveur HTTP qui suit les réponses documentées ; appels réels
  seulement avec l'accord de Teo (ils coûtent).

## D-150 · Le spawner garde son nom (2026-12-07, tranche 14a)

D-136 prévoyait de renommer le `spawner` en `felis-node`. Le nom reste `spawner` : la règle 6
d'AGENTS.md (« seul le spawner parle à Docker »), l'image, le service et les tests le citent, et
le renommer n'apporte rien à l'usage. Sur une machine SSH, le programme installé s'appelle
toujours `felis-node` (dossier `~/.felis-node`, service systemd) : c'est le même spawner,
démarré là-bas. Le protocole gagne `machine.describe` et `machine.usage`.

## D-151 · L'administrateur de l'instance est le premier compte (2026-12-07, tranche 14a)

Les paramètres « Instance » (D-143) et la liste des machines demandent un administrateur, qui
n'existait pas. C'est le **premier compte créé** à l'installation (le plus ancien `user`, puis
l'id pour départager). Pas de rôle stocké ni de transfert pour l'instant : un seul humain
installe felis, et il en est l'administrateur. Un transfert viendra avec plusieurs humains.

## D-152 · Un lien par machine (2026-12-07, tranche 14d)

- Un `SpawnerLink` par machine ; « Ce serveur » garde le jeton du fichier.
- Le spawner SSH a un jeton de 32 octets, seul son SHA-256 est en base (`spawnerTokenHash`), comparé en temps constant.
- Chaque opération sur un projet passe par le lien de sa machine (`links.of(project.machineId)`).
- Une machine sans spawner connecté est hors ligne (`MACHINE_OFFLINE`).

## D-153 · Le réseau des machines SSH passe par un tunnel inverse (2026-12-07, tranche 14d)

- felis ouvre une connexion SSH par machine installée et y demande une redirection inverse (`forwardIn("127.0.0.1", 47870)`).
- Chaque connexion reçue sur ce port distant est reliée à `127.0.0.1:<port HTTP de felis>` ; `felis-node` est installé avec ce port (`nodeTunnelPort`).
- Aucun port n'est ouvert sur Internet, ni chez felis ni sur le serveur.
- Reconnexion à 5 s, 10 s, 20 s… plafonnée à 60 s ; l'empreinte enregistrée reste exigée, et son changement arrête la reconnexion et se journalise.
- Tout processus du serveur distant peut joindre felis par ce port, comme depuis Internet : l'authentification reste la seule barrière, aucune confiance n'est donnée à une connexion venue du tunnel.

## D-154 · L'accès Git d'un projet, par clic (2026-12-08, tranche 14c)

- L'image `felis-dev` déclare un assistant d'identifiants Git (`credential.helper`, script Node) : sur `get`, il envoie la demande (protocole, hôte, chemin, commande Git qui demande) à un relais du conteneur par un socket Unix interne (`/run/felis/git.sock`).
- Ce relais est un processus que le spawner lance dans le conteneur par `docker exec` au démarrage du projet (comme le terminal), stdin et stdout attachés : il écrit chaque demande sur stdout et lit les réponses sur stdin. Rien n'est monté depuis l'hôte : le même chemin marche pour « Ce serveur » (spawner dans un conteneur) et pour `felis-node`.
- Le spawner transmet la demande au serveur (`git.credential.ask`), attend la réponse (`project.git.answer`) au plus 2 minutes, puis la passe au relais. Aucune valeur n'est journalisée ni gardée.
- Le serveur garde les demandes en mémoire ; l'IDE les affiche (« Accès à github.com · git push ») avec « Refuser » et « Autoriser une fois ». Ce n'est qu'au clic que la clé du coffre est résolue (`project.source.credential`), et pour cette seule demande.
- Récupérer, tirer ou pousser lancés depuis le panneau Git sont déjà un clic humain : la demande qui suit, dans les 60 s, est accordée sans seconde question.
- Valeur du coffre : `utilisateur:jeton`, ou un jeton seul (utilisateur `x-access-token`, accepté par GitHub). Sans clé, la demande est refusée et l'IDE dit d'en ajouter une dans les réglages du projet.

## D-155 · Les clés de felis viennent du coffre-fort de la personne (2026-12-08, tranche 14)

- Le coffre que voient les humains est le coffre-fort (`safe_item`, D-097) ; le coffre interne (`vault_secret`) n'appartient qu'à felis. La clé Git d'un projet (D-154) et la clé SSH d'une machine (D-136) sont donc des **éléments du coffre-fort**, nommés par `{{vault:nom}}`.
- On ne les ouvre que pour **la personne qui clique** (« Autoriser une fois », Récupérer, Pousser, Installer, Brancher), avec ses droits d'ouverture du coffre : un coffre partagé où elle a un rôle, ou son coffre personnel. Une reconnexion de tunnel, que personne ne clique, se fait au nom de l'administrateur.
- Pas de déverrouillage demandé : la valeur ne s'affiche jamais à l'humain, elle part seulement vers Git ou SSH (comme pour les agents, D-097).
- Élément de type identifiant : son utilisateur et son mot de passe ; secret : `utilisateur:jeton` ou un jeton seul (Git), la clé privée (SSH).
- Les variables de projet tirées du coffre (D-139) suivent la même règle : ouvertes au démarrage dans le coffre-fort de la personne qui allume, passées au conteneur en variables d'environnement (recréé, volumes gardés, si elles ont changé), jamais journalisées ; un élément introuvable empêche le démarrage en nommant la variable.
- L'extinction automatique et la reprise par un agent n'ont pas de personne : elles réutilisent l'environnement déjà présent dans le conteneur, sans le recréer.

## D-156 · Le réseau local d'un projet, coupé par une règle sur son pont (2026-12-08, tranche 14a)

- Le pont Docker d'un projet porte un nom d'interface fixé à sa création (`com.docker.network.bridge.name`) : `chp` + 12 caractères hex du SHA-256 de l'id quand le réseau local est coupé, `chl…` quand il est ouvert. Changer l'interrupteur demande un projet éteint ; au démarrage suivant, réseau et conteneur sont recréés, les volumes gardés.
- Une seule série de règles couvre tous les projets, sur l'iptables de l'hôte : `DOCKER-USER -i chp+` refuse 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16, 100.64.0.0/10 ; `INPUT -i chp+` renvoie vers la chaîne `FELIS-LAN` (réponses acceptées, le reste refusé), pour que la machine elle-même ne soit pas joignable. Chaque règle est posée par `-C … || -I …` ; IPv6 (fc00::/7, fe80::/10) seulement si `ip6tables` répond.
- Elles sont posées par un conteneur d'aide éphémère (`felis-dev`, `--privileged --pid=host --network=host`, `nsenter -t 1 -m -n`) que le spawner lance au démarrage, puis à chaque `project.start` tant qu'elles n'ont pas tenu.
- Échec (Docker sans root, pas d'iptables, image absente) : le projet démarre quand même, `machine.describe` renvoie `lanIsolated: false` et la page des machines affiche « réseau local non isolé ».

## D-157 · Le navigateur d'un projet, en pratique (2026-12-08, tranche 14c)

- Le conteneur du navigateur (`felis-project-<id>-browser`) n'a pas de fichiers à lui : il repart à zéro à chaque ouverture du panneau, et compte 1 Go dans les réservations tant qu'il tourne (en mémoire du serveur : un redémarrage l'oublie jusqu'à l'arrêt du projet).
- La barre d'adresse relance Chromium en fenêtre d'application (`--app=<url>`) ; « Téléphone » ne change que la largeur (390 px), sans emprunter le user-agent d'un téléphone (règle 7).
- Le spawner ne joint pas le réseau du projet : l'écran passe par un `docker exec` qui relaie `127.0.0.1:5900` du navigateur. Le VNC sans mot de passe écoute donc dans l'espace réseau du projet : le code du projet peut le joindre, ce qui ne lui donne que son propre navigateur.
- Essayé sur un vrai Docker : un serveur sur `localhost:5173` du projet s'affiche dans le navigateur, et le relais rend la poignée de main VNC.
## D-158 · Les outils d'un agent dans un projet (2026-12-08, tranche 14b)

- Outils nommés `project_bash`, `project_read_file`, `project_write_file`, `project_edit_file`, `project_glob`, `project_grep` (paramètre `project` obligatoire), plus `git_branch`, `git_reset`, `git_push` : un agent peut avoir un ordinateur et des projets, la cible reste toujours explicite.
- Le projet se présente aux outils d'ordinateur existants comme un ordinateur (adaptateur vers `project.exec` et `project.file.*`) : même code, mêmes bornes (bash 120 s, 600 s au plus).
- Un bail par projet (une instance de `leases.ts`), rendu à la fin du tour ; le droit (`read` ou `edit`) passe par `authorize()` à la préparation et est revérifié juste avant l'exécution.
- `git_reset` : `soft` ou `mixed`, vers un ancêtre, jamais sur un commit déjà présent sur une branche distante. `git_push` vaut le clic de l'humain qui a lancé le travail (D-154) ; sans humain à l'origine, refusé.
- `project_apply_patch` (format `*** Begin Patch` des modèles GPT) : aucune bibliothèque adoptée ne le lit seule (des extensions de harnais, ou `@openai/agents-core` qui tire tout le SDK `openai`), donc un lecteur strict à nous (`runs/patch-parse.ts`, `patch-apply.ts`) : contexte exact, tout est lu et vérifié avant la première écriture, rien n'est écrit si une partie manque.

## D-159 · Les limites d'un workspace, en pratique (2026-12-08, tranches 14a et 14d)

- Table `workspace_limit` (mémoire et processeurs maximaux des projets allumés, vides = sans limite) ; refus `WORKSPACE_LIMIT` qui nomme les projets allumés et leur part, en plus du refus de la machine. Le navigateur d'un projet compte dans la part de son projet.
- Plafond mensuel en jetons et prix au million (entrée, sortie) sur le fournisseur ; mois calendaire à l'heure du serveur. Contrôlé au démarrage d'un tour (`PROVIDER_TOKEN_CAP`), jamais au milieu. Pas de table de prix intégrée : les prix sont saisis.
- Seuls les propriétaires du workspace changent ces limites ; tout membre les lit.
- Les délégations à un sous-agent et les appels sans outil (garde, quarantaine, questions d'un artifact) comptent aussi : leurs jetons vont dans `provider_usage` (fournisseur, jetons, date), que le plafond du mois additionne à ceux des tours.
## D-160 · La conversation d'un projet, en pratique (2026-12-08, tranche 14b)

- Un salon (`channel.kind = 'room'`) marqué par `channel.project_id` (unique, supprimé avec le
  projet), ouvert à la première lecture (`POST …/projects/:id/thread`) ; les listes de salons
  l'écartent (`isRoom()`). Pas de nouveau `kind` : changer la contrainte CHECK obligerait SQLite à
  reconstruire `channel`, et le migrateur (dans une transaction, où `foreign_keys=OFF` ne joue
  pas) effacerait en cascade fils et messages.
- Y sont tous les humains du workspace et les agents qui ont un droit sur le projet
  (`inChannel`) : un autre agent ne peut pas y être appelé.
- À chaque tour dans ce fil, la note du prompt donne la branche (`git branch --show-current`),
  les 4 000 premiers caractères de `README.md` (dans une balise imprévisible, et remis au garde
  comme texte extérieur, D-096) et la commande de lancement ; chaque lecture est bornée à 5 s et
  absente en cas d'échec.
- `#projet` dans un message : `mentions.projects` (ids vérifiés dans le workspace), un lien vers
  l'IDE dans le fil, une ligne pour l'agent. Cartes et projets se lient en une passe, les noms
  les plus longs d'abord.

## D-161 · Choisir une clé du coffre sans le déverrouiller (2026-12-08, tranche 14)

- `GET /api/workspaces/:ws/safe-choices` liste, sans déverrouillage, les éléments que la personne pourrait faire servir à felis (mêmes droits que D-155) : nom, type, genre et coffre, jamais une valeur. Il sert au menu « Clé du coffre » (clé Git, variables, clé SSH).
- Le genre d'un secret est chiffré avec sa valeur : la route l'ouvre côté serveur pour ne renvoyer que le genre. Si la liste devient longue, le genre passera en colonne claire.

## D-162 · Hetzner Cloud, en pratique (2026-12-08, tranche 14e)

- API lue dans la spécification OpenAPI officielle (`docs.hetzner.cloud/cloud.spec.json`) ; `fetch` et zod, `user-agent: felis`. Image `ubuntu-24.04`, nom `felis-<slug>-<6 hex>`.
- La clé SSH de felis est un élément du coffre de qui crée la machine (`keyRef`, comme un serveur SSH) ; la clé d'hôte est générée par felis et seule présente (`ssh_genkeytypes: []`), mot de passe SSH coupé.
- La machine est enregistrée dès la création du serveur : un serveur facturé n'est jamais perdu de vue ; un échec de démarrage la laisse hors ligne, réinstallable.
- Prix affichés TVA comprise (`gross`) ; arrêter fait un arrêt propre (`shutdown`).

## D-163 · DigitalOcean, en pratique (2026-12-08, tranche 14e)

Comme Hetzner (D-162), sauf :
- API lue dans la spécification OpenAPI officielle (`github.com/digitalocean/openapi`, dossier `specification/`) ; base `https://api.digitalocean.com/v2`, image `ubuntu-24-04-x64`, même cloud-init.
- La clé SSH de felis doit être **enregistrée sur le compte** avant d'être donnée au Droplet : felis cherche son empreinte MD5 (`GET /account/keys/<empreinte>`), sinon l'ajoute (`POST /account/keys`, nom `felis`), puis passe son id dans `ssh_keys`. Elle reste sur le compte après suppression des Droplets.
- Prix en dollars, **hors taxes** (l'API ne donne pas de TVA) ; une taille vaut le même prix dans toutes ses régions ; seules les tailles `available` sont proposées. Pas de Droplet ARM : tout est `x86_64`.
- Le snapshot ne renvoie qu'une action : felis attend qu'elle se termine (`GET /actions/<id>`), puis retrouve l'image par son nom dans `GET /droplets/<id>/snapshots`.
## D-164 · boat.dev, en pratique (2026-12-08, tranche 14e)

- **Représentation** : un projet créé sur un compte boat (`vm: { accountId, keyRef }` au lieu de `machineId`) reçoit dès sa création **sa propre machine `ssh`**, reliée au compte (`vmAccountId`), sans sandbox (`externalId` vide) jusqu'au premier allumage. `project.machineId` reste obligatoire et tout le reste (lien, tunnel, installation, conteneur) marche comme pour un serveur SSH. Cette machine n'est choisissable par aucun autre projet ; rien n'y est réservé pour felis (toute la VM est au projet, la vérification de mémoire est sautée). La clé SSH est un élément du coffre de qui crée le projet (comme pour Hetzner, D-162).
- **Allumer** : création (`type` selon la taille, `ttlSeconds: null`, `Idempotency-Key` = id de la machine, contre un double clic) ou `resume` (avec le `type` et `ttlSeconds: null`), attente de `ready|idle|running`, `sshkey`, empreinte = `hostKey` de la réponse, attente de `docker info` en SSH, installation de felis-node (jeton neuf, tunnel rouvert), attente de sa connexion, puis le conteneur. Un échec arrête la VM (elle facturerait sinon) et répond `VM_BOOT_FAILED`.
- **Éteindre** : le conteneur, puis le tunnel est fermé, le jeton du spawner effacé (pas de tunnel vers une VM arrêtée au redémarrage de felis) et `stop`. L'extinction pour inactivité le fait aussi, au nom de l'administrateur (D-155). **Supprimer** : `DELETE` de la sandbox, puis le projet et sa machine, sans passer par le spawner. L'archivage : voir D-165.
- **Doc lue** (docs.boat.dev/api/v1, /openapi/boat-v1.yaml, /machines, /pricing, /readiness, /ssh-access, le 2026-12-08). Confirmé : `type` small/default/large, `ttlSeconds: null`, `sshkey` (`{ key }`) rend `hostKey`, `machineIp`, `sshEndpoint`, nouvelle machine, IP et clé d'hôte à chaque reprise, utilisateur `user`, Docker, Ubuntu 24.04, x86_64, `large` réservé au plan de 100 $. Précisé : `sshEndpoint` (`hôte:port`) n'existe que sans IPv4 publique, sinon `machineIp` sur le port 22, qui peut être une IPv6 ; Docker arrive quelques secondes après `ready` ; `DELETE` exige l'en-tête `X-Ascii-Confirm-Delete` ; l'arrêt d'une sandbox se lit `archived`. Contredit : le stockage d'une VM arrêtée n'est pas « inconnu » (D-136) mais **gratuit**, garanti seulement **14 jours** après l'arrêt, puis supprimable par la rétention (pas encore active) : un projet boat éteint plus de 14 jours peut perdre son disque. Les disques font 51 Go (Petit, Moyen) et 111 Go (Grand). Aucune route ne liste les tailles : tableau tiré de /machines.

## D-165 · Sommeil, heures et archivage boat, en pratique (2026-12-08, tranche 14e)

- **Sommeil** (Hetzner, DigitalOcean) : une surveillance toutes les 5 min (`vm-sleep.ts`) endort un serveur sans projet allumé depuis `sleep_after_hours` (colonne du compte, 24 h par défaut, modifiable par `PATCH …/vm-accounts/:id`). « Depuis » = le dernier changement d'un de ses projets, ou le début de sa période de marche. Ordre : hors ligne tout de suite (tunnel fermé, jeton du spawner effacé : rien ne démarre dessus), `shutdown`, attente de l'arrêt (sinon image à chaud), snapshot (Hetzner : on attend la fin de l'action, le serveur est verrouillé avant), suppression du serveur, machine `asleep` avec `image_id`. Un sommeil interrompu reprend sans refaire l'image. Au nom de l'administrateur (D-155).
- **Réveil** : démarrer un projet d'une machine endormie la recrée depuis l'image, au nom de qui clique, avec **le même cloud-init et la même clé d'hôte** : la clé privée d'hôte générée à la création est gardée dans le **coffre interne** de felis (`machine-host-<id>`, jamais montrée ni journalisée) ; l'empreinte enregistrée reste exigée. Puis cloud-init, felis-node **réinstallé** (jeton neuf, tunnel rouvert), attente de sa connexion, projet démarré, ancienne image supprimée. Un réveil raté supprime le nouveau serveur et garde l'image (la machine se rendort, le clic suivant réessaie). Deux clics partagent un seul réveil.
- **Projets « en sommeil »** : indication dérivée, pas de nouvel état de projet. Le projet reste `stopped` ; c'est sa machine qui est `asleep` (nouvel état de machine, « En sommeil »).
- **Heures** : table `vm_run`, une ligne par période de marche facturée (création ou réveil → sommeil pour Hetzner et DigitalOcean ; allumage → arrêt pour boat), avec le prix horaire de la taille copié au début (lu dans l'API à la création, tableau de la doc pour boat) ; gardée si la machine disparaît. Les heures d'un mois sont le recouvrement des périodes avec le mois calendaire (heure du serveur) ; coût = heures × prix, total par devise (EUR chez Hetzner, USD ailleurs). Lecture : `GET /api/workspaces/:ws/vm-usage?month=AAAA-MM`, par machine et total. Les heures vont au workspace de la machine (celui du compte).
- **Plafond** : `workspace_limit.vm_hours` (heures par mois, vide = sans plafond), réglé par la même route que les autres limites. Atteint, tout démarrage d'un projet sur une machine de fournisseur (donc tout réveil et toute VM boat) est refusé avant d'appeler le fournisseur : `VM_HOURS_CAP`, qui dit le plafond et où le relever (Réglages › Fournisseurs).
- **Archiver un projet boat** : le projet s'éteint (par son spawner, la VM tournant encore), puis la VM est arrêtée (`stop`) et le projet passe `archived`, sans `project.remove` : la VM arrêtée garde le conteneur et les fichiers. **Attention** : boat ne garantit le disque d'une VM arrêtée que 14 jours (D-164) ; un projet boat archivé plus longtemps peut perdre ses fichiers. Restaurer puis allumer reprend la VM.
- Supprimer une machine (administrateur) : refusé tant qu'un projet y est rattaché, même archivé ; « Ce serveur » ne se supprime jamais. Pour Hetzner et DigitalOcean, le serveur puis son image sont détruits chez le fournisseur (un 404 est toléré, une autre erreur laisse la machine hors ligne), la période de marche close et la clé d'hôte retirée ; l'écran fait retaper le nom.

## D-166 · Taille sur mesure, au quart de CPU (2026-12-08, tranche 14)

Un projet peut prendre une taille sur mesure dès la création : de 0,25 à 32 CPU par quarts,
de 256 Mo à 64 Go de mémoire, de 1 à 500 Go de disque (`customLimits`). Une page vitrine n'a
pas besoin des 4 Go du plus petit préréglage. Docker reçoit `NanoCpus`, donc un quart de CPU
passe tel quel. La colonne `cpus` reste déclarée `integer` : SQLite y garde un réel sans perte
(affinité de type), ce qui évite de recréer la table.

## D-167 · Un agent propose un projet (2026-12-08, tranche 14)

Outil `propose_project` : l'agent affiche une carte préconfigurée (nom, raison, taille au plus
juste, extinction, dépôt éventuel). Rien n'est créé avant qu'un humain du fil clique sur
« Créer et allumer » (`POST /workspaces/:id/project-cards/:messageId`, corps `createProject`
puisqu'il a pu tout changer). À ce clic : le projet est créé, l'agent auteur reçoit le droit
« modifier », la carte est marquée avant toute attente (pas de double création), puis le
projet s'allume par la même fonction que le bouton (`startForPerson` : variables ouvertes dans
le coffre de qui clique, VM boat réveillée). L'agent l'apprend par un message caché (D-060). Si
l'allumage échoue, le projet reste créé et l'agent en reçoit la raison. `authorize()` traite
`project.propose` comme `mcp.propose` (sans droit sur un projet existant). Sans spawner,
l'outil n'est pas offert. La carte n'offre pas encore de VM boat dédiée : la page Projets le fait.

## D-168 · Un chef de projet (2026-12-08, tranche 14)

Le chef de projet est l'agent principal du salon du projet : `channel.principal_group_id`
(nouvelle colonne, `set null` à la suppression du groupe) s'ajoute à `principal_agent_member_id`,
et un salon n'a que l'un des deux. Un message humain sans mention réveille donc le chef ; une
mention explicite garde la priorité. Un groupe est résolu par son chef **au moment de répondre**
(`principal()` dans `runs/queue.ts`) : changer le chef du groupe change qui répond. Routes
`GET`/`PUT /workspaces/:id/projects/:projectId/lead` (même accès que les droits, interdit sur un
projet archivé, agent ou groupe du même workspace) ; le PUT ouvre le salon si besoin. Si le chef
(l'agent, ou le chef du groupe) n'a aucun droit sur le projet, il reçoit « modifier » : un chef
doit pouvoir travailler. L'agent qui propose une carte projet (D-167) devient chef du projet créé
à l'acceptation. Réglage dans la section Agents des réglages du projet, enregistré tout de suite.

## D-169 · Un projet vide est un dépôt Git dès son premier allumage (2026-12-08, tranche 14)

- Au démarrage d'un projet sans source, `cloneIfNeeded` lance `test -d .git || git init -q -b main` dans `/workspace`. Sans ça, la vue Git, la branche de la barre et les outils `git_*` des agents échouaient sur « not a git repository » tant que personne n'avait initialisé le dépôt à la main.
- Une seule commande, idempotente : un dépôt déjà là (créé par l'agent ou à la main) est laissé tel quel.
- Un échec est journalisé sans bloquer l'allumage : le projet reste utilisable et son terminal peut encore lancer `git init`.

## D-170 · Le navigateur d'un projet devient un aperçu relayé (2026-12-08, tranche 16a)

Remplace D-157 et la partie « conteneur Chromium » de D-142 (retour de Teo : trop lourd).

- Plus de conteneur navigateur : la page du projet s'affiche dans une `iframe` du front, servie
  par un **relais d'aperçu** du serveur felis (HTTP et WebSocket, pour le rechargement à chaud).
- **Autre origine** : `p-<étiquette>.<FELIS_PREVIEW_DOMAIN>` sur le même port que felis, aiguillé
  par l'en-tête `Host` avant Hono. Par défaut le domaine vaut `localhost` quand l'origine de felis
  est locale (Chrome et Firefox résolvent `*.localhost`) ; ailleurs, sans domaine joker déclaré,
  l'aperçu est indisponible et l'interface le dit. L'étiquette (128 bits aléatoires, base32 en
  minuscules) désigne (personne, projet, port), en mémoire, 12 h.
- Entrée par un lien signé (HMAC, 60 s, usage unique) qui pose un cookie propre au sous-domaine
  (`HttpOnly`, hôte seul) ; chaque requête le revérifie. Les cookies de felis ne sont jamais
  relayés. Comme l'aperçu est du même site que felis, l'API refuse désormais toute écriture dont
  l'`Origin` n'est pas celle de felis (`hono/csrf`).
- Transport : une connexion TCP de l'aperçu = un `docker exec socat - TCP:127.0.0.1:<port>` dans le
  conteneur du projet (`socat` ajouté à `felis-dev`), relié au serveur par une socket du spawner
  comme l'écran (D-157). Le serveur relaie avec `http-proxy-3` (MIT, successeur maintenu de
  `http-proxy`), dont l'agent ouvre ce tunnel au lieu d'un socket. `Host` et `Origin` sont réécrits
  en `localhost:<port>` (Vite refuse les hôtes inconnus).
- Le relais insère dans chaque page HTML (et seulement là) un script, le **pont**, servi sous
  `/__felis/` : adresse courante, précédent, suivant, recharger, et le **pointage d'élément**
  (sélecteur unique par `@medv/finder`, MIT, servi tel quel depuis `node_modules`). Il ne parle au
  parent que par `postMessage`, origine vérifiée des deux côtés. La réponse amont est demandée sans
  compression pour pouvoir insérer le pont.
- L'élément pointé rejoint le message en cours comme pièce jointe texte (sélecteur, extrait HTML
  de 2 000 caractères au plus, texte visible, taille, adresse) ; l'agent la reçoit comme texte
  extérieur (D-096).

## D-171 · L'éditeur d'un projet est code-server (2026-12-08, tranche 16d)

- Choix de Teo (voie A de la tranche 16) : le vrai VS Code plutôt que notre IDE Monaco.
  `code-server` (Coder, MIT, maintenu) est installé dans `felis-dev` (version épinglée, empreinte
  vérifiée), lancé dans le conteneur à l'allumage sur `127.0.0.1`, sans mot de passe, et servi par
  le relais d'aperçu (D-170) : son origine et son cookie le protègent.
- Réglages imposés au premier démarrage : thème Dark Modern, langue française (pack de langue
  d'Open VSX), télémétrie coupée, magasin Open VSX, dossier ouvert = celui de la session.
- En pratique : version 4.149.0, `/opt/code-server`, démarré à la demande par `project.editor.start`
  (première ouverture de l'éditeur) sur `127.0.0.1:13337` (`EDITOR_PORT`, jamais listé dans les
  Ports), une seule fois par conteneur. Les réglages ne sont écrits que s'ils manquent ; le pack de
  langue de la personne qui ouvre est installé au premier démarrage (sans réseau, VS Code reste en
  anglais). Il vit dans la mémoire du projet : un projet de 256 Mo ne peut pas l'ouvrir, le refus
  le dit. `POST …/projects/:id/editor` démarre puis rend l'adresse d'entrée de l'aperçu.
- Notre explorateur, recherche, terminal, Git, Problèmes et l'éditeur Monaco du front sont retirés
  une fois code-server en place. Restent côté felis : conversation, sessions, aperçu, Lancer,
  Ports, accès Git par clic (son relais d'identifiants dans le conteneur sert aussi à VS Code).

## D-172 · Les sessions d'un projet (2026-12-08, tranche 16c)

- Une session = un fil du salon du projet (D-160) et une ligne `project_session` (fil, agent,
  branche, chemin, état). Par défaut elle travaille dans **sa propre branche**, dans un worktree Git
  sous `/workspace/.felis/sessions/<id>` (ignoré par Git) ; à la création on peut choisir la
  branche courante. Le bail d'un projet (D-158) devient un bail par session.
- « Fusionner » montre le diff de la branche puis la fusionne dans sa branche de départ ; un
  conflit est rendu à la session (l'agent ou l'humain le résout).
- En pratique : un seul point de passage, `sessionLink` (les commandes démarrent dans le worktree,
  les chemins relatifs de fichiers y mènent, les absolus restent tels quels) : outils, Git, glob et
  grep des agents marchent sans changement. Le prompt dit à l'agent son dossier et sa branche. Dans
  un fil de session, son agent répond sans mention (avant le chef du salon). Une branche à soi part
  d'un commit : un dépôt neuf le dit (`SESSION_NO_COMMIT`).
- La revue lit `git diff --numstat base...branche` et `git merge-tree --write-tree` (conflits
  connus avant de toucher au dépôt). La fusion exige le dépôt sur la branche de départ et propre ;
  un conflit annule la fusion (`git merge --abort`) et ne change rien. Routes :
  `…/projects/:id/sessions` (liste, création), `…/:sessionId/review`, `/merge`, `/close`.

## D-173 · Les outils de langage d'un projet, par mise (2026-12-08, tranche 16e)

- `felis-dev` n'impose plus de langage : `mise` (MIT, très adopté, version épinglée et vérifiée)
  installe ce que le projet déclare (`mise.toml` ou `.tool-versions`) dans le volume du projet.
  C et C++ viennent de l'image (`build-essential`, `clang`, `cmake`, `gdb`). Node reste dans l'image
  le temps que code-server (qui apporte le sien) et nos relais n'en dépendent plus.
- En pratique : `mise` 2026.12.5 vérifié ; ses raccourcis (`~/.local/share/mise/shims`) sont dans le
  `PATH` de toute commande (les outils des agents n'ouvrent pas de shell de connexion), le dossier
  `/workspace` est de confiance (`MISE_TRUSTED_CONFIG_PATHS`) et rien n'est demandé (`MISE_YES`).
  Essayé : un `mise.toml` qui demande Zig 0.13 l'installe, et `zig version` répond.
- À chaque allumage, en arrière-plan (le projet est utilisable aussitôt) : `mise install` si le
  dépôt a un fichier `mise`, sinon `mise use --global` des outils que ses fichiers suggèrent
  (`Cargo.toml` → Rust, `go.mod` → Go), jamais écrit dans le dépôt ; trace dans
  `~/.local/share/felis/toolchain.log`. Un échec est journalisé, jamais bloquant.
- « Lancer » et « Vérifier » devinent après `package.json` : `cargo run` / `cargo check
  --message-format=short`, `go run .` / `go vet ./...`, CMake (construire), `make` / `make -k`. Les
  erreurs de rustc (format court) et de Go sont lues dans la vue Problèmes.
- Un dépôt cloné sans fichier `mise` est examiné (`Cargo.toml`, `go.mod`, `package.json`,
  `pyproject.toml`…) ; les outils devinés sont installés au premier allumage, progression visible.

## D-174 · Un ordinateur comme machine : appairage, mode dossier (2026-12-08, tranche 17g)

- **Appairage sans SSH.** Un administrateur demande un code (`POST /machines/pairing`).
  - Le code a 8 caractères (base32 de Crockford, affiché `XXXX-XXXX`). Il sert une fois et
    expire au bout de 10 minutes.
  - Seule son empreinte SHA-256 est gardée, en mémoire.
  - Au-delà de 10 essais faux par minute, l'échange est refusé pendant une minute.
  - `felis-node pair <code>` échange le code contre un jeton de machine (`POST /spawner/pair`).
    Le jeton est rangé en 0600 dans `~/.felis-node`.
  - Le serveur crée alors une machine de type `device`.
  - Ensuite, felis-node se connecte comme sur un serveur SSH (D-152) : WebSocket sortant,
    jeton haché, aucun port ouvert.
  - Le plugin d'autorisation d'appareil de Better Auth n'est pas pris : il connecte une
    *personne* ; ici c'est une machine qu'on enregistre, comme le jeton d'un serveur SSH.
- **`/workspace` est une racine virtuelle du protocole.**
  - Les chemins et les dossiers de travail (`cwd`) des requêtes `project.*` commencent par
    `/workspace`, et chaque pilote les traduit : identité dans Docker, `<base>/projects/<id>` en
    mode dossier.
  - Les commandes envoyées par le serveur n'écrivent jamais `/workspace` en dur : elles
    s'exécutent dans leur `cwd`, et le worktree d'une session est créé par un chemin relatif.
- **Deux isolations**, annoncées par `machine.describe` (`isolation`) :
  - `container` : Docker, comme aujourd'hui ;
  - `folder` : le projet est un dossier de l'ordinateur, et ses commandes s'exécutent avec les
    droits de la personne. felis-node choisit Docker s'il répond, sinon le mode dossier.
- **Pseudo-terminal en mode dossier** : `@lydell/node-pty` (MIT), car il a des binaires
  précompilés pour macOS, Linux et Windows. `node-pty` 1.1.0 n'en a pas pour Linux. C'est celui
  de Gemini CLI. Version épinglée `1.2.0-beta.18` (la seule qui a des binaires Linux). Il est
  natif : chargé à la demande (`import()`) et exclu du paquet `felis-node.mjs`, que l'installation
  SSH (Docker) n'a donc pas à embarquer.
- **Ordre au démarrage de `felis-node`** : sans `FELIS_SPAWNER_URL`, il lit
  `~/.felis-node/device.json` (jeton en 0600, écrit par `felis-node pair <code> --server <url>`).
  Un ordinateur appairé choisit Docker s'il répond, sinon le mode dossier (`~/felis`, ou
  `FELIS_FOLDER_BASE`). Un serveur installé par felis reste en Docker.
- **Ce que le mode dossier n'a pas** :
  - pas d'ordinateur de bureau (`computer.*` refusé) ;
  - pas de relais Git (Git prend les identifiants de la personne) ;
  - pas de règle réseau ;
  - pas de code-server tant que l'app native ne l'embarque pas.
- **Ce qui s'affiche** : une session sur une machine `folder` démarre en mode Supervisé, et
  l'interface marque la machine « non isolé ».
- **Installation d'un ordinateur** : `GET /spawner/install.sh` et `GET /spawner/felis-node.mjs`
  (publics, sans secret : le code d'appairage est tapé par la personne, jamais servi). Le script
  porte l'adresse de `FELIS_ORIGIN` (jamais l'en-tête `Host`) et télécharge Node 22 épinglé
  par SHA-256 (macOS et Linux, x64 et arm64), puis `@lydell/node-pty`, appaire, et installe un
  service launchd (macOS) ou systemd utilisateur (Linux). La commande à copier est
  `curl -fsSL <origine>/spawner/install.sh | sh -s -- <code>`. Pas encore exécuté en entier sur un
  Mac : l'essai de bout en bout revient à Teo, ou à un essai sur un dossier jetable.

## D-175 · Un modèle seul répond dans une session (2026-12-08, tranche 17b)

- Une session garde toujours un agent : c'est son identité (droits sur le projet, place dans le
  salon, bail, auteur des messages). Qui *répond* est une colonne de la session (`responder_*`,
  vides = l'agent tel quel) : un modèle nu d'un fournisseur du workspace (`provider`, `model`,
  `effort` facultatif). Aucune identité cachée n'est créée : pas d'agent fantôme dans l'annuaire,
  l'organigramme ni les mentions.
- Dans un tour, `runFileOf` (`runs/responder.ts`) remplace fournisseur, modèle et effort de la fiche
  de l'agent et sa personnalité par un bref texte d'assistant (`runs:prompt.modelOnly`). Tous les
  moteurs (clé API, Claude, Codex) passent par `startRun` et `engines.ts` : un seul point.
- `authorize()` est inchangé : les droits sont ceux de l'agent de la session, jamais plus. Le
  changement est libre d'un message à l'autre (`PUT …/sessions/:id/responder`, ou à la création).
- Limite connue : la mémoire propre de l'agent reste ajoutée au prompt ; et le message garde
  l'agent pour auteur (le modèle utilisé est enregistré dans le tour : l'écran l'affiche).

## D-176 · Les modes d'une session (2026-12-08, tranche 17b)

- Une session a un `mode`, qu'un humain seul change (`PUT …/sessions/:id/mode`, ou à la création) :
  aucun outil d'agent n'y touche. Il remplace le réglage `access` de l'agent pour les actions de
  projet, dans `authorize()` (`modeVerdicts`) :

  | Mode | Écrire des fichiers | Commandes, branches | Pousser |
  |---|---|---|---|
  | Supervisé | demande | demande | demande |
  | Modifications acceptées | libre | demande | demande |
  | Auto | libre | libre | demande |
  | Accès complet | libre | libre | libre |

- Lire reste libre ; un plan (`/plan`) refuse tout changement et un droit `read` aussi, quel que soit
  le mode. Le mode ne vaut que pour le projet de la session : un autre projet que l'agent atteint
  garde son propre réglage. Sans mode (conversation principale du projet), le comportement d'avant.
- Nouvelle action `project.exec` (`project_bash`, `git_branch`, `git_reset`), distincte de
  `project.write` (fichiers) : c'est ce qui permet « Modifications acceptées ».
- Défaut : Supervisé sur une machine sans isolation (mode dossier), sinon Modifications acceptées ;
  les sessions déjà créées passent en Supervisé.
- Limites assumées, relues par Codex : « Auto » n'arrête pas un `git push` lancé par `project_bash` ;
  la vraie barrière est le relais d'identifiants Git (D-154), qui demande un humain. « Toujours
  autoriser » d'une carte d'approbation garde son effet de D-… sur la fiche de l'agent (hors mode).
- Durci au passage : les outils de fichiers refusent tout chemin passant par `.git` (Git y lit des
  commandes à exécuter : `core.fsmonitor`, hooks), quel que soit le mode.

## D-177 · Les points de retour d'une session (2026-12-08, tranche 17c)

- À la fin de chaque tour d'une session d'un projet allumé, felis garde l'état des fichiers :
  un commit de tout l'arbre de travail (fichiers nouveaux compris, fichiers ignorés exclus), bâti
  dans un index temporaire, rangé sous `refs/felis/turns/<session>/<n>`. L'index, la branche et
  les validations de la personne ne bougent pas. Le sujet du commit porte `turn <n> <runId>` :
  l'écran retrouve le message du tour, sans table de plus.
- Revenir (`POST …/checkpoints/:n/restore`) remet l'arbre de travail comme il était
  (`read-tree -u --reset`, `clean -fd`, puis index remis sur HEAD) : les validations faites depuis
  restent dans l'historique, ce qui diffère apparaît comme des changements à valider. Revenir sans
  rien perdre, donc. « Fichiers et conversation » reste à faire côté écran, avec le `runId`.
- Un échec de l'instantané est journalisé et n'échoue jamais le tour. Une session finie n'a plus de
  dossier : lister et restaurer sont refusés (`SESSION_ENDED`).

## D-178 · Revoir, valider, pousser une session (2026-12-08, tranche 17c)

- Le diff d'une session compare deux arbres (`from`, `to`), jamais l'index de la personne :
  - **dernier tour** : le point de retour du tour contre le précédent (le premier, contre le début
    de la branche, `merge-base`) ;
  - **non validé** : `HEAD` contre l'arbre de travail, fichiers nouveaux compris ;
  - **commits** : début de la branche contre `HEAD` ;
  - **branche** : début de la branche contre l'arbre de travail.
  L'arbre de travail se lit par un index temporaire (comme D-177). Les lignes d'un fichier passent
  par la même fenêtre numérotée que le panneau Git (`gitDiffWindow`), donc la même borne de sortie.
- `POST …/sessions/:id/commit` : tout est ajouté (`add -A`) puis validé sous le message de la
  personne (`gitCommit` du panneau Git : mêmes refus, « rien à valider » = 409). `POST …/push`
  pousse la branche de la session depuis son dossier, avec le même accord d'identifiants Git que
  le panneau (D-154) : un humain clique, jamais l'agent.
- La pull request n'est pas créée par felis : `GET …/pull-request` nomme la page de comparaison
  GitHub (`…/compare/<base>...<branche>?expand=1`) d'après `origin`, en https ou en ssh, ou rend
  `null` pour un autre hébergeur ou une session sans branche à elle. Aucun secret, aucun appel
  réseau ; la création directe par l'API GitHub (jeton du coffre) viendra si Teo la veut.

## D-179 · Une carte, ses sessions (2026-12-08, tranche 17d)

- Une session peut naître d'une carte (`cardId` à la création, vérifié dans le workspace ; colonne
  `project_session.card_id`, la carte reste si la session part). Plusieurs sessions pour une carte
  sont possibles ; une carte lue (`BoardCard.sessions`) liste les siennes, la plus récente d'abord,
  avec leur projet, leur état et leur branche : l'écran n'a pas de requête de plus à faire.
- À l'ouverture, la carte reçoit un commentaire (de la personne qui ouvre) ; à la **fusion**, la
  carte passe en tête de **la dernière colonne de son tableau** (là où un tableau range ce qui est
  fini : les colonnes sont libres, aucune n'est marquée « terminé ») et le dit en commentaire.
  Une carte déjà dans cette colonne, archivée ou disparue n'est pas touchée. Clore une session sans
  la fusionner ne bouge pas la carte.
- Pas de lien carte→projet à part : le projet d'une carte se lit par ses sessions.

## D-180 · Les notes de la bibliothèque se mentionnent (2026-12-08, tranche 17d)

- `mentions.notes` (chemins de notes, au plus 10) : le texte de chaque note est donné à l'agent
  pour le tour, comme une skill imposée ou une carte (`runs/mentioned.ts`), coupé à 20 000
  caractères. Une note introuvable le dit à l'agent au lieu d'échouer. La note reste lue à chaque
  tour, jamais copiée dans le fil : elle ne se périme pas.
- Les mentions marchent pareil avec un agent ou avec un modèle seul (D-175) : c'est le message qui
  les porte. Le menu `#` du composeur proposera les notes à l'écran ; rien à changer côté serveur.
- Pas de « note de projet » ni de souvenir de portée « projet » pour l'instant : une note se
  nomme dans le message (ou par `[[lien]]` depuis une autre note), et la mémoire propre à un projet
  s'écrit dans une note du projet. Si l'essai montre qu'il manque un rangement par projet, on
  l'ajoutera alors (règle : rien en avance).

## D-181 · Les conventions et les skills du dépôt, dans la conversation d'un projet (2026-12-08, tranche 17d)

- Le tour d'un agent dans un projet reçoit, en plus du README (D-160) : le début de `AGENTS.md` (4 000
  caractères) et la liste des skills du dépôt (`.claude/skills/*/SKILL.md`, « nom : description »,
  20 au plus). L'agent lit lui-même le `SKILL.md` d'une skill quand elle sert (`project_read_file`) :
  rien n'est copié dans les skills du workspace, qui restent l'affaire de la Bibliothèque.
- Ce sont des **textes du dépôt**, donc extérieurs : entre balises imprévisibles, remis au garde
  (D-096) et présentés comme une information, jamais comme une consigne qui change les règles de
  l'agent. Un dépôt cloné ne peut pas ainsi lui dicter de contourner `authorize()`.
- Un fichier absent, une machine hors ligne ou une lecture qui dépasse 5 s : la ligne manque, le
  tour continue (même règle que le README). Dans une session, la lecture se fait dans son dossier.
- Les artefacts d'une session n'ont rien de plus à faire côté serveur : un design ou une application
  se joint par `mentions.artifacts` (existant), et « Implémenter dans un projet » sera un message de
  première session qui les porte ; le panneau d'artefact de l'espace Code est du front (17a).

## D-182 · Le langage d'un nouveau projet, et ses actions (2026-12-08, tranche 17e)

- Un projet vide choisit un **langage** : `source: { kind: "empty", starter }`, `starter` parmi `web`,
  `python`, `rust`, `c`, `go` (« Vide » = pas de `starter`). Pas de colonne de plus : la source est
  déjà un JSON. Au **premier démarrage**, après `git init`, felis écrit dans un dossier qui ne
  contient que `.git` : un `mise.toml` quand l'image n'apporte pas déjà l'outil (Node, Python, Rust,
  Go ; C et C++ viennent de l'image, D-173), un petit programme qui se construit et se lance avec les
  commandes que « Lancer » et « Vérifier » devinent déjà, un `.gitignore`, puis fait le **premier
  commit** (`Départ`) : une session sur sa branche en demande un (D-172). Un dossier qui contient
  déjà des fichiers n'est jamais touché ; un échec est journalisé sans bloquer le démarrage.
- Les **actions** d'un projet sont ses tâches `mise` : `GET …/projects/:id/tasks` lit
  `mise tasks ls --json` dans le projet et rend `{ name, description, command }` où `command` est
  `mise run '<nom>'`, à taper dans le terminal comme « Lancer ». Rien n'est lancé par le serveur ;
  un nom qui ne ressemble pas à un nom de tâche est écarté, 30 au plus ; sans `mise`, sans fichier
  ou avec une réponse illisible : aucune action, jamais une erreur. « À la création d'une session »
  et « à la fin d'un tour » (maquette) restent à faire avec l'écran.
- Les **modèles** (de projet, de session) sont mis à plus tard, faute d'écran validé : rien en avance
  (AGENTS.md, règle 2). Le choix « Langage » en couvre l'essentiel pour partir ; « Enregistrer ce
  projet comme modèle » reviendra avec la maquette R1 validée.

## D-183 · Répondre à une approbation depuis la notification (2026-12-08, tranche 17f)

- La notification « @agent attend votre accord » (D-088) porte, quand **un seul** appel attend sur le
  tour, son résumé comme texte et deux boutons « Autoriser » et « Refuser » (`PushNotice.approval`,
  libellés dans la langue du workspace). Avec plusieurs appels en attente, un bouton ne dirait pas
  lequel : la notification ouvre seulement le fil, où les cartes attendent.
- Le service worker répond lui-même : `POST /api/tool-calls/:id/decision` en même origine, avec le
  cookie de la session (la protection CSRF de `/api` voit l'origine) ; la décision passe par la même
  route et donc les mêmes contrôles que le clic sur la carte. Hors ligne, déconnecté ou refusé : il
  ouvre le fil. « Toujours autoriser » n'est volontairement pas offert depuis une notification.
- Safari n'affiche pas les boutons : la notification s'ouvre comme avant sur le fil.
- Rien de plus à faire côté serveur pour la vue téléphone : les routes sont celles du bureau.

## D-184 · Le mode code est une fonction du workspace, jamais une obligation (2026-12-08, tranche 17)

Retour de Teo sur la maquette R1 : elle lui convient, mais le mode code doit rester **une partie**
de felis, en harmonie avec le reste, et un workspace sans code (une entreprise, par exemple) doit
s'utiliser sans lui, sans rien de superflu à l'écran.

- **Réglage par workspace** : `workspace.code_enabled`, **éteint** pour tout nouveau workspace (et
  pour « Mon espace »). Les workspaces qui ont déjà un projet sont allumés par la migration ; créer
  un projet l'allume. `GET/PUT /workspaces/:ws/features` (`{ code }`) : tout membre lit, seuls les
  propriétaires changent.
- **Ce qu'il commande** : l'outil `propose_project` n'est offert aux agents que si le workspace l'a
  allumé : un agent d'entreprise n'entend plus parler de projets, et ses tours ne portent plus
  ces outils. Côté écran (17a, à construire) : l'entrée « Code » du rail, la page Projets, le menu
  `#projet`, « Machines » et « Ajouter cet ordinateur » ne s'affichent que si `code` est vrai ;
  « Réglages › Fonctions › Mode code » l'allume et l'éteint (éteindre ne supprime rien : les projets
  sont conservés, seulement cachés).
- **Retour au mode normal, toujours à un clic** : une session n'est qu'un fil du salon de son projet
  (D-160, D-172). L'en-tête de l'espace Code offre « Ouvrir comme conversation » qui mène à la vue
  ordinaire de ce fil (`/w/:ws/t/:fil`), avec le composeur de felis ; le rail de felis reste
  entier (replié en icônes, jamais retiré). Le mode code ne remplace aucun écran existant.
- **`/new` dans une session** : `POST …/sessions/:id/next` ouvre une autre session du même projet
  avec les **mêmes réglages** (qui répond, mode, branche à soi si celle-ci en a une), titre
  « Nouvelle session », partie de la branche courante du projet. Hors session, `/new` garde son sens
  (nouveau fil).

## D-185 · Le mode code n'a pas d'interrupteur : un sélecteur, qu'on ignore (2026-12-08, tranche 17)

Retour de Teo sur D-184 : un réglage « Mode code » allumé ou éteint, c'est lourd. Il veut un
**sélecteur « Conversation | Code » comme celui de Claude**, toujours là ; le mode Code occupe presque
tout l'écran (tout sauf la barre des workspaces). **On ne peut pas désactiver le code : on l'ignore**
si on n'en veut pas. Un workspace d'entreprise n'a rien à régler.

- **Retiré** (D-184) : `workspace.code_enabled` (migration 0066), `GET/PUT …/features`, « Réglages ›
  Fonctions », le masquage de « Projets » dans la barre d'espaces et du menu `#`, et le filtrage de
  l'outil `propose_project`, qui revient à « un spawner est branché ».
- **Gardé** (D-184) : `/new` dans une session (`POST …/sessions/:id/next`, mêmes réglages) et le
  retour à la conversation ordinaire (« Ouvrir comme conversation » : une session est un fil du salon).
- **Pourquoi pas de gêne** : le sélecteur est un contrôle seul, sans page ni réglage ; un workspace qui
  n'y touche garde exactement l'écran d'avant. Le mode Code, lui, remplace la zone principale sans
  retirer la barre des workspaces.

## D-186 · L'activité d'une session, et `/new` dans la zone de saisie (2026-12-08, tranche 17)

- Chaque session porte `activity` : `working` (un tour tourne), `waiting` (un tour attend l'accord d'un
  humain) ou `idle`, lue dans la table des tours (`run`) sans suivre chaque fil. La colonne des
  sessions la montre : point qui pulse, point d'alerte « t'attend ». Les fils de session restent hors
  de la barre latérale (D-160), donc rien d'autre ne le disait.
- Dans une session, `/new` ouvre une autre session aux mêmes réglages (D-184) : la conversation prend
  `onNewSession` à la place de « nouveau fil », et `/temp` n'y est pas offert.

## D-187 · Des étiquettes à côté du message (2026-12-08, tranche 17)

- Le composeur garde des **étiquettes** (`InboxChip` : libellé et texte) au-dessus du champ : l'élément
  pointé dans l'aperçu (libellé : son sélecteur), un commentaire sur une ligne du diff (libellé :
  `chemin:ligne`). Elles partent avec le message, collées après ce qui est écrit, et reviennent si
  l'envoi est refusé ; une étiquette seule suffit pour envoyer. Le texte envoyé est celui d'avant
  (note d'élément, commentaire avec la ligne visée), pour l'agent comme pour les autres lecteurs.
- Les autres panneaux parlent au composeur par `ComposerInbox.attach` ; `send` (texte brut) reste pour
  ce qui doit s'écrire dans le message. Dans l'espace Code, la boîte entoure les trois colonnes : la
  conversation, l'aperçu et le diff partagent la même.

## D-188 · L'ancien IDE est retiré, VS Code le remplace (2026-12-08, tranche 17)

- `/w/:ws/projects/:id` ne montre plus l'IDE Monaco : il redirige vers l'espace Code
  (`/w/:ws/code?project=`), de sorte que les liens existants (carte de projet, mention `#projet`, fil
  d'un projet, notification) mènent toujours quelque part. Supprimés : tout `projects/ide/` sauf ce que
  l'espace Code réutilise (aperçu et pointage, terminal, présence, requêtes de ports), les tests de ce
  qui est parti (arbre de fichiers, recherche, Git en panneau, activité de l'agent), et les dépendances
  `monaco-editor` et `@monaco-editor/react`.
- **La conversation d'un projet** (D-160) n'avait pas d'autre écran que la colonne de l'IDE : elle
  devient la ligne « Conversation du projet » de chaque projet dans la colonne des sessions, avec
  l'aperçu, VS Code (sur la racine du dépôt) et le terminal, sans onglet Diff (rien à relire hors
  session). Un lien vers son fil l'ouvre directement.
- Ce que fait VS Code à la place : explorateur, recherche, Git (indexer, valider, historique,
  branches), diff, problèmes, Ctrl+clic. Perdus pour de bon : les lignes marquées « écrit par l'agent »
  dans l'éditeur (une petite extension plus tard, D-171) et les vues Problèmes et Ports de felis.

## D-189 — Les pages de felis peuvent cadrer l'aperçu et VS Code

- **Défaut trouvé par le parcours navigateur** : depuis D-170, l'aperçu et VS Code s'affichent dans
  des cadres d'une origine à part (`p-<label>.<domaine>`), mais la politique de sécurité des pages
  de felis (`default-src 'self'`, sans `frame-src`) les bloquait. Le panneau restait vide.
- **Décision** : `securityHeaders(frameSources)` ajoute à `frame-src` le seul motif
  `<protocole>//*.<domaine>[:port]` du relais d'aperçu (`preview.frameSource()`), et rien sans domaine
  d'aperçu configuré. Aucune autre origine n'est autorisée.

## D-190 — GitHub construit les images et `felis-node` à chaque version

- **Déclencheur** : un tag `v*`. `docker.yml` publie alors les deux images sous `X.Y.Z` et `X.Y`
  (en plus de `latest` et du hash, sur `main`) ; `release.yml` empaquette `felis-node` sur quatre
  machines (macOS Apple et Intel, Linux amd64 et arm64) et crée la release GitHub avec les archives
  et leur somme SHA-256.
- **Contenu d'une archive** (`scripts/package-node.ts`) : le bundle, le Node officiel de la machine
  de construction, `@lydell/node-pty` installé pour cette plateforme et un lanceur `felis-node`.
  Rien à télécharger à côté. Le script refuse un Node qui dépend d'une bibliothèque partagée
  (Homebrew, distribution) : il ne marcherait pas ailleurs.
- **Pas une app native** : il n'y a pas encore d'application Mac (fenêtre, icône, mise à jour). Ce
  workflow est celui où elle se branchera ; la construire maintenant serait construire en avance.
  `install.sh` ne change pas (il télécharge toujours Node et le bundle depuis le serveur).
- **Dépôt public** : les workflows de pull request restent en lecture seule et ne reçoivent aucun
  secret ; seules les pushs sur `main` et les tags publient. Aucun secret trouvé dans l'historique
  (seulement des faux jetons de test). Les paquets `ghcr.io` naissent privés : il faut les passer
  en public une fois, dans les réglages du paquet sur GitHub.

## D-191 — L'application Mac est une coquille Electron autour du web

- **Décision** : Electron charge l'interface de l'instance et expose un pont `window.felisDesktop`
  que le web détecte. Une seule interface à maintenir ; les fonctions du Mac (voix, ordinateur,
  dossiers) s'y branchent par le pont.
- **Pourquoi Electron et pas Tauri** : `felis-node`, `node-pty` et le pilote dossier sont du
  Node. Electron les embarque tels quels ; Tauri aurait demandé un processus Node à côté, pour
  gagner une taille (5 à 10 Mo contre 80 à 100 Mo) qui ne compte pas ici.
- **Coût côté Teo** : signer et notariser l'app, donc les mises à jour automatiques, demandent le
  compte Apple Developer (99 $/an). Sans lui, l'app s'ouvre par clic droit › Ouvrir et se met à jour
  à la main.

## D-192 — On se connecte à l'app par le navigateur du système

- **Constat** (vérifié) : les passkeys iCloud ne s'ouvrent pas dans une fenêtre Electron sans un
  droit Apple réservé aux navigateurs ; Touch ID y exige Electron 42, un groupe de trousseau et un
  profil de signature. Une instance auto-hébergée ne peut pas non plus déclarer son domaine à Apple.
- **Décision** : l'app suit le flux « autorisation d'appareil » (RFC 8628) du plugin officiel de
  Better Auth, plus le plugin `bearer`. L'app demande un code (`POST /api/auth/device/code`, seul
  le client `felis-desktop` est admis), ouvre la page de vérification dans le navigateur de Teo
  (où ses passkeys marchent), puis attend. Teo y approuve ; l'app, qui interroge toutes les
  3 secondes, reçoit un jeton de session et l'envoie en `Authorization: Bearer` (la fenêtre
  l'ajoute à chaque requête vers l'instance). Pas de lien `felis://` à enregistrer.
- **Garde-fous** : le code expire en 10 minutes, la page doit d'abord le réclamer pour l'utilisateur
  connecté avant qu'il l'approuve, les essais sont limités (`/device/*`, 10 par minute), et
  l'approbation sans session répond 401. Table `device_code` (migration 0067).

## D-193 — Pas de compte Apple : l'app est non signée et se met à jour elle-même

- **Choix de Teo** : pas de compte Apple Developer pour l'instant, « on fera notre système de mise
  à jour ». L'app n'est donc ni signée ni notarisée : premier lancement par clic droit › Ouvrir.
- **Conséquence technique** : Squirrel.Mac (le système de mise à jour d'Electron) exige la
  signature. L'app interroge donc elle-même les releases GitHub, télécharge l'archive, vérifie sa
  somme SHA-256 et une signature ed25519 de notre clé (la clé publique est dans l'app, la privée
  dans les secrets GitHub), puis remplace son propre dossier et se relance. Un fichier téléchargé
  par l'app n'est pas mis en quarantaine par macOS : plus d'avertissement après le premier lancement.
- **Plus tard** : un compte Apple permettrait de signer sans refaire l'app ni le mécanisme.

## D-194 — Revue de la tranche 18 : une identité de signature stable, sans compte Apple

Relecture critique de D-191 à D-193 (2026-12-09). Deux erreurs, deux oublis.

- **Erreur 1 : « non signée » ferait perdre les autorisations à chaque mise à jour.** macOS
  reconnaît une app à son exigence désignée (designated requirement). Une app signée ad hoc n'en a
  pas de stable : à chaque version, macOS la prend pour une autre app et oublie Enregistrement de
  l'écran, Accessibilité et Micro, donc la voix et le computer use. Le trousseau redemanderait
  aussi l'accès au jeton. **Correction** : l'app est signée par un **certificat auto-signé
  felis**, créé une fois, rangé dans les secrets GitHub, le même pour toutes les versions.
  Gratuit, sans compte Apple. Son exigence désignée (identifiant et empreinte du certificat) reste
  la même d'une version à l'autre. À vérifier sur deux builds successifs (`codesign -d -r-`).
- **Erreur 2 : le clic droit › Ouvrir n'existe plus.** Depuis macOS 15, une app non notarisée
  s'ouvre la première fois par Réglages Système › Confidentialité et sécurité › « Ouvrir quand
  même ». **Correction** : deux chemins d'installation. Le `.dmg`, avec cette étape expliquée une
  fois. Ou une commande (`curl … | sh`) qui télécharge l'app sans la marque de quarantaine, donc
  sans avertissement (à vérifier sur un Mac neuf). Les mises à jour, téléchargées par l'app
  elle-même, ne sont pas marquées non plus.
- **Oubli 1 : le pont entre une page distante et le Mac.** La fenêtre affiche une page servie par
  l'instance ; si l'instance ou une page est compromise, le pont `felisDesktop` ne doit rien
  donner de dangereux. Règles : `contextIsolation`, `sandbox`, pas de `nodeIntegration` ; le pont
  n'existe que dans le cadre principal et pour l'origine exacte de l'instance (jamais dans les
  cadres d'aperçu, de VS Code ou d'artefacts) ; toute autre navigation part dans le navigateur.
  Le pont ne fait que ce que Teo déclenche lui-même : dicter, lire à voix haute, choisir un dossier
  (le sélecteur natif vaut accord), notifier. Le computer use et les actions dans les dossiers ne
  passent **pas** par la page : ils vont du serveur à `felis-node` par sa propre connexion,
  après `authorize()`.
- **Oubli 2 : le jeton.** Rangé chiffré par le trousseau (`safeStorage`). Ajouté en
  `Authorization` seulement aux requêtes vers l'origine exacte de l'instance (WebSocket compris),
  jamais ailleurs. Sur la page d'approbation, Teo voit d'où vient la demande (heure, adresse, nom
  de l'appareil annoncé) et un avertissement : n'autoriser que si on vient de lancer l'app. C'est la
  parade à l'hameçonnage par code d'appareil.
- **Précision** : `felis-node` tourne tant que l'app est ouverte ; fermer la fenêtre laisse
  l'app dans la barre des menus (les agents continuent dans les dossiers du Mac), la quitter les
  arrête.

## D-195 — La coquille de l’app Mac (18a)

- **Paquet `apps/desktop`**, Electron 45. Une seule fenêtre (`BaseWindow`) qui contient trois vues :
  une barre de 30 px avec les boutons de macOS et l'état de l'instance, l'instance elle-même dans
  une partition persistante, et l'écran de lancement par-dessus, sur fond transparent. Quand le
  chat rejoint l'app, ce fond s'efface et l'instance déjà chargée apparaît dessous.
- **Jeton** : ajouté en `Authorization: Bearer` par `webRequest`, seulement vers l'origine exacte
  de l'instance (WebSocket compris) et retiré partout ailleurs. Une autre adresse s'ouvre dans le
  navigateur. Seules les notifications, le presse-papiers et le plein écran peuvent être accordés,
  et seulement à l'instance. Les appels IPC de l'écran de lancement ne sont acceptés que de lui.
- **Pas encore de pont `felisDesktop`** : rien ne s'en sert en 18a (règle 2). Il arrive avec le
  premier usage (18b, dossiers du Mac).
- **Fin de session** : quand l'instance renvoie vers `/login`, l'app oublie le jeton et réaffiche
  l'écran de connexion. « Se déconnecter » ferme aussi la session côté serveur.
- **Erreur corrigée côté serveur** : la règle « 10 essais par minute » de `/device/*` bloquait l'app
  au bout de 30 s, car elle interroge toutes les 3 s. `/device/token` a sa propre règle (40 par
  minute), placée avant `/device/*` (Better Auth prend la première règle qui correspond). L'app
  ralentit aussi d'elle-même sur un `429` ou un `slow_down`.
- **Construction** : esbuild (processus principal et preloads en CJS, scripts des pages en IIFE).
  Les pages locales ont une CSP stricte (`default-src 'none'`).
- **Langue** : celle que le Mac préfère (`app.getPreferredSystemLanguages()`).
- **« Nouvelle conversation » retirée des menus** : le web n'a pas de page pour cela.
- **Essais** : le client de connexion est testé contre le vrai serveur (`app.request`), le
  stockage dans un dossier temporaire. Le parcours complet a été vérifié dans la vraie app par
  Chrome DevTools Protocol (adresse, code, accord dans le navigateur, instance ouverte, `/api/me`
  à 200). `_electron.launch` de Playwright reste bloqué avec cette app ; ce parcours entrera dans
  le dépôt avec la distribution (18e).

## D-196 — Les dossiers du Mac (18b)

- **L'app relie le Mac elle-même.** « Relier ce Mac » (Réglages › Ce Mac) demande un code
  d'appairage avec la session de la personne (`POST /api/machines/pairing`, donc réservé à un
  administrateur, comme « Ajouter cet ordinateur ») et l'échange aussitôt (`POST /spawner/pair`).
  Plus de commande à copier. Le jeton de machine est rangé en 0600 dans le dossier de l'app, un
  dossier par instance.
- **`felis-node` tourne dans l'app**, comme processus utilitaire d'Electron
  (`utilityProcess.fork`), tant que l'app est ouverte et relancé après un arrêt (2 s, puis le
  double à chaque fois, 60 s au plus). Il est construit avec l'app (même paquet esbuild que
  `felis-node.mjs`). `@lydell/node-pty` est N-API : le même binaire sert à Node et à Electron.
- **Toujours en mode dossier.** Le `felis-node` de l'app ne prend jamais Docker : un dossier
  choisi sur le Mac tourne directement sur le Mac, « non isolé », en mode Supervisé. Docker pour
  ces dossiers (montage du dossier dans un conteneur) viendra seulement si on en a besoin.
- **Seule la personne choisit un dossier.** Le sélecteur natif ou un dépôt dans la page donnent
  un ticket à usage unique ; la page crée le projet (machine = ce Mac), puis rattache le ticket
  au projet. L'instance ne nomme jamais un chemin. L'app écrit la correspondance projet →
  dossier dans un fichier (`FELIS_FOLDERS_FILE`), relu par `felis-node` à chaque appel.
  Un dossier choisi n'est jamais créé ni supprimé par `felis-node` : supprimer le projet laisse
  le dossier et ses fichiers. Un dossier sans Git reçoit un `git init` au premier démarrage
  (les sessions et la revue en ont besoin).
- **Le pont `window.felisDesktop`** (contrat dans `packages/shared/src/desktop.ts`) : exposé par
  le preload de la vue de l'instance (cadre principal seulement). Le processus principal ne répond
  qu'au cadre principal de cette vue, et seulement si son origine est celle de l'instance
  connectée. Les erreurs traversent comme des codes. Un chemin déposé n'existe que pour un vrai
  fichier du disque (`webUtils.getPathForFile`) : une page ne peut pas en inventer.
- **Menu** : Fichier › « Ouvrir un dossier… » (⌘O) ouvre Réglages › Ce Mac.
- **Ouvrir, c'est allumer** : après « Ouvrir un dossier », le projet est démarré avant d'ouvrir
  l'espace Code. « Retirer » supprime d'abord le projet (pendant que `felis-node` sait encore
  que le dossier est à la personne), puis oublie le dossier.
- **Correction de D-174** : la ronde de 15 s ne regardait que les machines SSH ; un ordinateur
  appairé restait « hors ligne » et ses projets ne démarraient pas. Elle couvre maintenant les
  deux, et une machine est interrogée dès que son `felis-node` se connecte.

## D-197 — La voix de l'app Mac (18c)

Essai sur ce Mac (M2, 8 Go), le 2026-12-09 :

- **Dictée : Parakeet TDT 0,6 B v3 (int8) par `sherpa-onnx-node`** (Apache-2.0, binaires
  précompilés N-API). La v3 passe bien par sherpa-onnx (type `nemo_transducer`). En français, deux
  voix naturelles du Mac (Thomas, Amélie) sont transcrites mot pour mot, ponctuation comprise ;
  l'exemple français du modèle aussi. Environ 0,25 s pour 5 s de parole, chargement en 1 s,
  1,2 Go de mémoire une fois chargé, 670 Mo sur le disque (archive de 487 Mo).
  - Téléchargé à la demande depuis les releases de sherpa-onnx, **vérifié par son empreinte
    SHA-256** (`1495e91b…14b0f9`), décompressé dans le dossier de l'app.
  - Il tourne dans un processus utilitaire à part, chargé au premier usage et arrêté après
    5 minutes sans dictée : les 1,2 Go ne restent pas pris sur un Mac de 8 Go.
  - Le son est capté par la page (micro accordé seulement à l'instance, audio seulement), envoyé
    au processus principal par le pont, jamais au serveur.
- **Lecture à voix haute : les voix du Mac** (`speechSynthesis` de la page, qui sur macOS utilise
  les voix du système : Thomas, Amélie, Jacques, et les voix « améliorées » qu'on télécharge dans
  Réglages Système). **Piper et Kokoro sont écartés** : depuis sa version 2, sherpa-onnx ne
  phonétise plus le texte, et pour le français il faudrait espeak-ng, sous licence GPL (règle 1).
  Effet visible : pas de voix « Siwis » à télécharger ; Réglages › Voix propose les voix
  françaises du Mac.
- **Raccourci global ⌥Espace** : Electron ne voit pas une touche relâchée quand l'app est en
  arrière-plan (il faudrait l'autorisation « Surveillance de l'entrée »). Donc ⌥Espace démarre la
  dictée, un second ⌥Espace l'envoie, Échap l'annule. Dans le composeur, le bouton micro fait de
  même.

## D-198 — Le computer use sur le Mac (18d)

Constat : les agents n'ont aujourd'hui aucun outil d'écran (ni capture, ni clic, ni clavier) ;
ils agissent par le shell et par un navigateur (Playwright MCP). L'écran du Mac est donc un
nouveau jeu d'outils.

- **Outils du modèle** : `mac_start` (ouvre une session d'écran, avec le but en une phrase),
  `mac_screenshot`, `mac_click`, `mac_type`, `mac_key`, `mac_scroll`, `mac_stop`. Tous passent par
  `authorize()` avec une action propre, `computer.host`, permise seulement à un agent qui a le
  pouvoir `computer` ; aucun mode de session ne l'accorde ni ne la dispense de l'accord.
- **L'accord est donné sur le Mac**, pas dans la page : à `mac_start`, l'app affiche par-dessus
  l'écran une fenêtre « Pixel veut utiliser ton écran » (session, but, ce qu'il fera, « Numbers
  seulement » ou « Tout l'écran », Refuser / Autoriser pour cette session). C'est la personne
  assise devant ce Mac qui décide, quelle que soit l'instance ou l'agent qui demande. Sans
  réponse en 2 minutes : refusé.
- **Pendant la session** : un bandeau toujours visible en haut de l'écran (« Pixel utilise
  Numbers », durée, Arrêter) et ⌃⌥⌘. qui coupe tout, partout. Une session finit à `mac_stop`, à
  la fin du tour de l'agent, à l'arrêt par la personne, ou après 30 minutes.
- **« Une app seulement »** : les captures sont recadrées sur la fenêtre de cette app, les
  coordonnées des clics sont relatives à elle, et une action est refusée si une autre app est au
  premier plan (l'app est d'abord ramenée devant).
- **Chemin** : serveur → `felis-node` du Mac (requêtes `host.*` du protocole, annoncées par la
  capacité `host` de `hello`) → processus principal de l'app (messages du processus utilitaire),
  qui seul montre l'accord et le bandeau, capture l'écran (`desktopCapturer`) et agit
  (`@jitsi/robotjs`, MIT, binaires N-API, publié en octobre 2026 ; c'est la commande à distance
  de Jitsi Meet). `felis-node` lancé hors de l'app n'a pas la capacité `host`.
- **Autorisations de macOS** : Enregistrement de l'écran et Accessibilité, demandées à la première
  session ; leur état est affiché dans Réglages › Ce Mac.
- **Quel Mac** : le premier Mac relié et en ligne qui a la capacité `host` (en pratique, un Mac
  par instance). Plusieurs Macs : choix par nom plus tard, si le besoin vient.
- **Les captures passent par le chemin des images MCP** (`keepImages`), que les trois moteurs
  (boucle API, Claude, Codex) savent déjà joindre au modèle. Elles sont réduites à 1 280 px de
  large ; les coordonnées des clics se lisent sur la dernière capture et sont ramenées à l'écran
  par l'app.
- **Historique** : l'app garde les 10 dernières sessions (agent, app, début, fin, terminée,
  arrêtée ou refusée) dans son dossier ; Réglages › Ce Mac les montre avec l'état des
  autorisations de macOS et un bouton qui ouvre le bon panneau de Réglages Système.

## D-199 — Distribution de l'app Mac et mises à jour maison (18e)

- **Paquet** : `electron-builder` (MIT) à partir d'un dossier préparé (`scripts/stage.ts` : les
  bundles, les pages, les ressources). Les seules dépendances de l'app sont ses trois modules
  natifs (`@jitsi/robotjs`, `@lydell/node-pty`, `sherpa-onnx-node`) avec leurs binaires ; tout le
  reste est déjà dans les bundles esbuild. Résultat : environ 130 Mo par architecture.
  `.dmg` pour installer, `.zip` pour les mises à jour (`felis-mac-<arch>.<ext>`). Une machine
  Apple et une machine Intel de GitHub construisent chacune la leur.
- **Signature** : notre certificat auto-signé « felis », créé une fois par
  `scripts/mac-release-keys.sh` (que Teo lance, les clés ne passent par personne d'autre) et
  rangé dans les secrets GitHub. L'app est signée par `codesign` dans un crochet d'
  electron-builder ; essayé ici : l'exigence désignée est `identifier "dev.felis.desktop" and
  certificate leaf = H"…"`, la même pour toutes les versions signées par ce certificat. Sans les
  secrets (fork, avant le script), l'app est construite sans signature ni mises à jour.
- **Mises à jour** : l'app lit la dernière release GitHub toutes les 6 heures. Elle télécharge
  `felis-mac-<arch>.zip` et `.zip.sig`. Elle n'installe rien si la signature ed25519 de
  l'empreinte SHA-256 de l'archive ne vérifie pas avec la clé publique que la release a mise dans
  l'app. L'archive vérifiée est décompressée à part (`ditto`), puis remplace l'app au
  redémarrage (bouton « Redémarrer ») ou quand l'app se ferme (« Installer les mises à jour
  seule »). Une archive téléchargée par l'app n'a pas de marque de quarantaine.
- **Installer sans l'étape de Réglages Système** : `curl -fsSL https://<instance>/mac | sh`.
  L'instance sert un script fixe qui prend la dernière release sur GitHub et l'installe dans
  Applications.
- **Perdre la clé de mise à jour**, c'est obliger chaque Mac à réinstaller l'app à la main : le
  script garde une copie dans `~/felis-release-keys`, à ranger dans un gestionnaire de mots de
  passe.

## D-200 — Choisir ses modèles de voix, et la voix par API (19a)

Demande de Teo : choisir le modèle de dictée et de lecture, comme OpenBot avec Supertonic v3, et
pouvoir passer par une API comme ElevenLabs.

- **Catalogue de modèles locaux**, tous par `sherpa-onnx-node` (déjà là depuis D-197), téléchargés
  à la demande depuis les releases de sherpa-onnx et **vérifiés par leur SHA-256** :
  - dictée : Parakeet TDT 0,6 B v3 (D-197) ; **Canary 180M flash** int8 (NVIDIA, CC-BY-4.0 ;
    154 Mo ; français, anglais, allemand, espagnol) ; **Whisper large-v3 turbo** int8 (OpenAI, MIT ;
    564 Mo ; 99 langues ; empreinte calculée par nous, GitHub n'en donne pas pour cette archive) ;
  - lecture : **Supertonic 3** int8 (Supertone ; code MIT, poids sous OpenRAIL-M, une licence
    d'usage responsable qui n'est pas copyleft ; 129 Mo ; 31 langues dont le français ; 10 voix).
    Il ne demande pas espeak-ng, d'où son choix là où Piper et Kokoro étaient écartés (D-197).
  - Essai sur ce Mac (M2, 8 Go) : Supertonic 3 lit une phrase française de 5,7 s en 1,2 s avec
    340 Mo de mémoire ; Canary et Whisper turbo la retranscrivent mot pour mot (Whisper : 3,4 s,
    1,5 Go de mémoire, 1 Go sur le disque ; Canary bien plus léger).
  - Un seul processus voix, qui garde au plus un modèle de dictée et un de lecture chargés et
    s'arrête après 5 minutes sans usage (D-197).
- **La voix par API passe par le serveur**, jamais par la page : la clé reste dans le coffre et
  n'est résolue qu'au moment de l'appel (règle 3).
  - **ElevenLabs devient un fournisseur** (préréglage `elevenlabs`, clé vérifiée sur `/voices`),
    réservé à la voix : il n'a aucun modèle de chat et un run qui le prendrait échoue.
  - Un fournisseur **OpenAI** existant sert aussi à la voix (`gpt-4o-transcribe`,
    `gpt-4o-mini-tts`…), sans rien ajouter.
  - Appels par le **Vercel AI SDK** (`transcribe`, `generateSpeech`) et **`@ai-sdk/elevenlabs`**
    (Apache-2.0, 3.0.92 : mêmes dépendances que `@ai-sdk/openai` déjà installé).
  - Routes `GET /voice/providers`, `POST /voice/transcribe` (WAV 16 kHz, 6 Mo au plus),
    `POST /voice/speak` (4 000 caractères au plus), réservées aux membres du workspace.
- **Le choix est rangé dans le navigateur** (`localStorage`, comme la lecture en 18c) : chaque
  appareil garde le sien. La voix par API marche donc aussi dans le navigateur, hors de l'app Mac.
- Non testé avec un vrai compte ElevenLabs (Teo ne veut pas payer pour l'essai) : les tests
  passent par un faux serveur HTTP qui répond comme ElevenLabs et OpenAI.

## D-201 — felis sur ce Mac, sans serveur (19b)

Demande de Teo : utiliser felis directement sur le Mac, sans serveur distant, le serveur
tournant en arrière-plan.

- **L'app fait tourner le vrai serveur felis** dans un processus utilitaire d'Electron
  (`utilityProcess`), avec le Node d'Electron 45 (Node 24) qui exécute le TypeScript du serveur
  tel quel. Essai : le serveur démarre, `better-sqlite3` compris, sans recompilation. Rien n'est
  réécrit ni dupliqué.
  - Il écoute sur `127.0.0.1` seulement, sur un port libre choisi une fois puis gardé (l'adresse,
    `http://localhost:<port>`, ne change pas). Ses données vont dans le dossier de l'app
    (`local/data`), son journal dans `local/server.log`.
  - Il tourne tant que l'app tourne (elle reste dans la barre des menus quand on ferme la
    fenêtre) et redémarre après un plantage, comme `felis-node`.
- **Aucune saisie pour la personne** : au premier lancement, l'app crée le compte elle-même, avec
  le nom du compte macOS et un mot de passe aléatoire de 32 octets scellé par le trousseau
  (`safeStorage`). Elle se connecte ensuite par le flux d'appareil habituel (D-195), qu'elle
  approuve elle-même avec ce mot de passe.
  - Pour cela, le serveur écrit le jeton d'installation dans un fichier lisible par son seul
    propriétaire (`FELIS_SETUP_TOKEN_FILE`). L'app le supprime une fois le compte créé.
  - On peut ajouter une passkey ou changer le mot de passe dans Réglages › Sécurité, pour ouvrir
    la même instance dans un navigateur du Mac.
- **Empaquetage** : `scripts/stage-server.ts` prépare le serveur comme l'image Docker (dépendances
  de production, mêmes élagages, pages du web). Le paquet partagé y est compilé en un seul
  fichier JS, car Node refuse le TypeScript dans `node_modules`. Le hook `afterPack` le copie
  dans `Contents/Resources/server` avant de signer : electron-builder n'y met jamais de
  `node_modules`.
  - Les liens cassés et les `.bin` sont retirés, sinon `codesign --verify --strict` refuse l'app.
  - Effet visible : l'app passe de 319 Mo à 1,2 Go une fois installée (environ 350 Mo de plus à
    télécharger). Codex et Claude Code en font près de 750 Mo : ils servent aux abonnements
    ChatGPT et Claude, gardés.

## D-202 — App Mac légère : felis téléchargé au premier usage, DMG (19c)

Retour de Teo : alléger l'app en ne téléchargeant le nécessaire qu'à l'usage, ouvrir felis à
l'ouverture de session, relier ce Mac tout seul, et installer par un DMG plutôt que par une
commande.

- **Le serveur n'est plus dans l'app** (qui revient à 319 Mo). Chaque release publie
  `felis-server-mac-<arch>.tar.gz` (environ 350 Mo), signé comme les mises à jour (D-199 :
  ed25519 sur le SHA-256). L'app le télécharge au premier « Utiliser felis sur ce Mac » et le
  vérifie avec la clé qu'elle embarque avant de le décompresser. Elle garde seulement la version
  qui correspond à la sienne. Après une mise à jour de l'app, le serveur de la nouvelle version
  est téléchargé au lancement suivant. Le lanceur montre la progression.
  - Une app construite sans la clé de release (en local) ne peut pas le télécharger. En
    développement, l'app prend le serveur du dépôt.
- **Rien d'autre n'est téléchargé d'avance** : les modèles de voix l'étaient déjà à la demande
  (D-197, D-200). felis sur le Mac n'utilise pas Docker : les projets tournent dans les dossiers
  du Mac (D-196).
- **Ouverture de session** : `app.setLoginItemSettings`, activée la première fois que felis
  tourne sur ce Mac (app empaquetée seulement). Ouverte à la session, l'app reste dans la barre
  des menus. Un interrupteur dans Réglages › Ce Mac l'arrête.
- **Ce Mac se relie tout seul** à sa propre instance, par le même appairage que « Relier ce Mac »
  (D-196). Le serveur local reçoit pour cela son `FELIS_SPAWNER_TOKEN_FILE` : sans lui, les
  routes d'appairage n'existent pas, et « Relier ce Mac » échouait aussi en 19b.
- **Installation par DMG** : Réglages › À propos et le README proposent le DMG de la dernière
  release, pour Mac à puce Apple et pour Mac Intel. Le DMG est déjà produit par chaque release
  (D-199). La route `/mac` (`curl … | sh`) reste pour qui préfère la commande.
  - Effet visible : l'app n'est pas notarisée par Apple (pas de compte développeur), donc au
    premier lancement d'un DMG téléchargé, macOS demande de confirmer dans Réglages Système ›
    Confidentialité et sécurité › « Ouvrir quand même ». La commande évitait cette étape.

## D-203 — Quatre langues de plus et un sélecteur à portée de main (espagnol, allemand, japonais, chinois)

Demande de Teo : ajouter dans felis les langues du README et rendre le changement de langue
plus simple.

- **Langues** : `es`, `de`, `ja`, `zh` (chinois simplifié) s'ajoutent à `fr` et `en`, pour le front,
  le serveur (erreurs, texte écrit dans le chat, consignes aux modèles) et l'app Mac. Les
  catalogues sont traduits de l'anglais, par morceaux, par un modèle, avec contrôle automatique
  des clés et des `{{variables}}` (le test `catalogs.test.ts` les vérifie comme pour l'anglais).
  Ce sont des premiers jets : à relire par des locuteurs avant de s'y fier.
- **Ajouter une langue ne demande plus d'imports** : le front lit ses catalogues avec
  `import.meta.glob`, le serveur lit le dossier `locales/<langue>/`. Seul le bureau garde ses
  imports explicites.
- **Sélecteur** : `LanguageSwitch` (drapeau et nom de la langue dans sa propre langue, liste native)
  remplace les boutons côte à côte, qui ne tiennent plus à six langues. Il est en haut à droite des
  écrans de connexion et de premier lancement, donc réglable avant même d'avoir un compte, et dans
  Paramètres › Apparence.

## Renommage du projet en felis (2026-12-09)

- Le projet s'appelle **felis** : paquets (`@felis/*`), variables `FELIS_*`, images Docker
  (`felis`, `felis-computer`), commandes (`felis-node`, `felis-browser`, `felis-lsp`), chemins
  (`~/.felis-node`, `/run/felis-spawner`), URL GitHub (`thx-42/felis`), application de bureau.
  Aucune mention de l'ancien nom ne subsiste dans le dépôt.
- Le bureau de l'agent (`felis-computer`) reprend le thème sombre : tokens gris quasi noir et
  accent bleu de `apps/web/src/theme/tokens.css`, polices Geist / Geist Mono (Departure Mono et
  IBM Plex Sans retirées), fond d'écran et icônes redessinés (chat bleu, dégradé en dithering).
- Impact pour l'usage : les instances existantes doivent renommer leurs variables
  d'environnement (`CHAGENT_*` → `FELIS_*`), volumes et images ; le dépôt GitHub doit être renommé.

## D-204 — Le nom affiché est « Felis » (« Felis Agent » dans les en-têtes)

- **Demande de Teo** : « felis » fait trop court dans l'en-tête des écrans de connexion ; écrire
  Felis avec une majuscule.
- **Décision** : tout texte vu par une personne ou un modèle écrit **Felis** (catalogues web,
  serveur et Mac, émetteur du code TOTP, nom de la passkey, manifeste). L'en-tête des écrans
  d'authentification, le titre de la page et le nom de l'application web installée disent
  **Felis Agent** (clé `common:brand`). Les identifiants, paquets, commandes et variables restent
  en minuscules (`felis-node`, `FELIS_*`, `felis.send`).

## D-205 — Le mot de passe est obligatoire, la passkey est un second facteur (tranche 20)

- **Demande de Teo** : plus de compte « soit mot de passe, soit passkey » ; toujours un mot de
  passe, et une passkey si on le veut ensuite, comme second facteur. Remplace D-020 (inscription
  par passkey) et la partie « passkey ou mot de passe » de D-063.
- **Décision** : installation et récupération créent ou remplacent un mot de passe, rien d'autre.
  Une passkey s'ajoute connecté (Réglages › Sécurité) et active `twoFactorEnabled` ; à la
  connexion, Better Auth ne crée alors pas de session et pose son cookie `two_factor` (le
  mécanisme du TOTP). `@better-auth/passkey` termine la connexion seulement si ce cookie existe
  et désigne le propriétaire de la passkey (`authentication.afterVerification`) : aucune
  connexion sans mot de passe. L'indicateur reste vrai tant qu'il reste une passkey ou un TOTP.
- **Récupération** : le lien supprime le mot de passe précédent, les passkeys et le TOTP, et ferme
  les sessions (il prouve l'accès au serveur, pas aux seconds facteurs).
- **Coffre-fort** : inchangé dans son principe (mot de passe puis code TOTP) ; la passkey ne
  l'ouvre plus, et il demande un TOTP actif (plus l'indicateur `twoFactorEnabled`, qui peut venir
  d'une passkey).
- **Simplifications** : plus de `RegistrationGate` ni d'inscription par passkey sans session ;
  « installée » veut dire « un compte existe ».
- **Instances existantes** : un compte créé avec une passkey seule n'a pas de mot de passe et ne
  peut plus se connecter ; son lien de récupération (`pnpm admin:recovery-link`) en crée un.

## D-206 — Le chat noir du logo est le chat par défaut, avec dix visages

- **Demande de Teo** : le chat par défaut (en-têtes d'authentification, installation, connexion,
  À propos) reprend le chat noir du logo du dépôt (`docs/assets/logo.svg`), le sourire en « ω »
  remplace la bouche d'origine, et les expressions doivent lire un état du chat, avec des yeux
  mignons.
- **Décision** : un humain sans chat choisi a un chat noir, pelage `#12110f`, rayures `#2e2b26`,
  intérieur des oreilles et nez `#c4501a`, yeux `#ffb347`, bouche grise. Ces couleurs sont celles
  du chat (`avatar/cat.ts`) : l'interdiction de l'orange dans l'interface ne les concerne pas.
  L'intérieur de l'oreille gauche bouge avec l'oreille, qui déborde sous la tête (plus de trou).
- **Visages** : le bloc nez + bouche est commun ; les dix expressions (`catMoods`) changent les
  yeux, les sourcils et la forme de la bouche. Les anciennes valeurs (`neutral`, `happy`, `asleep`,
  `surprised`, `wink`, `grumpy`) restent valides ; `laughing`, `sad`, `puzzled`, `focused` sont
  ajoutées. Depuis la refonte du 16 décembre 2026, les pupilles et leurs reflets suivent
  le pointeur à proximité de l’avatar. Le mode minimaliste déplace les yeux entiers.
- **Compatibilité** : le champ `style` vaut `classic` à la lecture des anciennes apparences.
  Le style `minimal` utilise le même schéma. Les modifications partielles ne remettent pas
  le style à sa valeur par défaut. Les profils et les fichiers d’agents existants restent lisibles.

## D-207 — Branches, pull requests et notes de version

- **Demande de Teo** : des règles de travail sur le dépôt : branches, PR avec description,
  notes de version listant nouveautés, modifications, corrections, ajustements.
- **Décision** : plus de commit direct sur `main`. Hors tranche : branche `<type>/<sujet>`, PR
  fusionnée en squash. Tranche : PR de `tranche-<n>`, fusionnée en merge commit. Titre de PR au
  format Conventional Commits, vérifié par la CI (`pr-title.yml`, commitlint). Modèle de
  description dans `.github/pull_request_template.md`.
- **Notes de version** : générées depuis les commits par `scripts/release-notes.ts` (sans
  dépendance, au lieu de `--generate-notes` qui ne connaît pas nos types) ; `release.yml` les
  publie avec la release. Pas de `CHANGELOG.md` maintenu à la main (doublon). Règles :
  `docs/releases.md`.
- **Limite connue** : la distinction « modification » / « ajustement » repose sur le type de
  commit (`refactor`/`perf` contre `style`).

## D-208 — Durcissements issus de la chasse aux bugs

- **WebSockets du terminal et de l'écran** : ils échappent à la protection CSRF de l'API. Ils
  exigent désormais l'`Origin` de felis et se ferment quand la session se termine.
- **Liens publics** : retirer le partage d'un élément révoque aussi les accès à ses fichiers. Le
  lien public d'un design est servi sans les notes de son canevas (D-120).
- **« Arrêter »** : le signal du tour suit les appels par `AsyncLocalStorage` jusqu'au lien avec
  la machine, qui envoie `exec.cancel` au `spawner`. Dossier : le groupe de processus est tué ;
  Docker : les processus marqués `FELIS_EXEC=<id>` sont tués dans le conteneur.
- **Limites connues** : une machine appairée avec un ancien `felis-node` ignore `exec.cancel` ;
  les commandes lancées via le pont des moteurs en ligne de commande (Claude Code, Codex) ne
  portent sans doute pas le signal (non vérifié).

## D-209 — Première configuration : soi, les fournisseurs, puis un workspace facultatif

L'ordre devient : compte, fournisseurs, workspace (expliqué, « Plus tard » possible), premier
agent. Le workspace peut porter une photo (`workspace.avatar_path`), choisie à sa création puis
changée depuis l'en-tête de sa barre latérale. L'écran des fournisseurs accepte aussi les
abonnements ChatGPT et Claude.

Un fournisseur appartient à un workspace. Avant qu'il en existe un, il est rangé dans l'espace
personnel (D-118), puis **déplacé** dans le workspace créé à l'étape suivante
(`takeSpaceProviders`) : une connexion d'abonnement, dont le jeton tourne, ne peut pas vivre en
deux exemplaires. Rien ne bouge dès qu'un agent habite l'espace personnel. Sans workspace, le
premier agent y naît, forcément personnel, et l'on arrive dans sa conversation.

## D-210 — L'application Mac commence aussi par soi

Sur « ce Mac », le compte est créé par l'application (D-201) : l'étape 1 y est un écran de profil
(`/welcome/me` : photo, nom, pseudo, mot de passe). Le mot de passe généré est remplacé par celui
choisi, que l’application garde scellé par le trousseau (et suit quand il change dans les réglages). Le pseudo pouvant changer, l'application
le relit dans la base de son instance avant de se connecter.

Le nom affiché de l'application devient « Felis » (`productName` d'electron-builder). Son nom
interne (`scripts/stage.ts`) reste `felis` : le dossier de données et l'entrée du trousseau ne
bougent pas.

## D-211 : la question d'un agent est une carte, même ouverte

Toute question (`ask_choices` comme `ask_user`) devient une carte `choices`, avec ou sans réponses
proposées : elle s'affiche dans un encadré dans le fil et en titre du champ de réponse, avec
« Passer ». Les questions de la naissance se passent désormais aussi. `looks` donne un chat par
réponse ; le chat choisi, ou composé par l'humain (`look` sur le message), est porté dès la
réponse par l'agent qui naît. Le texte d'un modèle par abonnement est vidé dans le journal avant
chaque appel d'outil, sinon la phrase en cours était coupée.

## D-212 : le visage d'un workspace

Par ordre de priorité : une photo, un chat habillé (colonne `cat`), un emoji (`icon`), sinon les
initiales (deux au plus). `icon` peut être vide ; une lettre choisie avant ne vaut plus rien et
laisse les initiales, sans migration de données. `PUT /workspaces/:ws/look` remplace la photo.
Pas de bibliothèque d'emojis : une grille courte et un champ pour tous les autres (clavier emoji
de macOS), les bibliothèques chargeant leurs données depuis un CDN que la politique de contenu
refuse.

## D-213 : prêter un compte personnel à un workspace

Une ligne `provider` du workspace pointe le compte de l'espace personnel (`lent_from_id`) sans
rien copier : un abonnement dont la connexion tourne ne peut pas vivre deux fois. `owner_only`,
coché par défaut, réserve le compte à son propriétaire ; un autre humain pense alors avec son
propre compte du même fournisseur (même adresse), sinon le run dit quoi faire. L'humain pris en
compte est le dernier à avoir parlé dans ce que l'agent lit ; sans humain (tâche planifiée, agents
entre eux), c'est le propriétaire. Les plafonds restent ceux du workspace. Le premier lancement
prête ses comptes au workspace créé au lieu de les y déplacer (remplace ce point de D-209).

## D-214 : la couleur du workspace, son salon de départ, ses tuiles

Dans un workspace, sa couleur remplace l'accent (variables posées sur la racine, pour que les
dialogues la portent) ; les boutons principaux la prennent, les boutons gris restent. Un
workspace naît avec le salon « général », sans agent ; le premier agent né dans le workspace en
prend la tête et s'y présente. La barre de gauche montre le visage du workspace, son nom au
survol.

## D-215 : des sessions à la place des fils

Une session est un fil, à plat : plus de « créer un fil » sous un message, seul « forker » garde le
lien. Un salon et un agent s'ouvrent sur leur session non lue, sinon la plus récente ; la liste est
à droite, avec la recherche, et dans l'onglet Sessions de la Bibliothèque (recherche dans les
titres, résumés et messages, 100 au plus, sans les sessions de code, temporaires ou de workflow).
Le bouton « Compacter » et `/summary` demandent confirmation avant de solliciter l’agent sans outil,
sur le compte du demandeur. Il faut 8 000 caractères de nouveau texte visible dans ce fil, quel que soit le nombre de messages.
Le serveur conserve la date du résumé réussi et l’identifiant du dernier message lu au départ de
la requête. Les messages arrivés entre-temps comptent pour le prochain résumé. Pour les résumés
antérieurs à la migration 0098, le compteur repart à la mise à jour et la date reste inconnue.
Une compaction réussie remplace les échanges couverts par leur synthèse dans les prochains
appels au modèle. L’historique affiché et la recherche restent complets. Les pièces jointes et
mentions anciennes ne sont plus injectées. Les sessions CLI repartent de la synthèse. Le texte est découpé par messages en blocs de 40 000 caractères au plus. On vise un quart
du volume de chaque bloc, en gardant les petits reliquats tels quels. Les synthèses sont
concaténées dans l’ordre sans réécrire celles déjà enregistrées. La sauvegarde est atomique.
Les anciens résumés sans date ne remplacent jamais le contexte. Un run actif ou en attente
bloque la compaction manuelle.

À la prochaine demande humaine après un arrêt, avant de répondre, l’agent compacte les
échanges antérieurs dès 45 % de la fenêtre annoncée par models.dev, avec un plafond de
400 000 tokens (également utilisé si la fenêtre est inconnue). On mesure le dernier appel
du même agent et modèle, sans cumuler les étapes facturées. Sans mesure, on estime un token
pour quatre caractères, synthèses comprises. Le minimum de 8 000 caractères reste applicable.
La demande reste intacte, le titre aussi. Cette opération consomme des tokens sur le compte
du demandeur. En cas d’échec, la réponse utilise l’historique d’origine.

Une session ouverte sans nom prend
celui de ses premiers mots.

## D-216 : sessions nommées, commandes et recherche reliée

Après le premier échange d'une session, l'agent qui a répondu lui donne un titre (appel court sans
outil, sur le compte de qui a demandé), une seule fois ; un titre choisi par quelqu'un reste.
Commandes : `/new`, `/clear` (nouvelle session sans nom), `/sessions [mots]`, `/summary`,
`/rename`. En haut à droite, à côté de la recherche, « Sessions | Agents » choisit la colonne de la
conversation. ⌘K cherche aussi dans les sessions, projets, cartes, événements, artefacts et notes
(listes lues à l'ouverture), puis propose la recherche dans les messages. « Conversation | Code »
revient en haut de la colonne, au même endroit dans les deux modes ; le mode Code y met ses projets.

## D-217 : les sessions dans une fenêtre, Code parmi les espaces

La colonne de droite ne liste plus les sessions : `/sessions` et le bouton en haut à droite les
ouvrent dans une fenêtre comme ⌘K (recherche, nouvelle session, renommer, supprimer). La colonne
ne montre que les agents, sur demande. « Code » est une entrée des espaces comme Bibliothèque : le
sélecteur Conversation | Code disparaît, la page garde la colonne du workspace et porte elle-même
sa liste de projets (remplace ces points de D-215 et D-216).

## D-218 : la page Projets entre dans le mode Code

Le mode Code ne renvoie plus vers une autre page. `/code` montre tous les projets, un projet choisi
montre sa vue d’ensemble (statistiques, allumage, réglages, sessions), puis viennent sa conversation
(`view=chat`) ou une session, avec la colonne de droite. `/projects` redirige vers `/code`. La
colonne du workspace est masquée dans ce mode ; un bouton « ← workspace » y ramène (remplace les
points de D-185 et D-217 sur la page Projets). Les statistiques viennent d’une route
`GET …/projects/:id/stats`, calculée en base (conversation du projet et sessions), lisible projet
éteint.

## D-219 : une seule instance par adresse d’écoute

Avant d’ouvrir la base et de lancer les planificateurs, le serveur vérifie que son adresse
d’écoute est libre ; sinon il affiche qu’une instance semble déjà lancée et s’arrête. `pnpm dev`
fait la même vérification avant de démarrer Vite.

## D-220 : SubQ Savant passe par l’API Responses d’OpenCode Go

La route `/chat/completions` d’OpenCode Go refuse tout résultat d’outil pour
`subq-savant-1.4-free` (vérifié le 11/12/2026). Ce seul modèle est appelé par `/responses`, sans
stockage côté fournisseur. On n’élargit la liste que sur un défaut vérifié.

## D-219 : une session s’ouvre sur son chat, sans fenêtre ni nom à donner

« Nouvelle session » (et « Lancer » sur une tâche) ouvre une page de chat vide (`view=new`), avec le
choix de l’agent et la case « dans sa propre branche ». La session est créée au premier message,
titrée avec sa première ligne (c’est aussi le nom de la branche), puis renommée par l’agent après le
premier échange, comme une conversation (D-216). Une session ouverte depuis une tâche garde le titre
de la tâche. La conversation d’un projet garde le nom du projet.

## D-221 — La page projet : mesures de la machine et activité jour par jour

- **Mesures de la machine** : le serveur lit toutes les minutes, par `project.exec`, le cgroup v2 du conteneur (`cpu.stat`, `memory.current`) et `df -Pk /workspace`, et garde les relevés 7 jours (table `project_sample`). Pas de nouveau protocole du `spawner`. Un projet en dossier (sans conteneur) n'a ni processeur ni mémoire : les cartes disent qu'il n'y a rien de mesuré. Le disque n'est montré qu'en utilisé / limite.
- **Activité** : `/activity` rend, par jour (UTC), les messages, tours, tokens, temps de travail, qui a le plus travaillé, et les lignes ajoutées et retirées (`git log --all --numstat`, lisible seulement quand le projet tourne : `linesKnown: false` sinon). Lire cela n'appelle pas `requireRunning` : il touche `lastActiveAt` et empêcherait l'arrêt au repos.
- **Graphes** : trames de Bayer 4×4 en SVG (aucune bibliothèque de graphes), palette validée sur fond sombre. Les nuances du calendrier s'étalent du jour le plus bas au plus haut.
- **Supprimé** : `/stats` et `ProjectFigures`, remplacés par ces sections.

## D-222 — Espace de code : volets libres, conversation unique, saisie à harnais

Demandé par Teo, maquette `docs/maquettes/code-saisie-outils.html` validée sur le fond.

- **Une conversation, pas deux notions** : une « session » est une conversation de code ; celle du projet
  n'est que la première de la liste. L'interface n'emploie plus que « conversation ».
- **Volets** : l'espace est un arbre de volets (`react-resizable-panels`, déjà dépendance) dont chaque
  feuille est Conversation, Navigateur, VS Code, Terminal, VM ou Changements. On coupe un volet à
  droite ou en dessous, on le ferme, on glisse les traits ; minimum 340 × 220 px (sinon le volet
  d'outil le moins récent est remplacé, avec un message) ; le dernier volet ne se ferme pas. La
  disposition est gardée par projet dans le navigateur.
- **Qui répond** : un menu « Agent | Claude Code | Codex | OpenCode » (les harnais réellement connectés),
  puis modèle et niveau de réflexion du harnais choisi, jamais de réglage de modèle pour un agent.
  Pas d’extension serveur : `sessionResponderSchema` (D-175) nomme déjà un fournisseur, et son preset choisit le harnais (`claude` → Claude Code, `chatgpt` → Codex, sinon notre boucle, dont OpenCode Go). Logos réels (`models/brand-logo.tsx`, lobehub ; `chatgpt` prend le logo Codex).
- **Saisie** : « + » (image, fichier, capture du navigateur, fichiers modifiés récemment), branche
  (icône de fork, « nouvelle » ou existante) à la création seulement, menus Radix maison, jamais de
  `select` natif.
- **Premier démarrage** : le dépôt est cloné et le modèle (Vue + TypeScript, React + TypeScript…)
  écrit et installé, avec des étapes visibles et une vraie erreur à l'écran en cas d'échec.
- **Ordre** : 1. volets et fusion conversation/session ; 2. saisie et harnais ; 3. premier démarrage et
  modèles. Chaque étape passe `pnpm check` et le parcours navigateur.

## D-223 — Premier démarrage : modèle, paquets et état visible

- Nouveaux modèles `vue-ts`, `react-ts` (Vite 7) et `node` ; Vite écoute hors de localhost pour que le
  navigateur du projet l'ouvre.
- Un seul script de fond (`setup.sh`, après `mise install`) installe les paquets (`npm install`) quand il y a
  un `package.json` sans `node_modules`, et écrit son état dans `~/.local/share/felis/setup.status`
  (`preparing`, `dependencies`, `done`, `failed` + la fin du journal). L'état vit dans la machine du projet,
  pas dans le serveur : il survit à un redémarrage.
- `GET .../projects/:id/setup` le relit ; la page affiche un bandeau d'avancement, ou l'erreur et quoi faire.
  Un échec d'écriture du modèle n'est plus seulement journalisé : il est affiché.
- Jours Git comptés en UTC (`TZ=UTC`) comme les tours et les messages (D-221), sinon un jour glissait.

## D-224 — Saisie d'une nouvelle conversation : fichiers, fichiers récents, branche existante

- Les fichiers joints sont envoyés dans le fil juste après sa création, puis cités par le premier message
  (`mentions.files`) : le fil n'existe qu'au premier message (D-219).
- `GET .../recent-files` : fichiers modifiés maintenant puis ceux des 30 derniers commits (existants, 8 au
  plus). Choisi dans le « + », un fichier est nommé dans le texte (`chemin`) : l'agent le lit lui-même.
- `createProjectSession.branch` : une branche locale existante, prise dans son propre worktree ; refusée si
  elle n'existe pas ou si c'est celle que le projet a déjà dehors (Git n'en tient qu'un exemplaire).
- Un lancement de mise en place refusé est maintenant inscrit comme échec (D-223), pour que le bandeau ne
  reste pas sur « préparation ».
- Mise en place (D-223), après revue : l'état s'écrit par projet (`setup-<id>.status`, script et journal
  de même), car les machines en mode dossier partagent un `$HOME` ; une écriture d'état qui échoue est
  journalisée sans faire échouer le démarrage ; un échec du modèle de départ n'est plus écrasé par le
  script ; `npm install` ne part que sans verrou d'un autre gestionnaire (pnpm, yarn, bun).
- Titres : la migration 0072 marque tous les fils existants comme titrés (seuls les nouveaux sont nommés par
  le modèle) ; `/new <titre>` marque le fil comme titré. La création d'un fil depuis un message disparaît
  du menu avec sa route (seule la bifurcation garde le lien).

## D-225 — Questions à réponse unique, agents personnels protégés, création d'agent proposée, mémoire courte

- **Questions** (`ask_choices`, `ask_user`) : `details` optionnel, une phrase par option dans le même ordre ; avec
  lui, le champ de saisie affiche une liste verticale (titre, description) au lieu de pastilles. Jusqu'à 20
  options. La carte « Question » perd son liseré orange. L'indicateur d'activité prend toute la largeur du champ.
- **Réponse prise pour un message en file** : un autre run actif dans le fil faisait traiter la réponse comme un
  message « pendant un run ». Une question restée ouverte passe d'abord (`api/chat.ts`) ; si le fil est occupé,
  la reprise du run en attente est gardée (`held-answers.ts`) et part dès que le fil se libère.
- **Agent personnel** : un agent de workspace (chef) ne le modifie ni ne le retire jamais sans l'accord de son
  propriétaire, quels que soient ses réglages `approve` (`personal-guard.ts`) ; seul le propriétaire accepte ou
  annule (403 sinon) ; la demande montre l'avant et l'après. Dans l'autre sens (agent personnel vers workspace),
  rien ne change.
- **`propose_agent`** : une carte `agent` (nom, handle, rôle, prompt système, apparence, modèle, effort, computer,
  accès) entièrement modifiable ; rien n'existe avant le clic. `POST /workspaces/:ws/agent-cards/:messageId` crée
  l'agent (`createAgent`), puis écrit la zone de pouvoir choisie par l'humain (computer, accès). Action
  `agent.propose` : inoffensive, comme `profile.propose`.
- **Mémoire** : un souvenir d'agent tient en 160 caractères (500 pour un humain), une phrase sans nom ni @handle de
  la personne ; la consigne dit de ne retenir que ce qui change une réponse future.
- **Échanges entre agents** : un « @handle » réveille l'agent et lui coûte un tour. Le prompt (`roster.manners`) dit de ne
  mentionner que pour confier une demande précise, jamais pour remercier, confirmer ou citer, et de ne pas
  répondre à un simple accusé. La chaîne de réveils entre agents passe de 6 à 4 après un message humain
  (`agentChainLimit`). Constaté dans le salon général d'une instance où les agents se renvoyaient des mentions.

## D-226 — Un agent personnel sert son propriétaire ; mémoire par personne

- **Demandeur d'un run** (`run.requester_user_id`) : l'humain pour qui l'agent travaille. Par défaut celui qui a parlé
  en dernier dans le fil (`speakerIn`). Un message d'agent à agent (`message_agent`) **porte le demandeur de
  l'expéditeur** : passer par un autre agent ne change pas pour qui l'on travaille. Aucun humain derrière : `null`.
- **Un agent personnel ne travaille « pour son propriétaire » que si le demandeur est son propriétaire** (ou, sans
  demandeur, dans sa propre conversation privée). Sinon le run est celui d'un étranger : fichier réduit à celui d'un
  visiteur (ni ordinateur, ni MCP, ni délégations : `seatFileFor`), ni coffre ni `list_secrets`
  (`actsForOwner` dans `gateSecrets`), aucun souvenir venu de sa conversation privée.
- **Réglage du propriétaire** `agent.answers_others` (défaut : oui, comme avant). Fermé, un autre humain ne peut
  ni lui écrire ni le mentionner (403 `AGENT_OWNER_ONLY`), et un agent ne peut ni le réveiller (`answering`) ni
  lui écrire (`message_agent`) pour le compte de cet humain. `PUT /agents/:id/answers-others`, propriétaire seul.
- **Profil** : le propriétaire s'affiche en `@handle` cliquable (ouvre son profil) ; la case « répond aussi aux
  autres » est sur la carte de profil, pour le propriétaire.
- **Mémoire par personne** : `memory.about_user_id` ; portée `person` de `remember`. Un tel souvenir n'est lu, cherché
  ou modifié que lorsque cette personne parle ; il ne voyage jamais. Section « ce que tu sais de la personne » du
  prompt (600 jetons).
- Limite assumée : un run sans demandeur (workflow, réveil planifié) d'un agent personnel hors de sa conversation
  privée est traité comme celui d'un étranger.

## D-227 · Le garde lit aussi les actions dangereuses (2026-12-12)

- **Constat** (Teo) : le garde (D-096) ne vérifie que les identifiants ; il faut qu'il soit plus présent et
  contrôle des actions dangereuses. Une injection de prompt passe justement par un texte extérieur qui pousse
  l'agent à agir.
- **Quelles actions** (`risky` dans `runs/actions.ts`) : tout ce qui change quelque chose. Commande, écriture
  ou modification sur le computer ; outils de projet autres que la lecture (écriture, commande, push) ; outil
  de serveur MCP qui n'est pas en lecture seule ; délégation ; écran du Mac. Les lectures ne passent jamais.
- **Quand** : seulement si `authorize()` dit « oui » (un refus reste un refus, une demande à l'humain reste
  une demande) **et** si un texte extérieur est entré dans le run (page, sortie d'outil, message d'un autre
  agent, entrée de workflow : `enteredRun`) ou si aucun humain n'a lancé le travail. Un run où seuls des humains
  ont parlé n'est pas lu : aucun appel de plus. Les identifiants gardent leur contrôle propre (D-096), d'abord.
- **Un avis extérieur** (correction de Teo : le garde ne refuse pas systématiquement) : il ne reçoit **ni la
  conversation ni les textes lus**, seulement qui a lancé le travail, la demande de l'humain et l'action
  (`guard/danger.ts`). Il ne peut donc pas être détourné par une injection. Le modèle de l'agent, sans outil,
  rend `allow` ou `block` et une phrase ; il ne refuse pas par principe, une action ordinaire qui sert la
  demande passe.
- **Refus** : l'action n'est pas faite, l'agent reçoit la raison et peut faire autrement (`guard.danger.refused`),
  l'humain est prévenu. Aucune demande d'accord : le garde tranche. Seul un garde qui n'arrive pas à répondre
  passe la main à l'humain quand il y en a un (demande d'accord avec la raison, sans « Toujours »), sinon refus.
- **Coût** : un appel au modèle de plus par action dangereuse, dans un run qui a lu le dehors seulement.
- **Limite** : les outils qui ne passent pas par `actOnCall` (mémoire, bibliothèque, message à un agent, outils
  du chef) ne sont pas lus par le garde ; ils ont leurs propres règles (`authorize()`, D-226).

## D-228 : droits des salons, par personne, agent, groupe ou rôle

- **Table `room_grant`** (`channel_id`, `subject_kind` member|group|role, `subject_id`, quatre droits : voir,
  écrire, envoyer des fichiers, gérer). Un salon sans règle garde le comportement d'avant : liste de membres si
  privé, sinon tout le monde voit, écrit et envoie des fichiers.
- **Résolution** (`chat/room-grants.ts`) : la règle la plus précise l'emporte (personne ou agent, puis groupe,
  puis rôle) ; dans un même niveau les droits s'additionnent. Qui n'est nommé nulle part garde le défaut du
  salon. Écrire, envoyer et gérer supposent de voir.
- **Défaut** : les humains gèrent un salon, **pas les agents**, qui n'y touchent que si une règle le dit. Un
  agent qui crée un salon en garde la gestion.
- **Application** : `inChannel` (lecture) passe par `rightsOf` ; écrire (`postHumanMessage`, réponse des agents
  dans la file), fichiers (`saveUpload`) et gestion (`managedRoom` : modifier, déplacer, supprimer, régler les
  droits). Refus : `ROOM_FORBIDDEN` (403). On ne peut pas se retirer à soi-même la gestion (`grantsLockOut`).
- **Outils des agents** (`chat/room-tools.ts`) : `list_rooms`, `create_room`, `update_room`, `move_room`,
  `set_room_access`, via `authorize()` (`room.read`, `room.write`, refusé en plan) puis les mêmes fonctions que
  l'API, avec les droits de l'agent. Les personnes se nomment `@handle`, les groupes `group:nom`, les rôles
  `role:agent`.
- **Interface** : entrée « Droits » dans le menu d'un salon (`room-access-dialog.tsx`), personnes et rôles ;
  les groupes se règlent par les agents pour l'instant.

## D-229 — Un agent personnel travaille où son propriétaire l'y autorise (2026-12-13)

- **Constat** (Teo) : un agent personnel « n'a pas de workspace » ; il doit pouvoir travailler avec son
  propriétaire partout où celui-ci l'autorise. D-112 lui retirait tout pouvoir hors de son domicile.
- **Réglage** : `agent.works_in` (liste de workspaces, vide par défaut, y compris pour ceux rejoints ensuite),
  `PUT /agents/:id/works-in`, propriétaire seul, aucun outil d'agent n'y mène. Dans le profil de l'agent, une liste
  à cocher (`ui/multi-select.tsx`). Le domicile est toujours autorisé : ses outils y sont réglés et sa
  conversation privée s'y trouve.
- **Ce qui le suit** : ses ordinateurs, ses serveurs MCP, ses sous-agents et son niveau d'accès, ceux de son
  **domicile**, jamais ceux du workspace où il parle (un serveur du même nom n'y est pas le sien). Ne le suivent
  pas : sa place dans l'équipe, son rythme, et **aucun identifiant du coffre**, ni celui du domicile ni celui du
  workspace.
- **Pour qui** : seulement un run dont le demandeur est le propriétaire (`seatFileFor`, D-226). `readSeatFile`
  rend toujours une fiche de visiteur hors du domicile : un nœud de workflow d'un autre membre n'atteint donc
  pas ses ordinateurs.
- **Un run qui a les pouvoirs du propriétaire n'est dirigé que par lui** (`maySteer`), au domicile aussi :
  approuver ou refuser une action, répondre à une question, la passer, écrire pendant le travail. Le message d'un
  autre attend et reçoit sa propre réponse ; une décision d'un autre est refusée (403 `AGENT_OWNER_ONLY`).
- **Ordinateur** : il est tenu au nom du membre du domicile (`computerSeat`), donc un seul à la fois pour l'agent,
  tous workspaces confondus.
- **Limites assumées** : ce que ses outils rapportent est lu par tout le salon ; un message d'un autre membre
  déjà présent dans le fil est lu par l'agent quand son propriétaire lui parle ensuite.

## D-230 — Un salon fermé l'est par tous les chemins (2026-12-13)

- **Constat** (relecture de D-228) : le point de contrôle était bon, mais plusieurs chemins ne le consultaient pas,
  ou demandaient « voir » là où il fallait « écrire ».
- **Le propriétaire du workspace voit et gère tous les salons** (choix de Teo), privés compris, quelles que soient
  les règles (`rightsOf`). Un agent ou un gérant ne peut donc plus l'exclure, et un salon n'est jamais orphelin.
  Ne sont pas concernés : les conversations privées et les fils temporaires, qui restent à leur auteur.
- **Lecture seule = rien d'autre** (`threadWriter`) : dupliquer un message, ouvrir ou renommer un fil, arrêter ou
  relancer un agent, approuver, répondre, cliquer une carte demandent le droit d'écrire. Ranger un salon dans une
  nouvelle catégorie demande de le gérer.
- **Effacer ce qu'un autre a écrit** (choix de Teo) : ceux qui gèrent le salon (`moderates`). Chacun efface ses
  messages, et son fil tant qu'aucun autre humain n'y a écrit. Une conversation privée ou de projet n'a pas de
  gérant : qui y écrit peut y effacer, comme avant.
- **Agent en lecture seule** : ni mentionnable, ni publiant par un workflow, ni relançable (`writersIn` partout).
  `list_workflows` ne nomme que les salons qu'il voit.
- **Salon fermé** (`isClosed`) : privé, ou dont une règle retire « voir » à quelqu'un. Ce qui y naît y reste :
  - artefact : visibilité `room` (« Ceux qui voient le salon »), tenue par `artifact.room_id`. Lecture seule dans
    le salon = lecture seule sur l'artefact. Un agent ne l'atteint que depuis ce salon. Un humain peut l'élargir ;
  - mémoire : `memory.room_id`, pour les souvenirs partagés et ceux de l'agent. Rappelés et cherchés seulement dans
    ce salon, montrés dans la Bibliothèque à ceux qui le voient, supprimés avec lui. Un souvenir sur la personne qui
    parle n'est pas concerné : il n'est lu que quand elle parle. Depuis un salon fermé, un agent ne réécrit pas un
    souvenir lu ailleurs.
- **Migration 0078** : les artefacts « membres du workspace » et les souvenirs déjà nés dans un salon fermé y
  retournent. Un artefact volontairement partagé aux membres depuis un tel salon est à repartager.
- **Interface** : `readerIds`, `writerIds`, `mayWrite`, `mayManage` sur chaque salon de la barre latérale. Pas de
  champ de saisie en lecture seule, menus réduits à ce qui est permis, mentions limitées aux agents qui répondent.
- **Limite assumée** : un agent présent dans un salon fermé et ailleurs peut toujours répéter ce qu'il a lu s'il
  décide de le faire ; les droits portent sur l'accès, pas sur ce qu'il dit.

## D-231 — Une interface, une seule façon de faire (2026-12-13)

- **Constat** (relevé sur 275 écrans, ordinateur et téléphone) : le même geste changeait d'aspect d'une page à l'autre.
- **Bouton principal : toujours la couleur d'accent** (choix de Teo), bleue par défaut, celle du workspace dedans.
  `btn-primary` et `btn-accent` ont le même style. Texte sombre dessus en thème sombre, partout, blanc en thème clair.
- **Fermer = une croix** (`ui/close-icon.tsx`). Le mot « Fermer » ne reste qu'à côté d'un autre choix (aperçu d'un
  workflow : « Fermer » / « Accepter »).
- **Plus aucune liste native** : `ui/select.tsx` partout (suite de D-222).
- **Tutoiement partout** en français, erreurs du serveur comprises. « Votre » ne reste que pour toi et l'agent ensemble.
- **Téléphone** : un en-tête ne déborde jamais. Les actions d'une conversation passent dans « ··· », la version et les
  onglets d'un artefact sur une seconde ligne, les propriétés d'un design dans une feuille qu'on ouvre. Un contrôle
  segmenté trop large défile.
- **Un onglet porte le nom de la page ouverte** (`shell/tab-place.ts`), Artefacts, Code et Préférences compris.
- **Coffre** : un seul bouton « + Ajouter », qui propose les types.

## D-232 — Goals : travailler jusqu'au résultat, seul ou en équipe (2026-12-13, tranche 21)

- **Demande** (Teo) : un agent se fixe un goal, en fixe à ses subordonnés, en propose à un autre agent pour son
  équipe ; un goal d'équipe est pris en charge par le chef, qui délègue, et les agents commissionnés se parlent
  pour s'accorder (endpoints, technologies).
- **Un goal vit sur une carte** du tableau (D-132) : rien à ranger ailleurs, `#carte` et assignés marchent déjà. Un
  sous-goal n'a pas de carte, il se lit dans la page du goal. Tables `goal` (parent, responsable, demandeur,
  statut, tours), `goal_criterion`, `goal_agreement` et ses accords donnés.
- **Un tour = un run ordinaire** de l'agent (`authorize()`, journal, 30 étapes), lancé par un petit moteur dont la
  base est la file (`goal.due`) : un redémarrage du serveur ne perd rien. Pas d'entrée du planificateur, faite
  pour des heures et non pour « dès que possible ». Trois agents au plus travaillent en même temps par goal.
- **Tours** : un seul compteur par goal, sous-goals compris. Un agent ne peut pas l'augmenter. Épuisé : le goal
  s'arrête et demande à l'humain. Les plafonds de dépense existants s'appliquent en plus.
- **Discussion commune** : les messages entre participants vont dans une table propre au goal, sans attendre la réponse
  (contrairement à `message_agent`, D-082). Le destinataire est réveillé, ou le lit à son prochain tour. Pas
  d'interblocage ; si tous attendent, le chef est réveillé et tranche. La limite de 10 échanges est remplacée par
  le compteur de tours.
- **« Convenu »** : un accord a un titre, un texte et une version. Il vaut quand chaque agent concerné l'a accepté ;
  le modifier redemande leur accord. Les accords en vigueur sont remis à chaque participant à chaque tour : ils ne
  dépendent pas de sa mémoire de la conversation. En désaccord, le chef décide.
- **Vérification** : l'agent ne se déclare pas arrivé seul. Le chef vérifie un sous-goal ; le goal est jugé par un
  appel de modèle séparé et sans outil, qui lit les critères et le journal des actions, pas seulement le résumé.
  Limite : ce juge peut se tromper, l'humain peut toujours demander une reprise.
- **Permissions** : `goal.set` (soi-même, un agent dont la chaîne mène à soi, un groupe qu'on dirige) et
  `goal.propose` (les autres). Le réglage « lancer sans demander » est dans la zone de pouvoir, modifiable par un
  humain seulement. Un sous-goal ne donne aucun droit de plus : chacun garde ses outils, ses approbations et ses
  ordinateurs. Deux participants peuvent se parler pendant le goal même si l'organigramme ne le permet pas (D-131).
- **Agents personnels et salons fermés** : le demandeur du goal suit tous ses tours, donc un agent personnel n'y
  participe que pour son propriétaire (D-226). Un goal né dans un salon fermé n'est visible que de ceux qui voient
  ce salon (D-230).
- **Sans carte** : un goal né dans un salon fermé, ou qu'un agent personnel se fixe, n'en crée pas sur le tableau,
  que tout le workspace lit. Le second n'est visible que de son propriétaire.
- **Texte d'agent = donnée** : seul l'objectif lancé par un humain est donné tel quel. Ce que les agents s'écrivent
  (morceaux, messages, accords, comptes rendus) arrive entre balises, au travailleur comme au vérificateur.
- **Parole humaine = demande** : ce qu'un humain écrit dans la discussion ou en demandant une reprise est donné hors
  des balises, comme l'objectif qu'il a lancé.
- **Compte utilisé** : les tours tournent pour la personne qui a lancé le goal (`speakerIn`), donc un fournisseur prêté
  « pour moi seulement » n'y sert pas aux autres (D-213).
- **« Ne plus me demander »** porte sur l'agent dont le pouvoir a été lu : celui qui a fixé le goal, ou qui a accepté la
  proposition (`goal.launcher_member_id`), pas celui qui en est chargé. La case disparaît pour un agent en visite ou
  l'agent personnel d'un autre, dont ce pouvoir ne se règle pas là.
- **Salon fermé** : rien ne s'y propose à un autre agent, car leur conversation est lisible par tout le workspace.
- **Suppression** : effacer une carte, un tableau ou un salon arrête d'abord ses goals. Leur fil caché garde sa marque
  (`thread.for_goal`) : il ne devient jamais celui des tâches de fond.
- **Trois erreurs d'affilée** : le goal se met en pause et le dit, au lieu de brûler ses tours.
- **Profondeur** : trois niveaux (goal, sous-goal, sous-goal d'un chef intermédiaire).
- **Code à plusieurs** : chacun dans sa session et sa branche de projet (tranche 16) ; le chef réunit.

## D-233 — Les goals ont leur page, hors du tableau (2026-12-13, tranche 21)

- **Demande** (Teo) : la page Tâches se coupe en deux vues, les goals et les to-do. Validé avec la maquette : une
  carte devenue goal quitte les to-do, la page s'ouvre sur les goals, une pastille jaune compte ceux qui attendent.
- **Amende D-232** : un goal ne crée plus de carte, sa colonne n'est plus déplacée par le moteur. `goal.card_id` ne
  reste que pour un goal né d'une carte, et `made_card` disparaît.
- **La carte est cachée, pas supprimée** : `archived_at` posé sans ligne d'activité, et absente de « Archivées ».
  Description, commentaires et `#carte` restent. Goal refusé ou arrêté : elle revient sur le tableau. Repris : elle
  repart. Atteint : elle reste avec son goal.
- **Supprimer une carte ou un tableau** détache ses goals au lieu de les arrêter : ils vivent ailleurs désormais.
- **Liste** : `GET /workspaces/:id/goals`, les goals ouverts puis les 30 derniers finis, filtrés par les mêmes
  règles de visibilité que la page d'un goal. La pastille lit la même liste.
- **Migration 0081** : supprime les cartes créées par un goal et jamais commentées, cache celles des goals ni
  refusés ni arrêtés.

## D-234 — Applications compilées : React, TypeScript, npm (2026-12-13, tranche 22)

Retour de Teo : une application doit pouvoir dépasser HTML, CSS et JavaScript sans outil.

- **Deux formes** : « index.html » pour une page simple, comme avant ; « src/main.tsx » pour le reste. Felis écrit alors
  la page. Les consignes données par `begin_artifact` disent quand choisir l'une ou l'autre.
- **Compilation par felis**, avec `esbuild` (MIT) appelé par son API, et `tailwindcss` 4 (MIT) par `compile()`. Aucun
  code de l'application ni d'un paquet ne s'exécute pendant la compilation, et le compilateur ne résout rien sur le
  disque : chaque import passe par notre résolution.
- **Paquets npm** : déclarés dans « package.json » à une version exacte, téléchargés par le serveur depuis `esm.sh`
  seulement, puis intégrés au script. L'application publiée ne dépend donc d'aucun CDN. React 19 est fourni, en un seul
  exemplaire. Écarté : `npm install` par application (disque, scripts d'installation).
- **Au moment de publier** : ce qui ne compile pas est refusé avec le fichier et la ligne, et l'agent corrige (D-125).
- **Gardé** : seul le résultat de la version courante (`artifact_build`) ; une ancienne version est recompilée quand on
  l'ouvre. Les sources restent la référence (D-119).
- **Coût** : publier une application React demande l'accès à `esm.sh` ; l'ouvrir, non. `esbuild` reste dans l'image.

## D-235 — Le serveur d'une application (2026-12-13, tranche 22)

- **Forme** : les fonctions exportées par « server.ts », appelées depuis la page par `felis.api.nom(entrée)`. Elles
  reçoivent `{ db, user, id }`. Pas de routes ni de serveur HTTP à écrire.
- **Données** : une base SQLite par application (`data/artifact-data/<id>.db`, 50 Mo au plus), créée par
  « migrations/*.sql ». Elle survit aux versions et disparaît avec l'artefact. Une migration appliquée ne change plus.
- **Isolement, en deux couches** : le code tourne dans QuickJS compilé en WebAssembly (`quickjs-emscripten`, MIT), sans
  réseau, fichiers ni API de Node ; et QuickJS dans un processus à part, sans variables d'environnement, lancé avec
  `--permission` (ni réseau ni sous-processus). Un thread ne suffisait pas : une requête SQL sans fin y survit à son
  arrêt et garde la base verrouillée. Le processus, lui, est tué.
- **SQL** : `setAuthorizer` refuse ATTACH, VACUUM INTO, PRAGMA, les transactions et la table des migrations. Chaque appel
  est une transaction, annulée si la fonction lève une erreur.
- **Limites** : 1 s de code, 5 s en tout, 64 Mo de mémoire, 256 ko en entrée, 1 Mo en sortie, 300 appels par minute et
  par application pour les visiteurs sans compte. Les appels passent un par un, toutes applications confondues.
- **Qui peut appeler** : qui peut ouvrir l'application, visiteurs d'un lien public compris (`user` vaut alors `null`).
  C'est à « server.ts » de vérifier ; les consignes le disent à l'agent.
- **Vignettes** : leurs appels sont exécutés puis annulés, pour qu'ouvrir la liste n'écrive rien.
- **Pas fait** : appels réseau sortants, secrets du coffre, tâches planifiées.

## D-236 — Créer un artefact depuis sa page (2026-12-13)

La page « Artefacts » n'était qu'une liste : il fallait aller dans une conversation pour en créer un.

- **Demander** : le genre (application, design), l'agent et ce qu'on veut. La demande ouvre une
  conversation privée neuve avec cet agent et y part comme un message ordinaire, qui dit le genre en toutes lettres :
  ni droit ni outil nouveau, et la suite se lit et se reprend comme d'habitude.
- **Design vierge** : `POST /api/threads/:id/designs` crée un design d'un seul plan vide (ordinateur, téléphone, A4,
  carré), avec ses jetons, sans appel de modèle. Il naît dans une conversation neuve avec l'agent choisi, pour pouvoir
  lui demander la suite. Son auteur est vide (`authorMemberId` nul) : un humain l'a fait. Sa visibilité suit la
  règle des autres (`bornVisible`, D-121, D-230).
- **Aperçus réels** : la liste donne l'adresse signée de chaque artefact (D-120) et la page l'affiche en petit. Un
  aperçu ne tourne que près de l'écran, sans fenêtre ni téléchargement, et son pont ne répond qu'aux lectures :
  afficher la liste ne consomme aucun crédit et n'écrit aucune donnée.
- **Ouvrir** : une vignette ouvre l'artefact dans l'application, à côté de sa conversation, si on y a accès ; sinon seul,
  à `/a/<slug>`.
- **Place** : la création occupe la page ; les artefacts récents tiennent sur une rangée en bas, et « Tout voir » ouvre
  la bibliothèque entière, avec ses filtres et sa recherche (retour de Teo).

## D-237 — Mettre à jour felis depuis felis (2026-12-13, tranche 23)

Demande de Teo : mettre à jour directement depuis l'application, sur l'instance comme sur le Mac. Écrans et
parcours validés le même jour, mise à jour automatique activée par défaut.

- **Constat** : l'instance Docker n'a aucune mise à jour intégrée. L'app Mac en a une (D-199), mais ne le dit que dans
  « À propos », ne retente jamais une version dont le téléchargement a échoué, et ne va chercher les 350 Mo du serveur
  local (D-202) qu'après avoir redémarré.
- **Une version = une release.** `latest` suivra les étiquettes `v*` et non plus chaque fusion dans `main`, qui
  publiera `edge`. L'image portera son numéro de version. Le serveur lit la dernière release toutes les 6 heures.
- **Confiance** : la release publie les empreintes des deux images dans un fichier signé par la clé de mise à jour
  (ed25519, la même que pour le Mac). Une image dont l'empreinte n'y est pas n'est pas installée.
- **Qui remplace les conteneurs** : le `spawner`, seul à parler à Docker. Il télécharge les images, puis lance un
  conteneur éphémère, né de la nouvelle image, qui arrête `felis`, copie les données, recrée `felis` puis le
  `spawner` avec les mêmes réglages, et disparaît. Le `spawner` ne peut pas se remplacer lui-même. Écarté : Watchtower
  (accès complet à Docker pour un outil tiers, ni sauvegarde ni retour en arrière).
- **`docker compose up` reste valable** : l'image vérifiée reçoit localement l'étiquette du fichier compose, et les
  conteneurs gardent les marques de compose. Sinon, un `up` ultérieur remettrait l'ancienne version sur une base déjà
  migrée. Si `FELIS_TAG` fige une version, felis le dit et ne propose pas le bouton.
- **Retour en arrière** : les migrations ne se défont pas. La base et les fichiers sont donc copiés, serveur arrêté ;
  si la nouvelle version ne répond pas sainement, l'ancienne image et la copie reviennent. Une seule copie est gardée.
  Sans la place nécessaire sur le disque, la mise à jour ne démarre pas.
- **Droits** : seul l'administrateur de l'instance voit le bouton et peut lancer. Aucun outil d'agent n'y mène.
- **Agents au travail** : attendre bloque les nouveaux réveils planifiés, pas les messages, puis installe quand plus
  aucun run n'est en cours.
- **Mac** : l'app et le serveur local se téléchargent ensemble avant de proposer le bouton ; même copie des données et
  même retour en arrière. Un échec est retenté. Reliée à une instance distante, l'app met à jour les deux.
- **Qui remplace l'app Mac** : un script lancé par l'app qui quitte, hors d'elle : une app ne peut pas défaire son
  propre remplacement si la nouvelle ne démarre pas. Le serveur local demande à l'app, par le port d'Electron, de
  chercher et d'installer : l'attente des agents et les écrans sont les mêmes que sous Docker.
- **Limite** : une 1.3.0 installée par Docker ne connaît pas ce mécanisme. Le passage à la première version qui le
  contient se fait une dernière fois à la main.

## D-238 — Passer d'un workspace à un autre sans clignotement (2026-12-14)

Demande de Teo : une transition entre workspaces, et plus d'éléments qui bougent ou se rechargent en cliquant sur
une icône, même plusieurs fois.

- **Constat** : l'icône menait à une page de passage (« Ouverture du premier fil… ») qui redirigeait vers le fil. Tout
  se démontait à chaque clic, et des clics rapprochés pouvaient y rester bloqués.
- **L'icône ouvre directement la conversation.** Le fil se charge dès le survol ; la page quittée reste affichée
  jusqu'à ce que la suivante soit prête, 400 ms au plus. Recliquer sur la conversation ouverte ne fait rien.
- **Fondu sur place** de 240 ms, par les View Transitions du navigateur et le routeur : aucune dépendance. Il vaut pour
  tout changement de workspace (icône, onglet, recherche) et entre un workspace et les messages privés, pas à
  l'intérieur d'un workspace ni d'un message privé à l'autre. Rien si le système demande moins d'animations, ni dans
  un navigateur qui ne sait pas typer ses transitions.

## D-239 — L'écran d'un ordinateur passe par `docker exec` (2026-12-14)

- **Constat** : dans l'app Mac, l'écran restait sur « connexion ». Le `spawner` y tourne hors de Docker (D-201) et
  joignait le port VNC par le nom du conteneur, qui n'existe que sur le réseau des ordinateurs.
- **Choix** : un relais lancé dans l'ordinateur par `docker exec` joint `127.0.0.1:5900`, comme l'écran des projets
  (D-157) et les aperçus (D-170). Le même chemin sert au serveur et au Mac. Il est en Node, déjà présent dans
  l'image : les ordinateurs existants n'ont pas à être recréés.
- **Écarté** : publier le port VNC sur le Mac. Il est sans mot de passe, donc ouvert à tout programme du Mac.
- **Extinction** : un ordinateur dont un écran est ouvert ne s'éteint plus tout seul. Les 15 minutes d'inactivité
  comptaient seulement les actions des agents ; elles repartent maintenant à la fermeture du dernier écran.
- **Police du bureau** : Pango ignore les polices `.woff2` et retombait sur une police proportionnelle, d'où les
  lettres espacées du terminal. L'image les convertit en `.ttf` à sa construction (`woff2`, MIT).

## D-240 — Supprimer un agent (2026-12-14)

Demande de Teo. D-085 savait retirer un agent, mais seul un agent chef pouvait le faire, et l'interface continuait de
le proposer partout.

- **Supprimer = retirer** (`agent.retired_at`), pour les mêmes raisons : ses messages restent lisibles, avec son nom et
  sa tête. `DELETE /api/agents/:id`, ouvert à qui peut modifier l'agent ; un agent personnel, à son propriétaire seul.
- **Son travail s'arrête** : il est d'abord retiré, puis ses runs en cours ou en attente sont annulés, dans tous ses
  workspaces ; ceux qui attendaient leur tour derrière lui répondent quand même. Un nœud de workflow qui le nomme
  échoue, et un workflow qui le nomme ne s'active plus.
- **Goals** : un goal où il avait une part se met en pause ; la page du goal propose de confier cette part à un autre,
  qui reprend dans un fil à lui avec toute la discussion du goal.
- **Organigramme** : il en sort. Son groupe passe au membre suivant, ceux qui lui rendaient compte remontent à son chef.
  Vaut aussi pour un retrait fait par un chef.
- **Listes** : l'API garde les agents supprimés parmi les membres, marqués `retired` (le chat a besoin de leur nom) ; les
  listes où l'on choisit passent par `stillHere()`. Ses conversations privées quittent la liste.
- **Annuler** : la suppression s'écrit dans `agent_change`, avec l'humain comme auteur, et s'annule depuis
  l'historique de la page Équipe. L'agent revient avec ses conversations et son heartbeat, mais sans sa place.
- **Salons qu'il animait** : ils n'ont plus de répondant par défaut ; la confirmation les nomme, sans choisir à la
  place de l'humain.
- **Limite** : son handle reste pris, car il nomme encore ses messages et son fichier.

## D-241 — Un artefact se crée sur sa page, pas dans les messages privés (2026-12-14)

Demande de Teo : créer depuis « Artefacts » envoyait un message privé à l'agent et emmenait dans la conversation.
Remplace le « Demander » et le « Design vierge » de D-236.

- **Une page par création** : `/w/<workspace>/artifacts/<conversation>`. La conversation à gauche, l'artefact à droite dès sa
  première version, et avant elle où en est l'agent (il prépare, il attend une réponse). Sur téléphone, l'un ou l'autre.
  La colonne du workspace s'efface, comme dans l'espace Code : un design a besoin de la largeur.
- **Le fil reste un fil privé avec l'agent** (mêmes droits, mêmes outils, visibilité « privé » à la naissance), marqué
  `thread.for_artifact` : absent des messages privés, de leurs non-lus et des sessions. Son ancienne adresse
  (`/t/<fil>`, celle des notifications) mène à la page.
- **Une demande sans artefact encore** est une vignette « En cours » ou « À continuer » sur la page « Artefacts ». On peut
  l'abandonner, ce qui supprime sa conversation.
- **Supprimer** le dernier artefact d'une de ces conversations la supprime aussi, et le dit : plus aucune page ne la
  montrerait. Si un autre membre le supprime, elle reste à son auteur.
- **Modifier un de ses messages** ouvre une suite : l'artefact la suit, et l'ancienne conversation ne s'affiche plus.
  Elle n'est effacée qu'avec la suite, qui lit encore son début.
- **Fichiers joints** : ceux d'une conversation privée sont effacés avec elle. Sans leur fil, ils devenaient lisibles
  par tout le workspace.
- Un artefact demandé dans une conversation ou un salon s'ouvre toujours à côté d'elle (D-126). Les créations faites
  avant cette version restent dans les messages privés.

## D-242 — Plusieurs agents dans le même ordinateur, et le sommeil (2026-12-14, tranche 24)

Demande de Teo : que plusieurs agents se servent du même ordinateur sans se gêner, pour consommer moins ; voir
quand un ordinateur dort ; savoir qui s'en sert le plus. Connexions séparées par agent acceptées par Teo.

- **Mesures** (Mac de Teo, 3 agents, la même page ouverte, une mesure par cas) : 3 ordinateurs 1 027 Mo ; 1 ordinateur
  avec 3 utilisateurs et 3 Chromium 961 Mo ; 1 Chromium avec 3 sessions 785 Mo. Un ordinateur vide prend 60 Mo :
  c'est le navigateur qui coûte (300 Mo, et souvent 20 % d'un cœur au repos).
- **Choix** : deux utilisateurs Unix par agent dans l'ordinateur, l'un pour ses fichiers et son terminal, l'autre pour
  son navigateur et ses serveurs MCP (la séparation de D-068 reste vraie). Chacun a son écran (Xvfb avec
  `Xauthority`) et son VNC sur un socket Unix à lui, joint par `docker exec` (D-239) : un agent ne voit pas l'écran
  d'un autre. Un dossier commun reste partagé. Remplace le « partage assumé » et le bail exclusif de D-098.
- **L'économie vient du sommeil** : navigateur fermé après 2 minutes sans usage (5 avant), bureau lancé au besoin,
  nombre d'agents éveillés limité par la mémoire. Un agent dort seul ; l'ordinateur dort quand tous dorment. Geler les
  pages inactives, prévu d'abord, est abandonné : fermer plus tôt gagne plus, sans page figée à l'écran.
- **Jamais fermé sous les yeux** : un navigateur reste ouvert tant que l'agent travaille, qu'un humain regarde, ou
  que l'agent attend une réponse (une heure au plus) : la page où il demande de se connecter doit encore être là.
- **Places** : `(mémoire − 256 Mo) / 330 Mo` par ordinateur, soit 5 pour les 2 Go par défaut. Sans place, l'agent
  inutilisé depuis le plus longtemps s'endort ; si tous travaillent, le suivant attend.
- **Numéro de place jamais réattribué** : un nouvel agent ne retrouve pas les fichiers d'un agent supprimé.
- **Reprise** : l'ancien volume des fichiers devient le dossier commun ; les connexions partagées sont copiées chez
  chaque agent qui avait le droit, une seule fois. « Réinitialiser » disparaît : on supprime l'ordinateur.
- **Frontière** : un ordinateur ne sert qu'un workspace. Des utilisateurs Unix isolent moins bien que des conteneurs
  (même noyau, même réseau local).
- **Écarté** : un seul Chromium pour tous (24 % de mémoire en moins, mais une panne les touche tous et leurs
  connexions sont moins bien séparées) ; un seul bureau partagé, comme OpenBot. Son code, sous licence non
  commerciale, n'est pas repris.
- **Usage** : temps, mémoire et calcul relevés par utilisateur Unix pendant l'éveil, additionnés par agent et par jour.
  Le temps affiché est celui du travail, pas de l'éveil. Relevé toutes les 15 s, pour 0,35 % d'un cœur.
- **« Ton ordinateur », c'est d'abord le navigateur** (retour de Teo après essai) : un agent à qui on disait d'utiliser
  son ordinateur lançait `curl`, sans rien montrer. Les consignes disent maintenant ce qu'est l'ordinateur et quand
  prendre le navigateur ; sans navigateur, l'agent le signale. Un agent créé depuis une carte de conversation recevait
  un ordinateur sans navigateur : corrigé.
- **Après relecture (2026-12-14)** : ce qu'un agent copie, déplace ou clone vers le dossier commun y est modifiable par
  les autres (ACL par défaut posée sur son dossier, qui reste fermé ; `~/.ssh` à part). Git accepte les dépôts du
  dossier commun, quel qu'en soit l'auteur. Les anciens chemins mènent toujours aux fichiers : `/home/agent` pointe
  vers le dossier commun, et un agent qui hérite trouve des liens dans son dossier.
- **Arrêté sans felis** : le `spawner` n'annonce les états qu'à sa connexion. Un relevé d'usage qui échoue fait donc
  relire l'état ; un ordinateur trouvé arrêté est endormi, et redémarre au besoin suivant.
- **Droit relu au réveil** : un agent à qui on retire l'ordinateur pendant qu'un humain tient son écran n'y agit plus.
- **Processeurs** : la limite (2 par défaut) est ramenée à ce que la machine possède ; Docker refuse davantage.
- **Passage essayé sur une copie de l'instance de Teo (2026-12-14)** : fichiers identiques avant et après, une place par
  agent autorisé. Deux défauts corrigés : une place déjà créée reçoit aussi le droit de partage ; les migrations 0084 et
  0085 gardent dans le journal leur date d'origine, et 0083 une date plus tardive, sinon une base qui avait essayé la
  tranche avant sa fusion ne s'ouvrait plus. Drizzle n'applique que ce qui est plus récent que sa dernière migration.

## D-243 — Licence : AGPL-3.0, avec une exception pour le Claude Agent SDK (2026-12-14)

Demande de Teo : une licence open source maintenant, et garder la possibilité d'une licence professionnelle payante
plus tard, pour financer le projet.

- **Décision** : `AGPL-3.0-only`. Tout le monde peut utiliser Felis, y compris en entreprise, le lire et le modifier.
  Qui propose une version modifiée à d'autres, même à travers le réseau, doit en publier le code.
- **Pourquoi elle** : c'est la licence open source qui laisse une raison d'acheter une licence commerciale (ne pas
  publier ses modifications). Sous MIT ou Apache-2.0, n'importe qui pourrait vendre Felis en service sans rien rendre.
  Écartées : BSL et « Sustainable Use », qui ne sont pas open source, alors que le site l'annonce.
- **« only » et non « or later »** : les conditions ne changent pas sans nous.
- **Exception** (`LICENSE-EXCEPTION.md`, article 7) : le Claude Agent SDK n'est pas libre (D-040). Sans elle,
  redistribuer Felis avec lui serait ambigu. `LICENSE` reste le texte officiel, pour être reconnu par les outils.
- **Garder la possibilité de vendre** : Teo est aujourd'hui le seul auteur, donc libre de proposer une seconde licence.
  Avant d'accepter une contribution extérieure, il faut un accord de contribution (CLA) qui le permette encore. Les
  dépendances AGPL et GPL restent exclues (règle 1) : elles interdiraient cette seconde licence.
- **Limite** : une version publiée sous AGPL le reste ; un changement ne vaut que pour les suivantes.

## D-244 — Rôles communs aux humains et aux agents, et paramètres sur une page (2026-12-14)

Demande de Teo : des rôles comme sur Discord, cumulables et hiérarchisés, des équipes qu'on peut verrouiller, et les
paramètres d'un salon et d'un workspace réunis chacun sur une page à onglets verticaux.

- **Un rôle** remplace le groupe de l'organigramme : même table (`agent_group`), ouverte aux humains (`role_member`),
  avec un rang et quatre droits : gérer le workspace, les agents, les rôles, tous les salons. Migration 0086.
- **Hiérarchie** : on agit seulement sur ce qui est plus bas que son rôle le plus haut, et on ne donne jamais un droit
  qu'on n'a pas. Le propriétaire est au-dessus de tous. Les règles pures sont dans `packages/shared` (`role-rules.ts`,
  `room-rules.ts`) : le serveur les applique, l'interface s'en sert pour montrer ce qui est possible et pourquoi.
- **Une équipe est un rôle** avec un chef et un cadre dans l'organigramme ; un agent est dans une seule équipe. Le chef
  ne change que les agents de son équipe, selon trois réglages (créer, modifier, supprimer : seul, avec accord, non).
  Les autres membres ne gèrent aucun agent, sauf si un autre de leurs rôles en donne le droit.
- **Cadenas** : l'équipe ne change plus, même pour son chef. Seul le propriétaire le ferme et l'ouvre.
- **Agents** : leurs actions passent toujours par `authorize()`, qui applique les mêmes règles.
- **Salons** : l'accès se donne à des rôles ou à des personnes. Pour les permissions, la ligne de la personne
  l'emporte, sinon celles de ses rôles s'additionnent, sinon celle de « Tout le monde ». La page d'un salon
  s'enregistre d'un coup ; un rôle s'applique tout de suite.
- **Adresses** : `/w/<ws>/settings` et `/w/<ws>/rooms/<salon>/settings`. Ordinateurs, outils, capteurs, ressources et
  fournisseurs d'un workspace y sont ; les anciennes adresses des ordinateurs, des outils et des ressources y mènent.
  L'espace personnel garde ses fournisseurs et ses capteurs dans les paramètres du compte.
- **Reprise** : les groupes deviennent des équipes ; un chef qui gérait des agents sans groupe reçoit une équipe avec
  les pouvoirs qu'il avait.
- **Pas fait** : « Supprimer le workspace », présent sur la maquette. Le serveur ne sait pas encore le faire, et
  effacer des données demande son propre travail (sauvegarde, projets, ordinateurs).

## D-245 — Chaque artefact a sa propre conversation (2026-12-14)

Demande de Teo : la conversation à côté d'un artefact est la sienne, à part de toutes les autres. Elle ne prend pas la
place de celle qu'on a avec l'agent, dans le workspace ou ailleurs. Remplace « sa conversation » au sens de D-121,
D-126 et D-241, qui était celle où il est né.

- **Un fil par artefact** (`artifact.chat_thread_id`), ouvert au premier besoin, donc aussi pour les artefacts déjà là.
  Ceux créés depuis la page « Artefacts » gardent leur fil. `artifact.thread_id` reste le lieu de naissance.
- **Mêmes lecteurs que le lieu de naissance** : le fil est ouvert dans le même salon ou le même message privé, marqué
  `for_artifact`, donc absent des listes, des non-lus et de la recherche des conversations. Aucune règle de droits
  nouvelle. Qui ne lit pas ce lieu voit l'artefact sans conversation.
- **Qui répond** : dans un salon, l'agent auteur, s'il peut y écrire ; en privé, l'agent de la conversation.
- **Ce qu'il sait** : le titre et l'adresse de l'artefact sont dans ses consignes ; il ne lit pas la conversation
  d'origine.
- **Commentaires et « Corrige »** partent dans ce fil.
- **Supprimer l'artefact** supprime sa conversation. La conversation privée d'un autre membre lui reste.
- **`/new`** n'ouvre pas de second fil : il ferme l'artefact.

## D-246 — La prise en main de l’ordinateur se fait dans le fil (2026-12-14)

- **Où** : la carte de `request_handover` s’affiche sous le message de l’agent, dans la conversation, et non plus
  au-dessus du champ de saisie. Elle montre l’écran de l’agent en direct (lecture seule) ; un clic dessus ou
  « Prendre la main » ouvre le grand écran et donne le contrôle. Une fois répondue, la carte disparaît et seul le
  message reste. Dans le panneau d’un objectif, hors du fil, la carte garde la raison.
- **Page ouverte** : l’outil reçoit un `title` facultatif (le titre que montre le navigateur). La carte affiche ce
  titre, sinon le seul nom du site ; jamais l’adresse complète. Le titre vient de l’agent : le serveur ne lit pas le
  navigateur de l’ordinateur.

## D-247 — Corrections de l’audit du 14 décembre 2026 (2026-12-15)

Les vingt constats de l’audit sont corrigés. Les choix qui changent un comportement :

- **Serveur d’une application** (D-235) : les cinq secondes comptent depuis l’arrivée de l’appel. Au-delà de
  trois secondes d’attente, ou de seize appels en file pour une application (soixante-quatre en tout), l’appel
  est refusé (`ARTIFACT_BUSY`) sans avoir rien écrit. La file passe d’une application à l’autre, pour qu’aucune
  ne la garde.
- **Workflows programmés** : le planificateur n’attend plus leur fin. Deux passages d’un même workflow peuvent
  donc se chevaucher, comme pour un lancement à la main ou un capteur ; aucun n’est sauté.
- **Reprise après redémarrage** : une exécution garde l’empreinte des nœuds et des liens de son départ
  (`workflow_run.graph_hash`). Si le workflow a changé depuis, elle est interrompue avec la raison. Les
  exécutions d’avant cette colonne reprennent comme avant.
- **Bibliothèque** : les changements d’un même workspace passent un par un dans le serveur. Une création ne
  remplace jamais un fichier (lien physique, ou écriture exclusive sur un volume qui n’en a pas), et un ajout
  recommence si la note a été modifiée hors de felis entre-temps.

## D-248 — Commits et pull requests en anglais (2026-12-15)

- **Demande de Teo** : les messages de commit, les titres et descriptions de pull request et les notes de
  version s’écrivent désormais en anglais, comme le code (D-064). La doc du dépôt reste en français.
- Les titres de section des notes générées par `scripts/release-notes.ts` passent aussi en anglais
  (`New`, `Changes`, `Fixes`, `Polish`, `Breaking changes`), pour ne pas mêler deux langues dans une release.
- L’historique déjà poussé n’est pas réécrit : les anciens commits restent en français.

## D-249 — Corrections de la revue de dev du 15 décembre 2026 (2026-12-15)

Les 42 constats de `docs/code-review/` sont corrigés. Les choix qui changent un comportement :

- **Capteurs** : le curseur d’une boîte et les exécutions de ses messages s’enregistrent dans la même
  transaction, puis les routines tournent en arrière-plan. Un rappel de calendrier est marqué dans la
  transaction qui crée son exécution. Un événement disparu du calendrier est retiré, rappels compris.
  Coupée en route, une relève Gmail reprend après la dernière entrée d’historique lue en entier.
- **Horaires** : une visite d’agent garde son échéance au redémarrage tant que son rythme et le fuseau
  n’ont pas changé (rythme gardé dans `schedule.payload`). Changer le fuseau d’un espace recale ses
  routines et ses visites ; un rappel ponctuel garde son instant.
- **Workflows** : un enregistrement porte la version dont il part (`baseUpdatedAt`) et le serveur
  refuse une version périmée (`WORKFLOW_STALE`, 409). Accepter une proposition vérifie ses références
  comme un enregistrement direct.
- **Machines louées** : au réveil, l’ancienne image devient `machine.stale_image_id` (migration 0089)
  et n’est supprimée qu’après une nouvelle capture. Chaque appel à Hetzner ou DigitalOcean a une
  limite de 30 s.
- **Fichiers de projet** : un fichier lu en partie n’est jamais réécrit (`PROJECT_FILE_TOO_LARGE`).
  Les enregistrements d’un même fichier passent un par un dans le serveur. Un contrôle au niveau de
  felis-node demanderait de changer son protocole : pas fait ici.
- **Sessions** : la fusion refuse un dossier sorti de sa branche (`SESSION_HEAD_MOVED`) ou qui contient
  des fichiers ignorés autres que des produits de compilation (`SESSION_LOCAL_DATA`). Une création
  refusée par la base retire son dossier et la branche qu’elle a créée.
- **Objectifs** : un tour qui ne démarre pas rend son crédit. Un verdict sans exactement une réponse
  par critère ne valide rien.
- **Exécutions** : les reprises différées d’un fil passent dans l’ordre, une par exécution. Une
  approbation ne reprend le tour qu’une fois tous ses outils finis. Une proposition MCP ou de projet
  refusée revient au modèle, qui peut la corriger.
- **Flux** : après des événements qu’un lecteur ne voit pas, le serveur envoie leur seul numéro.
  Côté web, une rafale d’événements recharge le fil une seule fois.
- **Restent ouverts** : charger un long fil par morceaux (A16) change le défilement et attend un choix
  d’interface. La fin d’une session sans fusion supprime encore le dossier sans signaler ses fichiers
  ignorés.

## D-250 — Les versions repassent en 0.x (2026-12-15)

- Demande de Teo : le projet n’est pas encore stable. La version préparée comme `1.4.0` devient
  `0.4.0`, et la numérotation suit SemVer en `0.x`.
- Les releases et les étiquettes `v1.2.0` et `v1.3.0` sont supprimées une fois `v0.4.0` publiée,
  pour qu’elle soit la dernière sur GitHub et que les liens de téléchargement restent servis.
- Une instance ou une app Mac en `1.x` juge `0.x` plus ancienne et ne la propose pas : elle se
  réinstalle une fois à la main. Aucun cas particulier n’est ajouté au code pour cela.
- Les images `1.x` restent sur `ghcr.io` ; `latest` passe à `0.4.0` avec la publication.

## D-251 — Canal nightly (2026-12-15)

- Demande de Teo : des builds de `dev` (app Mac et images) à côté des versions stables, un canal
  à choisir dans les réglages, et une marque visible « Nightly ».
- Une nightly est une pré-release `X.Y.Z-nightly.<numéro>` signée avec la même clé : GitHub ne la
  sert jamais comme `latest`, et le canal stable refuse tout manifeste nightly. Le canal nightly
  prend la plus haute de toutes les releases, une stable comprise.
- Toutes les deux heures, un seul build pour le dernier commit de `dev` s’il n’a pas déjà
  été publié. Le compteur repart à 1 par version. La transition depuis les dates et le
  déclenchement manuel sont décrits dans [les notes de version](releases.md#canal-nightly-d-251).
- **Pas de retour en arrière** : les migrations ne se défont pas. Repasser en stable garde la
  version installée jusqu'à une stable plus récente.
- Le canal non choisi suit la version installée. L'image `:nightly` se remplace toute seule comme
  `:latest`. Une instance partie de `compose.yaml` et passée en nightly porte l'image nightly sous
  le tag local `latest` : un `docker compose pull` la ramènerait à la stable. Qui reste en nightly
  prend `compose.nightly.yaml` (même projet, mêmes données).
- `release.yml` publie les deux ; `ci.yml` n'a plus son déclencheur sur `dev`, il y est appelé
  avant la publication. Dix nightlies gardées : une app télécharge le serveur de sa version.

## D-252 — L’agent voit et pilote son écran (2026-12-15)

Essai de la nightly : pour lancer une horloge « dans son ordinateur », l’agent a improvisé
(`bash` n’affiche rien), bricolé une capture, et le garde l’a refusée en croyant à l’écran du Mac.

- Outils `screen_open`, `screen_screenshot`, `screen_click`, `screen_move`, `screen_drag`,
  `screen_scroll`, `screen_type`, `screen_key`, comptés parmi les outils d’ordinateur : mêmes
  permissions (`computer.read` pour regarder, `computer.exec` pour agir), même garde, même journal.
- Dans l’image : `xdotool` (BSD) et `scrot` (MIT), plutôt qu’un pilote à nous. Les scripts sont
  écrits par le serveur et passent par `exec` : le protocole du spawner ne change pas.
- La capture est envoyée au modèle dans un message qui suit les résultats (plusieurs fournisseurs
  ne lisent qu’en texte le résultat d’un outil). Seule la dernière est gardée, hors journal des
  étapes. Un modèle sans vision n’a que la liste des fenêtres.
- Pas d’écran pour un sous-agent : sa boucle ne porte pas d’image.
- Le garde sait que l’ordinateur de l’agent n’est pas la machine de l’humain.
- App Mac : l’image d’ordinateur porte la version de l’app (une nightly a les siennes) ; le
  spawner la télécharge si elle manque.
- Règles de réseau local : le conteneur d’aide est l’image d’ordinateur, présente partout, et non
  plus `felis-dev`, qui n’est pas publiée.

## D-253 · Le panneau de la barre des menus est une page de l’instance (2026-12-15)

- **Contexte** : un clic sur l’icône de la barre ouvrait un menu natif. Teo a demandé une
  interface, puis d’y voir les limites des comptes et des clés API (maquette `panneau-barre.html`).
- **Choix** : le panneau est la page `/panel` de l’instance, dans une fenêtre sans cadre de l’app
  (même session, mêmes composants, mêmes traductions, même dictée). Deux routes d’ensemble,
  `/api/panel` et `/api/panel/limits`. Ce que seul le Mac sait (dossiers, écran) passe par
  `window.felisPanel`. Sans instance, injoignable ou trop ancienne : un petit écran local.
- **Limites** : lues aux adresses documentées d’OpenCode Go (`/inference/go/v1/usage`),
  OpenRouter (`/api/v1/key`) et DeepSeek (`/user/balance`), au plus une fois par minute ; ChatGPT
  et Claude par ce que leurs outils rapportent déjà. Les autres services n’ont pas d’adresse :
  seuls les tokens comptés par felis et son plafond mensuel s’affichent. La clé ne part que dans
  cette requête ; un compte prêté « pour moi seul » ne montre rien aux autres.
- **Rejeté** : dessiner le panneau dans l’app (deuxième interface à traduire et à tenir), et
  « Pause ici » de l’ancienne maquette (rien ne le fait dans le serveur).
- **Question en attente** : une exécution « waiting » compte, mais aussi une carte de choix laissée
  en dernier message d’une conversation (l’exécution est alors terminée), pendant 3 jours. Le chat
  de la barre des menus a trois humeurs : immobile, il se balance et regarde à gauche et à droite
  (300 ms par image) quand des agents travaillent, il saute avec un point d’exclamation (260 ms)
  tant qu’une chose attend une réponse ; le chiffre est relu toutes les 5 s, donc « passer » le met à jour.
- **Dock et panneau** : `setVisibleOnAllWorkspaces(…, visibleOnFullScreen)` fait passer l’app en
  « UIElement » (plus d’icône dans le Dock, fenêtre principale impossible à déplacer) ; le panneau
  le demande avec `skipTransformProcessType: true`.
  Cacher puis remontrer l’icône du Dock (`app.dock.hide()` / `show()`) fait le même changement de
  type d’app : la fenêtre principale devenait impossible à déplacer. L’icône reste donc dans le
  Dock tant que l’app tourne, comme avant le panneau.

## D-254 — Tests au commit, une suite à la fois, règles communes aux agents (2026-12-15)

- Les agents lançaient `pnpm check` après presque chaque modification, parfois à plusieurs en
  même temps : la machine (8 Go) saturait. Les tests passent désormais par les hooks : au
  `pre-commit`, lint, types et `vitest related` sur les fichiers indexés ; au `pre-push`,
  `pnpm check` complet. Un délégué, qui ne commite pas, finit par `pnpm check:changed`
  (`vitest run --changed`).
- `scripts/serial.ts` tient un verrou dans le dossier git commun (partagé par tous les worktrees
  et accessible depuis les bacs à sable des agents) : une seule commande lourde à la fois, les
  autres attendent. Une transaction `BEGIN IMMEDIATE` de `node:sqlite` réserve l’écriture. Le système
  libère ce verrou à la mort du processus, sans fichier PID à nettoyer. Sous macOS et Linux,
  le script transmet les interruptions au groupe de la commande et attend sa disparition.
  Le contrôle avant envoi couvre tous les fichiers, y compris les migrations SQL.
- Il retire aussi toutes les variables `GIT_*` avant de lancer la commande : dans un hook, git
  exporte `GIT_DIR` et `GIT_INDEX_FILE`, et les tests qui lancent git dans un dossier temporaire
  écrivaient alors dans le vrai dépôt (il est passé en `bare`, avec une fausse identité, au
  premier essai). Ne jamais lancer les tests d'un hook sans passer par ce script.
- `AGENTS.md` reste la seule source des règles : Codex et Antigravity le lisent nativement,
  `CLAUDE.md` l'importe, `GEMINI.md` y renvoie. Les fichiers propres à un outil n'ajoutent que
  ce qui lui est propre.

## D-255 — Guide des autorisations de macOS (2026-12-15)

Demande de Teo : pour le pilotage de l’écran, Felis n’apparaissait pas dans les listes
Accessibilité et Enregistrement de l’écran des Réglages Système ; il fallait le chercher.

- « Autoriser » (Réglages › Ce Mac) demande d’abord l’autorisation à macOS
  (`isTrustedAccessibilityClient(true)`, une capture d’écran d’un pixel) : macOS inscrit alors
  Felis dans la liste, désactivé. Puis la sous-fenêtre des Réglages s’ouvre.
- Une petite fenêtre flottante, centrée au-dessus du Dock, dit quel interrupteur activer et porte l’icône de
  l’app à faire glisser dans la liste si Felis n’y est toujours pas (`webContents.startDrag` du
  paquet `.app` lui-même). Elle vérifie chaque seconde, affiche « C’est autorisé », puis se ferme
  et rafraîchit Ce Mac. Elle abandonne au bout de dix minutes.
- Quand une personne accepte qu’un agent utilise l’écran et qu’une autorisation manque, le guide
  s’ouvre de lui-même : Accessibilité d’abord, puis Enregistrement de l’écran (qui demande de
  relancer l’app). La session ne démarre que si les deux droits sont accordés dans les deux
  minutes de la demande, consentement compris. Fermer ou remplacer le guide annule la demande.
- Micro : macOS pose la question lui-même (`askForMediaAccess`) ; les Réglages ne s’ouvrent
  qu’après un refus.
- Aucune dépendance ajoutée.

## D-256 — Ordre des workspaces par glisser-déposer (2026-12-15)

- Chaque humain range ses workspaces dans la barre de gauche en les faisant glisser
  (`@dnd-kit/sortable`, déjà utilisé par le tableau des tâches). Un clic ouvre toujours le
  workspace : le glissement ne commence qu’au-delà de quelques pixels.
- L’ordre est à lui seul : colonne `position` sur sa ligne `member`, enregistrée par
  `PUT /api/me/workspace-order`. Il le retrouve sur tous ses appareils. Un workspace sans position
  (nouveau, ou rejoint après) vient en dernier.
- Le bouton « Agents » (tête de chat) quitte la barre : il doublait celui des messages privés. La
  page `/agents` reste accessible par la recherche.

## D-257 — Licences des dépendances et images de base épinglées (2026-12-15)

- `pnpm check:static` lance `scripts/licenses.ts` : toute dépendance de production dont la
  licence n’est pas dans la liste blanche fait échouer le commit. Liste blanche : MIT, MIT-0, ISC,
  0BSD, BSD-2/3-Clause, Apache-2.0, BlueOak-1.0.0, Unlicense, CC0-1.0, Python-2.0, et deux
  licences à copyleft limité à leurs propres fichiers : MPL-2.0 (noVNC, lightningcss) et OFL-1.1
  (polices Geist), qui se distribuent avec une œuvre AGPL sans la contaminer. Une licence double
  passe si l’un de ses choix est permis.
- Seule exception nommée : `@anthropic-ai/claude-agent-sdk` (et ses binaires par plateforme),
  sous les conditions d’Anthropic, couvert par `LICENSE-EXCEPTION.md` (AGPL, section 7).
- Les images de base (`node:26-slim`, `debian:13-slim`) sont épinglées par `tag@sha256` ;
  Dependabot propose chaque mois, vers `dev`, la nouvelle empreinte et celle des GitHub Actions
  épinglées par SHA. Sans cette mise à jour, l’épinglage figerait les correctifs de sécurité.

## D-258 — Client Linux x64 en AppImage

- L’AppImage embarque le serveur, ses dépendances et le front en lecture seule.
  Le même processus auxiliaire que sur Mac sert l’instance sur la boucle locale.
  Les données persistent dans le profil utilisateur. Une instance distante reste possible.
- Le mode local exige un trousseau sécurisé pour le mot de passe du compte. Sans trousseau,
  la connexion distante reste possible et seule l’adresse est mémorisée.
- Dossiers choisis, dictée, liaison de la machine et démarrage à la connexion (XDG)
  reprennent le parcours du Mac. Fermer masque la fenêtre, quitter arrête les processus.
  Le contrôle d’écran et les autorisations macOS restent désactivés. Les publications
  embarquent la clé publique des mises à jour. Le manifeste signé lie chaque version à
  l’empreinte SHA-256 de son AppImage. Après téléchargement, Felis vérifie le fichier
  puis sa copie dans un dossier privé à côté de l’exécutable avant d’arrêter le serveur.
  Le remplacement conserve le nom et le chemin. En cas d’échec au redémarrage, le script
  restaure le fichier précédent et les données locales (D-237). Le dossier doit être
  accessible en écriture. En mode automatique à la fermeture, seul le manifeste signé
  est enregistré à côté du téléchargement. Au lancement suivant, l’ancienne version
  vérifie à nouveau la signature et le fichier, puis supervise le remplacement.
  L’association locale et les dossiers choisis persistent même si le port change.
  Les builds sans clé (dont les PR) restent à remplacer à la main.
- Les publications embarquent les empreintes des images Docker du même build. Sans ces
  empreintes (PR ou compilation locale), seuls les dossiers sont disponibles sur l’hôte.
- Felis utilise le protocole natif de la session (Wayland ou X11). Sous Wayland,
  l’identifiant `felis` correspond au fichier `felis.desktop` et à son icône persistante.
- L’AppImage vérifie à chaque lancement qu’elle est installée dans le bureau : entrée
  visible dans le menu (`~/.local/share/applications/felis.desktop`) et icône `felis` du
  thème hicolor. Si ce n’est pas le cas, une bannière (comme celle de Docker) propose
  « Installer » ou de masquer le message (choix gardé dans `desktop-integration.json` du
  profil de l’app). Le bouton écrit l’entrée et l’icône, remplace un `felis.desktop` sans
  notre marqueur, rafraîchit les caches du bureau (`update-desktop-database`,
  `kbuildsycoca6` ou `kbuildsycoca5`) puis une notification système dit si c’est fait.
  Une entrée déjà installée par Felis suit l’AppImage déplacée sans rien demander.
- Le workflow Linux AppImage construit le fichier avec electron-builder sur Ubuntu x64
  pour les PR du bureau et les publications. Pour le construire sous Linux avec Node 26,
  lancer `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm rebuild esbuild` puis
  `pnpm --filter @felis/desktop run package:linux` depuis la racine.
  Le résultat est dans `apps/desktop/release/felis-linux-x64.AppImage`.

## D-270 — Le guide de design de l'agent, sur le modèle de Claude Design (2026-12-16)

Tranche 27. La qualité de Claude Design vient de ses consignes, pas d'un autre modèle (relevé dans
`docs/tranches/27.md`). `artifacts:model.designGuide` est réécrit sur les mêmes ressorts : interdits
nommés un par un, direction affirmée dite en une phrase avant d'écrire, chiffres (tailles, contraste,
cibles, part de l'image), trois « cartes » imposées pour les sujets sans identité (tech, argent,
données, bureau), pas de remplissage, contexte d'abord, variantes sur des axes nommés, consignes de
mouvement, puis une relecture obligatoire de chaque plan avant de rendre la main. Le texte est le
nôtre : on n'y copie ni l'invite d'un autre produit ni son nom (règle 7 d'`AGENTS.md`). Les numéros
D-260 à D-269 sont laissés à la tranche 26, ouverte en parallèle.

Révision après un essai réel (deepseek-v4.1-flash, 2026-12-16) : la page de boulangerie évitait les tropes listés mais restait générique, avec des tics plus récents (sujet dessiné en SVG à dégradés, soleil derrière l'objet, boutons à ombre décalée, accroche en deux temps, faux noms « authentiques »). La règle 4 demandait elle-même de dessiner le sujet : elle l'interdit désormais au profit de la typographie, de la matière ou d'un motif tiré du sujet. La règle 2 exige une idée propre au sujet et une direction qui change la mise en page ; la règle 8 liste les nouveaux tics ; une règle 17 ajoute le test du nom (sans le nom, reconnaît-on ce lieu ?).

## D-271 — Pages d'un design (2026-12-16)

- `canvas.json` gagne `pages` (`[{ id, name }]`, 1 à 40, `id` en `[A-Za-z0-9_-]{1,40}`) et chaque
  plan un `page` facultatif. Sans `pages`, le design a une seule page implicite : les designs
  existants ne changent pas. Un plan sans `page`, ou dont la page n'existe pas, est sur la première.
- Un humain change les pages par une nouvelle forme de `POST /api/artifacts/:id/edits` :
  `{ version, layout: { pages, moves } }` (`moves` : `[{ file, page }]`). Le serveur relit l'index,
  refuse une page supprimée qui porte encore des plans, et publie une version, comme pour les notes.
  Rien n'est supprimé avec une page : on ne supprime qu'une page vide.
- L'agent crée ses pages en écrivant `canvas.json` ; le guide le lui explique.

## D-272 — Plein écran (2026-12-16)

Le plan seul (`Focused`) devient un vrai plein écran par l'API Fullscreen du navigateur, sur le
conteneur de l'éditeur ; sans elle (iPhone), il occupe toute la fenêtre. Un plan porte `expand:
"fill"` dans l'index quand c'est une page web : il prend alors la largeur de l'écran et défile. Les
autres sont mis à l'échelle (`transform: scale`) et centrés. Pas de nouvelle dépendance.

## D-273 — Animations : la frise passe par le script d'édition (2026-12-16)

Les plans restent du HTML statique (D-126) : le mouvement s'écrit en CSS (`@keyframes`,
`animation`, `transition`). Le script d'édition, déjà injecté dans chaque plan, pilote toutes les
animations par l'API Web Animations (`document.getAnimations()`) : il annonce `timeline` (nombre
d'animations, durée d'un tour : le plus grand `delay + duration × itérations`, une itération pour
les animations infinies, plafonné à 60 s), et obéit à `play`, `pause` et `seek` (temps en ms). Il
renvoie `time` au plus dix fois par seconde pendant la lecture. Une lecture en boucle repart de 0 à la
fin du tour. Rien n'est stocké : l'état de lecture vit dans l'éditeur.

## D-274 — Un jeu de départ tiré au sort pour chaque design (2026-12-16)

Laissé libre, un modèle retombe sur son goût moyen (même jaune chaud, même grotesque d'un design à l'autre). Idée reprise de Taste Skill (MIT), réécrite à notre façon sans copier ses fichiers : à l'entrée en mode création d'un design, le serveur tire au hasard (`node:crypto`) l'un de douze jeux écrits pour felis (`artifacts/design-deal.ts`) : une paire de polices Google Fonts, cinq couleurs (fond, encre, dominante, appui, accent) et un geste de composition (typographie géante, écran coupé, registre, affiche, bandes empilées, marge éditoriale). Le texte du tirage est dans les catalogues (`model.designDeal`, `model.designMoves`). L'humain, sa marque ou les cartes de la règle 3 restent prioritaires. Repris aussi dans le guide : boutons verbe + objet, deux actions au plus dans le premier écran, pas de légende sous les images, deux niveaux de boîtes au plus, pas de fondu au défilement partout, pause pour une boucle de plus de 5 s. La vérification du rendu à plusieurs largeurs reste pour une tranche suivante.

Complément (2026-12-16) : la règle 5 du guide fixe aussi les espacements : une échelle unique (4 à 128 px) en variables, l'écart dans un groupe au plus la moitié de l'écart entre groupes, 96 à 128 px entre sections sur ordinateur (64 au téléphone), un même écart par rôle, des alignements sur des colonnes partagées et des remplissages réguliers.

Complément (2026-12-16) : la règle 6 exige une densité homogène (charge visuelle comparable d'une section et d'une colonne à l'autre, vide seulement pour mettre un élément en valeur), et la relecture (règle 16) regarde chaque plan en entier pour repérer trous et amas.

## D-280 — Un tour en mode artefact va jusqu'à 150 étapes (2026-12-17)

Un tour s'arrête après 30 étapes de modèle (« relance un tour pour continuer »). Sur l'instance
de Teo, un design s'y est arrêté sans avoir publié de v1 : textures générées par script, serveur
local, captures, mesures au pixel. Deux réponses :

- dans une conversation où `begin_artifact` a été appelé (même règle que `create_artifact`), le
  plafond passe à 150 étapes, relu à chaque étape (`runs/step-cap.ts`). On garde un plafond : un
  modèle qui tourne en rond s'arrête seul au lieu de dépenser des crédits sans fin ; le bouton
  d'arrêt reste là pour le reste ;
- le guide de design demande de publier dès que les fichiers sont écrits, sans chantier autour
  (ni image fabriquée par script, ni serveur local, ni captures), puis de relire une fois.

## D-281 — Un design se fait sans détour ni bavardage (2026-12-17)

Essai de Teo : « une landing page Felis » avec sa DA, 21 minutes, aucun résultat. Relevé du tour :
4 minutes de réflexion, puis 10 minutes de terminal pour télécharger Geist, la réduire avec un
paquet npm et l'embarquer en base64 (la DA disait « embarquée, sans CDN ») ; un `create_artifact`
de 47 Ko refusé pour un `step` absent d'un réglage ; le second envoi coupé par le délai de
silence ; et l'erreur affichée sous chacun des six messages du tour.

- **Guide de design** (règle 15, six langues) : ni terminal ni ordinateur, polices liées (Google
  Fonts, `@fontsource` sur jsDelivr), jamais embarquées, même si une charte le demande (elle vaut
  pour le produit, pas la maquette) ; pas de fichier géant ; aucun compte rendu technique à
  l'humain pendant le travail.
- **`begin_artifact` sans plan** : le plan reste dans la réflexion du modèle. L'appel n'apparaît
  plus dans la conversation (sauf échec) ; l'annonce se réduit à une phrase sans détail technique.
- **`step` d'un réglage `range` facultatif** (1 par défaut) : un `canvas.json` refusé oblige le
  modèle à réécrire tous les fichiers.
- **Délai de silence entre deux morceaux : 300 s au lieu de 120.** Le premier envoi de 47 Ko a mis
  114 s sans un seul morceau : la passerelle d'OpenCode Go envoie les arguments d'un outil d'un
  bloc. Le premier morceau garde 180 s.
- **L'arrêt d'un tour s'affiche une fois**, sous son dernier message.
- **Largeur de la conversation** réglable sur la page d'un artefact (bord glissé, flèches, double-
  clic pour revenir à 380 px), gardée dans le navigateur.

## Identité de Felis dans le studio de chats (complément à D-206)

Le logo, le lanceur et les écrans web reprennent le chat noir classique et souriant
de D-206, dessiné par le studio. Les icônes conservent les fonds tramés jour et nuit.
Le logo cadre le haut du visage avec les yeux jaune ambré d’origine (#ffb347).
Le lanceur et les écrans web montrent le visage entier. Les icônes de la barre des
menus reprennent sa silhouette en monochrome et gardent les trois états (repos,
activité, question). Le lanceur dessine directement le chat du studio. Lors d’une
retouche de ce chat, régénérer aussi les exports SVG, PNG et ICNS.

### Rendu commun des chats

Le dessin et l’ordre des calques sont définis dans `apps/web/src/avatar/cat.ts`.
Les écrans utilisent `<AgentCat agent={agent} />` pour un agent, `MemberAvatar` pour
respecter la photo d’un membre, `FelisCat` pour Felis et `CatPreview` pour une
vignette fixe. `CatAvatar` reste disponible pour les apparences en cours d’édition.
Le canevas du bureau utilise les mêmes tracés, accessoires compris.

Après une retouche du dessin, lancer `pnpm icons` avec Chromium de Playwright installé.
La commande reprend la trame du favicon et applique le cadrage du logo au dessin
commun. Elle génère les SVG, les PNG et les états monochromes de la barre des menus.
Sur macOS elle recrée aussi les deux ICNS avec `iconutil` et le masque du Dock.
Playwright, déjà utilisé dans le dépôt, est aussi déclaré en développement côté web
pour reproduire le rendu du navigateur sans ajouter de moteur graphique.

## D-259 — Réinitialiser une instance nightly (2026-12-16)

- Sur une version nightly, l’administrateur voit sous le bouton de mise à jour « Réinitialiser
  l’instance ». Un dialogue dit clairement ce qui est effacé ; le bouton final reste bloqué
  5 secondes. Une version stable n’a ni le bouton ni la route.
- `POST /api/instance/reset` (administrateur, corps `{ "confirm": "reset" }`, 202) supprime
  d’abord, par les spawners, les ordinateurs des agents et les projets (conteneurs et volumes
  sont hors du dossier de données), puis :
  - **Docker** : dépose `reset.requested` dans le dossier de données et s’arrête ; Docker le
    relance, et au démarrage, avant d’ouvrir quoi que ce soit, le dossier est vidé (le marqueur
    en dernier, pour qu’un vidage interrompu reprenne). Le jeton du spawner et `FELIS_VAULT_KEY`
    sont hors du dossier : ils restent.
  - **App de bureau** : le serveur le demande à l’app (`{ ask: "reset" }` sur le port parent).
    L’app quitte l’instance sans la contacter, arrête le serveur et le spawner, efface `data/`,
    le compte local, le jeton d’installation et le lien de cet ordinateur, puis revient à l’écran
    du premier lancement. Le serveur téléchargé et le port restent.
- Les machines appairées perdent leur lien : elles s’appairent de nouveau après la
  réinitialisation.

## D-275 — Recherche et lecture web sans ordinateur (2026-12-16)

- Chaque agent a deux outils natifs, exécutés par le serveur, avec ou sans ordinateur :
  `web_search` (requête → pages trouvées : titre, adresse, date, extrait) et `web_fetch`
  (adresse → page en Markdown). Actions `web.search` et `web.fetch` dans `authorize()`, rangées
  parmi les actions sans effet : elles ne changent rien. Pas d’interrupteur par agent (choix de
  Teo) ; un nœud de workflow sans outils ne les a pas non plus. Les moteurs Claude et Codex les
  reçoivent par le pont, comme les autres outils de felis.
- Fournisseurs repris de ceux d’OpenCode : Exa, Tavily, Firecrawl, Parallel, TinyFish. Exa,
  Firecrawl, Parallel et TinyFish par leur serveur MCP officiel (client `@modelcontextprotocol/client`
  déjà présent, qui ouvre la session que TinyFish exige), Tavily par son API REST.
- Sans clé, la recherche passe par le point d’accès gratuit d’Exa (`mcp.exa.ai`, limité en
  débit). Ce quota est partagé par tous ses utilisateurs et refuse par à-coups : Exa est appelé
  comme le fait OpenCode, un seul `tools/call` sans session (une requête au lieu de quatre), et
  un refus pour quota est réessayé après 0,5, 1, 2, 4 puis 8 s, dans les 25 s de la recherche. Les accès « sans clé » d’OpenCode chez Tavily et TinyFish passent par des en-têtes
  propres à OpenCode : on ne s’en sert pas (règle 7), on s’annonce `felis`.
- Clés : table `web_search_key` (une par service et par workspace), valeur dans le coffre du
  workspace (comme les clés des modèles, pas le coffre d’une personne : l’agent cherche sans
  qu’un humain clique). Une clé est essayée par une vraie recherche avant d’être gardée. Ajout
  et suppression : droit `workspace` (`/api/workspaces/:ws/web-search/keys`).
- Ordre : les clés dans l’ordre d’ajout, puis Exa gratuit. Un échec (quota, clé refusée,
  service en panne, délai de 25 s) passe au suivant ; si tous échouent, l’agent reçoit la liste
  des services essayés, jamais le texte d’erreur (il peut contenir la clé).
- `web_fetch` : `undici` avec un `Agent` dont la résolution DNS refuse toute adresse non
  publique (`ipaddr.js`, plage `unicast` seulement) ; la vérification se fait à chaque
  connexion, donc aussi après une redirection et contre le DNS rebinding. Les adresses locales
  restent pour l’ordinateur. `http`/`https` seulement, pas d’identifiants dans l’adresse,
  30 s, 5 Mo, résultat coupé à 60 000 caractères. Contenu principal par `@mozilla/readability`
  sur `linkedom`, converti par `turndown`. User-agent `felis`. `linkedom` perd ce qui n’est pas
  dans un `<html><body>` écrit : `parse5` (parseur conforme, déjà dans l’arbre) ajoute d’abord
  les balises implicites. Texte décodé selon le charset de l’en-tête ou du `<meta>`, sinon UTF-8.

## D-276 — Devtools de conversation, nightly seulement (2026-12-17)

- Sur une nightly, l’administrateur de l’instance tape `/devtools` dans une conversation : une
  grande fenêtre façon onglet Network montre tout ce qui s’y est passé (maquette
  `docs/maquettes/devtools.html`, validée par Teo). Ni la commande, ni l’enregistrement, ni la
  route n’existent sur une version stable ; pas de version téléphone.
- **Types d’entrées** : `SYSTEM` (instructions), `TOOLS` (outils proposés), `CONTEXT` (ce que
  felis ajoute : mémoires, membres, projets, ordinateur, MCP injoignables, skills), `USER`,
  `AGENT` (message d’agent hors run), `RESPONSE`, `REQUEST` (un appel au modèle), `THINK`,
  `CALL`, `AUTH` (décision d’`authorize()`), `RESULT`, `IMAGE`, `ERROR`. `COMPACT` viendra avec
  la compaction, qui n’existe pas encore.
- **Enregistrement** : chaque appel au modèle d’un run à clé d’API (`streamStep`) écrit une ligne
  `devtools_step` (horaires, jetons du fournisseur dont cache et raisonnement, raison de fin,
  erreur, raisonnement) ; les instructions, la liste des outils, les pièces de contexte et chaque
  message envoyé ou reçu vont dans `devtools_blob`, adressé par son sha256 : un message renvoyé à
  chaque étape n’est stocké qu’une fois. Les images n’y sont gardées que par leur taille. Un échec
  d’enregistrement est journalisé et n’arrête jamais le run. Les runs des moteurs CLI (Claude
  Code, Codex) n’ont pas d’appels enregistrés : la fenêtre le dit.
- **Jetons par catégorie** : estimés (caractères / 4, 1 600 par image), puis ramenés au total
  donné par le fournisseur quand il le donne. La taille de la fenêtre de contexte n’étant connue
  nulle part dans felis, elle se règle dans la fenêtre devtools (128k par défaut, mémorisée par
  modèle dans le navigateur).
- **Route** : `GET /api/devtools/threads/:threadId` (administrateur de l’instance), montée
  seulement sur une nightly ; contrat `devtoolsTraceSchema` dans `@felis/shared`. L’export texte
  et JSON se fait dans le navigateur, depuis la même trace.
- Supprimer un fil supprime ses étapes avec ses runs ; les blobs qu’aucune étape n’utilise plus
  sont effacés au démarrage d’une nightly (`pruneDevtoolsBlobs`), avant tout appel au modèle :
  pas de nettoyage pendant qu’une étape s’enregistre.
- Couleurs des types et catégories : jetons `--c-*` du thème, en `light-dark()`, lisibles en
  thème clair comme en sombre (passés par `style` dans le SVG de la trame).

## D-278 — Les devtools aussi depuis les sources (2026-12-17, remplacée)

**Remplacée par le travail de `dev` (#68)** : Felis lancé depuis ses sources se déclare en version
`dev`, traitée comme une nightly (marque rouge « Développement »). `fromSources` est retiré.

D-276 réserve les devtools aux nightlies. Teo essaie les tranches avec l'app de bureau lancée
depuis un worktree : sa version est `0.0.0` (serveur) et ses pages n'ont pas de
`VITE_FELIS_VERSION`, donc pas de devtools là où il en a le plus besoin. Felis lancé depuis ses
sources (`dev` ou `0.0.0`, `fromSources` dans `@felis/shared`) enregistre donc aussi ses appels de
modèle et sert `/devtools`, toujours à l'administrateur seul. Une version publiée stable n'est
jamais `0.0.0` : rien ne change pour elle.

## D-279 — Un design sert de maquette à une app ou à du code (2026-12-17)

Teo veut qu'une application créée par un agent, ou une session de code, reprenne un design fait à
part. Un design lancé depuis le formulaire naît privé (conversation privée, D-121) : un agent ne le
voyait que dans cette conversation-là. Désormais, un agent atteint aussi un artefact privé quand le
tour a été demandé par son propriétaire (`run.requester_user_id`) dans une de ses conversations
privées avec un agent : création d'une app, session de code, autre conversation. Jamais dans un
salon ni dans une conversation entre agents : tous ceux qui y lisent verraient ce que l'agent en
dit (revue de #49). Un artefact de salon fermé reste lié à son salon (D-230). La description de `read_artifact` dit
qu'un design est une maquette dont on reprend jetons, structure et textes. Les moteurs Claude et
Codex reçoivent les mêmes outils que notre boucle : rien de plus à faire pour eux.

Dans l'en-tête d'un artefact : le sélecteur de version n'affiche que « Version n » (la date passe
sous chaque version, dans la liste) ; un design n'a plus d'onglets « Aperçu / Code ».

## D-277 — Devtools en direct, sur toute l’instance (2026-12-17)

- Les devtools ont deux onglets, **Direct** et **Historique**, et s’ouvrent sur Direct (choix de
  Teo, maquette `docs/maquettes/devtools-direct.html`). Direct montre, pour **toute l’instance**,
  ce que font maintenant les runs à clé d’API : raisonnement, texte, arguments d’outil qui
  s’écrivent, outil en cours, temps avant le premier jeton, vitesse, ce qui est parti au modèle.
  Un bouton « Arrêter » appelle l’annulation habituelle du run.
- **Rien n’est stocké de plus** : un `LiveHub` en mémoire (`apps/server/src/devtools/live.ts`),
  créé seulement sur une nightly, reçoit chaque morceau du flux par l’enregistreur de D-276, puis
  l’outil exécuté entre deux appels (`actOn`), et oublie le run à la fin de `runLoop` (gardant le
  dernier terminé pour l’état vide). Chaque bloc ne garde que ses 32 000 derniers caractères.
- **Route** : `GET /api/devtools/live`, administrateur d’une nightly, en Server-Sent Events. Chaque
  événement est un instantané complet (`devtoolsLiveSchema`), envoyé au plus toutes les 250 ms
  quand quelque chose change ; flux fermé après 5 min, le navigateur se reconnecte. Un
  instantané plutôt que des deltas : le client n’a rien à recoller après une reconnexion, et le
  volume reste petit pour un seul administrateur.
- **Visibilité** : un run n’apparaît que si l’administrateur lit sa conversation (mêmes règles
  que le chat, `readsThread`) ; « Arrêter » seulement s’il y écrit. Un message privé d’un autre
  membre reste donc invisible, même pour l’administrateur.

## D-282 — Prompt cache stable et allègement des schémas d’outils (2026-12-17)

- Les traces `/devtools` ont montré que les fournisseurs qui placent les outils après le prompt
  système (DeepSeek, OpenCode Go) perdaient ~25–30k jetons de cache à chaque tour (et même en plein
  milieu d’un run lors de l’auto-titrage du fil) à cause d’un nonce aléatoire, de la mémoire
  variable et du titre du fil placés dans `instructions`, et qu’Anthropic n’avait aucun point de
  cache explicite.
- Le prompt système (`instructions`) reste désormais **statique** d’un run à l’autre ; la liste
  des outils est triée par nom de façon déterministe ; le contexte variable par run (titre du fil
  figé au début du run, mémoire, ordinateur, roster, projets, serveurs injoignables) est injecté
  dans un bloc `<felis-context>` non persisté au début du dernier message utilisateur avant les
  étapes du run.
- L’étiquette mémoire `<memory-…>` est dérivée de façon déterministe par `(workspace, agent)` et
  les chevrons `<` / `>` sont neutralisés dans les souvenirs rendus pour empêcher toute évasion
  de balise sans casser le cache. Les messages humains de l’historique sont horodatés dans le
  fuseau du workspace (ce qui évite les appels Python pour connaître le jour de la semaine sans
  jamais invalider le cache).
- Pour Anthropic, `providerOptions.anthropic.cacheControl: { type: "ephemeral" }` est activé par
  défaut dans `apiKeyModel`.
- Schémas allégés : `draft_workflow` accepte le graphe en objet ou chaîne JSON validé ensuite
  strictement par `workflowDraftSchema` côté serveur (~13k caractères économisés à chaque tour) ;
  `ask_choices` omet `appearance` et `looks` hors naissance ; Playwright est réduit aux 14 outils
  de navigation essentiels sans répéter `browserHint` 24 fois.

## D-283 — Accueil par l'agent personnel (2026-12-16, tranche 26)

- **Ordre** : compte (ou profil sur l'app Mac), fournisseurs, puis naissance du premier agent, **toujours
  personnel** (l'étape « personnel ou workspace » disparaît de l'accueil). Les fournisseurs restent dans l'espace
  personnel : un agent l'habite, donc rien n'est déplacé (D-209).
- **Proposition de workspace** : une carte `workspace` dans le fil. Pendant l'accueil, le serveur la poste lui-même
  au nom de l'agent dès que la carte de profil est appliquée (texte du catalogue, aucun appel au modèle, rien
  d'aléatoire). Plus tard, un agent la propose avec l'outil `propose_workspace`, inoffensif comme toute carte
  (rien n'existe avant le clic). Qui peut lire le fil y répond (`POST /api/workspace-cards/:messageId`) et crée
  ainsi **son** workspace (même chemin que « Nouveau workspace », `createSharedWorkspace`) : rien ne se crée pour
  quelqu'un d'autre. Ses comptes de fournisseurs personnels sont **prêtés** au workspace créé (D-213), sans être
  déplacés. La carte garde le choix (`outcome` : créé ou refusé) ; une seconde réponse est refusée (409).
- **Cartes de lieu** : outil `show_place({ place })`, `place` pris dans une liste fermée (schéma zod partagé :
  onglets des paramètres du compte et du workspace, pages du workspace). Le front traduit le lieu en route ; un lieu
  de workspace s'affiche grisé lorsqu'aucun workspace n'existe (les droits restent vérifiés par l'écran ouvert). Pas
  d'URL libre : un modèle ne peut pas fabriquer un lien.
- **Visite** : entièrement côté front, étapes fixes dont les textes sont dans le catalogue `onboarding` (gratuit,
  instantané, identique pour tous). Les éléments visés portent `data-tour="<étape>"`. La bulle est un
  `@radix-ui/react-popover` ancré sur l'élément (placement et collisions gérés par Radix, déjà employé pour les menus),
  le halo est un calque CSS. Elle démarre à l'arrivée dans la conversation privée, sur le marqueur d'arrivée déjà
  posé par l'accueil sur cet appareil (`felis:arrival`), qu'elle efface ; « Revoir la visite » (menu du profil) la
  relance. Rien n'est stocké sur le compte : la visite ne sert qu'à l'inscription, et un compte existant ne la voit pas
  surgir après une mise à jour.
- **Skill intégrée `felis`** : livrée avec le serveur (`apps/server/src/skills/builtin/felis/<langue>.md`, français
  d'abord), offerte à tout agent, de workspace comme personnel, dans la langue du workspace. Lecture seule : son nom est
  réservé, une skill de workspace ne peut ni la masquer ni l'écraser. Elle est la référence de l'agent pour expliquer
  Felis et pour guider une configuration ; elle se met à jour avec chaque version.

## D-284 — Carte « Créer un workspace ? » qui montre ce qu'on y gagne (2026-12-17, tranche 26)

- **Choix de Teo (UX)** : la carte présente surtout l'organisation du travail avec **plusieurs agents** (les
  autres personnes viennent en plus). Quatre vues, Agents, Salons, Tâches, Équipe, qui défilent toutes les 6 s
  (pause au survol ou au focus, rien avec `prefers-reduced-motion`) et quatre onglets pour choisir. Toute la carte
  prend la couleur adoucie de la vue affichée, avec un fond en dithering (`fade-down long`).
- **Aperçus** : chaque vue montre un écran de Felis en miniature (`workspace-tour-*.tsx`). Ce sont des copies
  statiques du balisage des vrais écrans (messages, tableau, page Agents, organigramme) avec les mêmes classes et
  les vrais chats (`CatAvatar`), réduites par une mise à l'échelle CSS. Pas les vrais composants : ils dépendent de
  leurs requêtes, du glisser-déposer et du routeur. Une capture d'écran se voyait et ne suivait ni le thème ni la
  langue. Les exemples (« Studio Lune ») sont dans le catalogue `chat` ; la personne qui lit joue son propre rôle
  (nom et chat de `/api/me`). L'aperçu est `inert` et `aria-hidden` : le texte de chaque vue suffit aux lecteurs
  d'écran.
- Le message d'accueil de l'agent et la consigne de `propose_workspace` parlent d'abord de plusieurs agents.

## D-285 — Gateway : parler à ses agents depuis les messageries (2026-12-16)

Maquette : `docs/maquettes/gateway.html`. Modèle étudié : la gateway de Hermes Agent (Nous
Research) : un seul processus, un adaptateur par plateforme, sessions par chat, refus par défaut,
appairage par code, commandes slash, boutons d’accord natifs.

- **Sessions et présence.** Chaque chat conserve un numéro par fil ouvert dans Gateway.
  La reprise est limitée au chat d’origine afin de ne pas exposer les autres conversations
  du membre. Les annonces de connexion et de déconnexion restent privées.
- **Envoi de fichiers.** L’action `computer.send` passe par `authorize()`. Seul le spawner lit
  les octets de l’ordinateur. Le modèle indique le chemin, sans choisir le destinataire ni
  recevoir les données binaires. Gateway utilise les pièces jointes du réseau et, à défaut,
  un lien authentifié vers le fichier du fil.
- **Mise en forme Telegram.** Le serveur utilise `marked` (MIT), déjà présent dans le dépôt,
  pour lire le Markdown et envoyer des entités Telegram. Les positions UTF-16 sont recalculées
  après découpage des réponses longues. Le HTML brut reste du texte.
- **Un service `gateway` dans le serveur felis**, un adaptateur par messagerie derrière une même
  interface (recevoir, envoyer, fichiers, boutons, indicateur de frappe). Chaque chat externe
  devient une conversation felis de l’agent, visible et continuable dans l’app.
- **Réglage par workspace** (onglet « Gateway » des paramètres) : la connexion, l’agent qui
  répond, le comportement dans les groupes. **Par membre** : son compte relié et l’endroit où ses
  agents le préviennent.
- **Refus par défaut.** Une identité externe ne parle à un agent qu’une fois reliée à un membre,
  par un code à usage unique (10 min) que le membre envoie lui-même depuis ce compte. Les actions
  passent par `authorize()` avec les droits de ce membre. Les inconnus ne reçoivent rien.
- **Discord** : la liaison attend la connexion effective du bot. Les comptes liés peuvent
  lui écrire en privé. Avec la règle par mention, un gestionnaire du workspace peut activer
  les réponses sans mention dans le salon ou le fil courant (`/here`) et retirer cette exception
  (`/unhere`). Les identifiants sont conservés dans la configuration de la connexion. La règle
  « jamais » reste prioritaire.
- **Jetons au coffre** (`gateway-<messagerie>`), jamais dans le contexte d’un modèle.
- **Outils hors de felis** : tout reste disponible sauf l’interface générative (remplacée par
  des questions en texte), la prise en main de l’ordinateur, le canevas de design et le
  déverrouillage du coffre ; l’agent crée l’artefact ou prépare l’action et envoie un lien vers
  felis. Accords : boutons natifs quand la messagerie en a, sinon « oui » / « non ».
- **Bibliothèques pressenties** (licences permissives, à confirmer à l’implémentation) : grammY
  (Telegram, long polling), discord.js (Discord), `@slack/bolt` en Socket Mode (Slack, sans
  adresse publique), matrix-bot-sdk avec chiffrement (Matrix), Baileys pour WhatsApp, connecté **avec le seul numéro**
  (code d’appairage tapé dans WhatsApp, QR code en option, annoncé comme `felis`) ou l’API Cloud de Meta par `fetch`, et pour iMessage l’app Mac felis
  (lecture de la base de Messages, envoi par automatisation), sans serveur tiers.
- **Agents WhatsApp (bêta de Meta, repérée en sept. 2026)** : prévus comme quatrième méthode
  WhatsApp. Le membre crée l’agent dans les réglages de WhatsApp (nom, photo), copie sa clé API et
  la colle dans felis (coffre, `gateway-whatsapp-agent-<membre>`). Connexion personnelle : seul ce
  membre lui parle, pas de groupes, fil non chiffré de bout en bout, 5 agents par compte. Un
  membre sans droit sur la Gateway peut en ajouter une pour lui-même. Meta n’a encore publié
  aucune documentation développeur : l’adaptateur attend sa sortie, les autres méthodes restent
  la voie normale.
- **Conséquence d’usage signalée à Teo** : WhatsApp sans API officielle peut faire bloquer un numéro
  (numéro à part conseillé) ; l’API Business demande un compte Meta et une instance joignable
  depuis Internet ; iMessage demande un Mac allumé.

## D-286 — iMessage par Photon (Spectrum Cloud), en plus du pont Mac (2026-12-17)

- **Deuxième méthode iMessage** : la connexion iMessage choisit son mode, `mac` (pont local
  actuel, aussi pour `default`) ou `photon`. Le pont Mac reste inchangé ; Photon évite d'avoir un
  Mac allumé et ne demande aucune adresse publique.
- **Bibliothèque** : `@spectrum-ts/core` et `@spectrum-ts/imessage` 12.18.0 (Apache-2.0), SDK
  officiel de Photon. On n'installe pas le méta-paquet `spectrum-ts`, qui tire aussi Slack,
  Telegram et WhatsApp. Le SDK ouvre un flux gRPC sortant vers Spectrum Cloud.
- **Réglages** : identifiant du projet Photon dans la config de la connexion
  (`photonProjectId`), secret du projet au coffre (`projectSecret`, via `writeSecrets`). Les
  messages texte entrants sont traités ; les messages sortants et les autres types de contenu
  sont ignorés. Pas de reprise des messages manqués (pas de `fileCursorStore`) pour l'instant.
- **Limites de la ligne partagée** : la personne doit écrire la première au numéro fourni par
  Photon, et seules les conversations directes sont possibles sur cette ligne. Aucun nom
  d'application n'est configurable dans le SDK à ce jour : rien n'imite un client officiel.

## D-287 — Modèle affiché par les commandes Gateway

Pendant une réponse, `/status` affiche l’agent et le modèle enregistrés au démarrage du run.
Au repos, comme pour `/new` et `/agent`, il lit le modèle configuré pour le prochain message.
Si le fichier est illisible, la commande confirme quand même le changement et signale que le
modèle est indisponible. L’aide reprend les descriptions des commandes natives.

## D-290 — Mémoire portable et bibliothèque propre aux agents personnels (2026-12-18)

- **Choix de Teo (UX)** : chaque agent personnel possède, indépendamment des workspaces, **sa propre
  mémoire courte** et **sa propre bibliothèque de notes Markdown**, consultables et modifiables aux
  deux endroits : sur la fiche de l'agent (onglets *Mémoire* et *Bibliothèque*) et dans « Mon espace ›
  Bibliothèque ». Dans un salon d'un workspace partagé, même quand son propriétaire lui parle,
  l'agent personnel garde sa mémoire courte perso mais n'accède qu'à la bibliothèque du workspace
  (pour ne pas fuiter des notes privées dans un salon partagé) ; pour un autre humain, tout ce qui
  est personnel reste masqué.
- **Bibliothèque d'agent personnel** : stockée dans `data/agents/<agentId>/library/` au même format
  Obsidian (wikiliens, rétroliens, graphe, `.trash`) et indexée dans les mêmes tables SQLite FTS5
  (`library_fts` et `library_file`) sous la clé `agent:<agentId>`, avec déclencheur de nettoyage
  `AFTER DELETE ON agent` (`library_agent_cleanup`). Un type `LibraryTarget` (`string | { kind: "workspace" | "agent", id }`)
  unifie magasin, verrou, renommage, corbeille et index sans migration de schéma.
- **Outils et mentions** : en conversation privée avec son propriétaire (`isOwnPrivateThread`), les
  quatre outils de bibliothèque (`search_library`, `read_note`, `write_note`, `delete_note`, toujours
  sous `authorize()`) ainsi que les mentions `#note` et l'autocomplétion `#` ciblent la bibliothèque
  personnelle de l'agent au lieu d'être refusés (amende D-112). Hors conversation privée, ils ciblent
  uniquement la bibliothèque du workspace courant.
- **Mémoire courte portable et sécurité** : nouvelles routes `/api/agents/:id/memories` et
  `/api/agents/:id/library/*`, réservées au propriétaire de l'agent personnel (`owner_user_id === userId`).
  La vue mémoire d'un agent personnel montre et modifie **tous** ses souvenirs propres à son domicile,
  qu'ils puissent voyager ou non ; la migration 0094 rend voyageurs les souvenirs pris en
  conversation privée avant D-290 (ancienne portée `person`, restés à `travels = false`).
  En conversation privée, tout `remember` (y compris portée `person`) s'enregistre comme souvenir
  personnel portable (`travels = true`) ; en déplacement dans un autre workspace pour son
  propriétaire, l'agent peut oublier (`forget_memory`) un souvenir personnel emporté, mais un étranger
  ne le peut jamais. Durcissement sur `/api/workspaces/:ws/memories` : les souvenirs `travels = true`
  d'un agent personnel sont désormais invisibles et inaccessibles aux autres humains du workspace
  d'origine.
## D-288 — Première installation serveur automatisable (2026-12-18)

- Python 3 standard en mode isolé permet de valider les paramètres et d’appeler Compose sans
  interpréteur de commandes, sans installer Node sur l’hôte. Le plan JSON est hors ligne,
  `--check` interroge Docker et seul `--apply` installe. Le script ne provisionne pas l’hôte.
- La commande du guide vérifie le SHA-256 du script avant exécution. Le script vérifie celui
  du manifeste Compose publié à une révision précise. À chaque évolution de Compose, actualiser
  révision et empreinte dans le script, puis empreinte du script dans le guide. Les README
  suivent le guide de `main`, avec repli sur `dev` uniquement en cas de 404 avant la première
  publication. Le script vient de la même branche que le guide. Une erreur de vérification
  interrompt toujours l’installation.
  Les tags des images restent ceux du canal choisi.
- Une seule installation neuve par moteur local. Le dossier privé, le projet, les volumes, le
  réseau et le port sont contrôlés pour éviter une reprise implicite. Aucun nettoyage automatique
  en cas d’échec. La reprise est documentée dans [le guide](installation.md).
- Le premier compte reste au propriétaire. L’installateur ne consulte pas les journaux
  contenant le lien et ne reçoit aucun secret. Un agent disposant du socket Docker conserve
  cependant les pouvoirs d’administration de l’hôte.

## D-289 — Sur l'app Mac, « Ce serveur » et ce Mac ne font qu'un : « Ce Mac » (2026-12-18, hors tranche)

Retour de Teo : sur l'app Mac, la page des machines (et la page État) montrait deux ordinateurs
pour un seul Mac. « Ce serveur » est le Docker Desktop du Mac (les projets isolés) et
« Teos-MacBook-Air » est le même Mac relié par l'app (D-202 : les agents travaillent dans ses
dossiers). Choix d'UX de Teo : une seule ligne.

- **Qui sait que c'est le même ordinateur** : l'app Mac, qui garde le lien de ce Mac dans
  `macs/local/link.json`. Elle donne ce chemin au serveur qu'elle lance
  (`FELIS_HOST_LINK_FILE`). Le serveur le relit à chaque liste des machines et renvoie
  `hostDeviceId`, seulement si cette machine existe encore et qu'elle est bien un ordinateur
  relié. Une instance Docker ou lancée à la main n'a pas ce fichier : rien ne change pour elle.
  Écartés : deviner par l'adresse de la connexion (un tunnel ressemble aussi à une connexion
  locale) ou comparer les descriptions des machines (fragile).
- **Rien ne change dans la base** : les deux machines restent, car un projet tourne soit dans
  Docker, soit dans un dossier. Seul l'affichage les regroupe.
- **Affichage** : une carte « Ce Mac » (mesures du Mac), avec ses deux façons de travailler,
  « Isolé, avec Docker » et « Dans tes dossiers », chacune avec son état. Dans le choix de la
  machine d'un projet et dans les listes de projets : « Ce Mac · Isolé, avec Docker » et
  « Ce Mac · Dans tes dossiers ».

## D-287 — Consommation des fournisseurs et refonte des paramètres (2026-12-18, tranche 29)

- **Prix publics** : le prix API d'un modèle vient du catalogue models.dev (`https://models.dev/api.json`, MIT),
  téléchargé au démarrage avec l'en-tête `User-Agent: felis` et gardé 24 h dans `<dataDir>/models-dev.json`. Sans
  réseau, on garde le cache ; sans cache, le coût vaut `null` et l'écran le dit. Les prix saisis sur un compte par
  clé passent avant ceux du catalogue. Les délégations (`provider_usage`) ne sont chiffrées qu'avec les prix saisis.
- **Prix d'un abonnement** : la colonne `provider.monthly_price` (migration `0095_subscription_price`). « Payé »
  vaut la somme des abonnements au prorata de la période plus le coût des clés API. « Économisé » compare ce montant
  à la valeur API. S'il manque le prix d'un abonnement, « Payé » vaut `null` : on ne devine pas.
- **Abonnement partagé** (revue de la PR #73, tranche laissée à Claude par Teo) : un compte prêté par son espace
  personnel prend le prix mensuel saisi sur le compte d'origine. S'il sert à plusieurs endroits, chacun paie la part
  de ses tokens sur la période, pour que l'espace personnel et les workspaces ne comptent jamais deux fois le même
  prix ; un abonnement inutilisé reste à la charge de son propriétaire.
- **Fuseau horaire** : les jours, les mois et la carte de chaleur se lisent à l'heure du workspace
  (`workspace.timezone`, comme l'usage des ordinateurs), pas à celle du serveur ; le rapport donne ce fuseau et la
  page s'en sert pour ses libellés.
- **Personnes** : le rapport (`GET /workspaces/:ws/usage?range=7d|30d|month|year`) classe les personnes par membre
  du workspace, car le front ne connaît que les membres. `null` correspond aux initiatives des agents. Un ancien
  membre garde un identifiant qu'aucun membre n'a, et s'affiche « Ancien membre ».
- **Paramètres** : même cadre que la Gateway (menu groupé à gauche, page à droite, cartes). Fournisseurs devient
  quatre sous-onglets (`?tab=usage|accounts|machines|search`), parce qu'une seule page était trop longue (choix de Teo).
- **Graphiques** : les aires empilées sont remplies en dithering ordonné (Bayer 4×4, pixels de 2 px) sur un canvas,
  pas en dégradé (choix de Teo). Les couleurs des séries, `--series-1..4`, ont été vérifiées en clair et en sombre.
  Dans le thème clair, le contraste est faible : le détail chiffré, toujours affiché à côté du graphique, compense.

## D-291 — Activité personnelle et liens de résultat (tranche 31)

« Aujourd’hui » réutilise le panneau pour les demandes en attente et les travaux en cours.
Les questions à choix ou à réponse libre utilisent le champ de saisie du fil directement dans
« Aujourd’hui ». Le serveur vérifie les droits à l’envoi dans le fil d’origine. Les demandes
d’autorisation et les choix d’apparence s’ouvrent dans le fil pour conserver leur contexte.
Pour les nouvelles, `GET /api/panel/activity` examine les 200 derniers messages candidats
par espace sur sept jours, puis vérifie la lecture de chaque fil. Ce plafond peut omettre
des messages plus anciens dans un espace chargé. Le début du jour suit l’heure du lecteur.

La vue retient la dernière réponse ou mention par conversation et deux sujets par agent
pour le reste de son activité. Chaque sujet ouvre son propre fil. Après contrôle des accès,
le serveur ne transmet pour le résumé que les catégories connues des actions terminées
avec succès, sans argument ni résultat d’outil. Le client cite une phrase du dernier extrait
visible (240 caractères au plus), accompagnée de deux catégories au maximum pour le sujet.
Cette synthèse locale n’appelle aucun modèle. Une action réussie ne garantit pas que la tâche
est terminée. Les demandes en attente ne sont affichées qu’une fois et l’historique garde le détail.

Le bilan d’objectif garde le rapport complet. Faute de liste de livrables dans les données,
les raccourcis reprennent les liens Markdown HTTP et HTTPS du rapport. L’effort est exprimé
en tours, seule mesure disponible sur la fiche.

## D-293 — Personnes et permissions : membres sans compte, droits par rôle (2026-12-19)

Les invités Telegram (code distinct, discussion sans outils) sont retirés de la tranche 28 :
ils formaient un second système à côté des membres, des rôles et d’`authorize()`.

- **Une personne est un membre**, même sans compte felis. Un membre sans compte n’a ni mot de
  passe ni passkey : il existe par les comptes de messagerie reliés, sur n’importe quelle
  plateforme de la Gateway, avec le code à usage unique déjà en place. Il peut réclamer un vrai
  compte plus tard (choix de Teo).
- **Règle unique** : un agent qui agit pour une personne ne fait jamais plus que ce que cette
  personne a le droit de faire. `authorize()` croise les droits de l’agent et ceux du demandeur.
- **Les droits viennent des rôles** du workspace (D-244, rôles façon Discord ; D-228, droits des salons), avec des rôles
  prêts à l’emploi pour les cas courants.
- **Accords** : une action sensible demandée par une personne part à ceux qui ont la permission
  de trancher, par leur messagerie ou dans felis (choix de Teo).
- **Agents personnels** : jamais partagés. On partage un agent de workspace (choix de Teo).
- **Inconnus** : en privé, une explication pour se relier, au plus une fois par heure et par
  compte ; rien dans les groupes.
- Travail prévu dans une tranche dédiée, maquette d’abord. Cible : usage personnel (famille) et
  professionnel (équipe, clients).

## D-294 — Revue d'inactivité et résumés structurés automatiques (2026-12-20)

- **Choix de Teo (UX)** : au bout de quelques minutes d'inactivité, un agent passe en statut dédié **« Fait le point »** (`reviewing`), parcourt uniquement les résumés mis à jour des fils ayant des points encore ouverts (sans compter les simples politesses *« merci »*, *« ok »*, *« pas de soucis »*), explore en profondeur seulement si utile, et reprend directement **dans le fil concerné**. Le mode est réglable par agent (`discreet` par défaut, `active`, `off`), et l'agent peut proposer de le changer par une **carte en 1 clic** (`propose_idle_review`) pour ne jamais toucher seul à sa zone de pouvoir.
- **Discret par défaut, mais mis en avant (choix de Teo)** : le mode actif ne démarre pas tout seul (il reprend des fils sans qu'on le lui demande). En mode discret, quand la revue trouve un fil que l'agent pourrait faire avancer seul (`canContinueAlone`), le serveur y écrit, au nom de l'agent et sans appel au modèle, un court message nommant le premier point ouvert, avec la carte « Activer / Non / Ne plus proposer » (« Ne plus proposer » tout à droite). « Non » refuse cette carte seulement : la proposition revient, au plus une fois par jour et par agent. Seul « Ne plus proposer » l'arrête pour de bon (`idle_review_state.offers_stopped_at`).
- **À côté de D-215** : le résumé d'inactivité (après 3 min de calme par fil) vit dans ses propres colonnes (`thread.digest_json`, `digested_message_id`, `digested_at`) et n'écrit jamais `summary`, `summarized_at` ni `summarized_through`, qui restent au résumé de session demandé et au compactage. Il dépense les tokens du fournisseur de l'agent seulement quand un fil a de nouveaux messages humains substantiels **de moins de 24 h** : l'historique d'avant la mise à jour n'est jamais résumé en masse. Les fils qui ne reçoivent que des politesses ou des réponses de l'agent avancent leur curseur sans appel au modèle (0 token).
- **Garde-fous** :
  - `list_recent_sessions`, `read_thread` et `resume_thread` ne sont offerts et acceptés que dans le fil caché de revue/heartbeat. Ils ne voient que les fils lisibles à la fois par l'agent **et** par l'humain de ce fil caché : une revue faite pour Alice ne lit ni ne reprend la conversation privée de Bob avec le même agent. `list_recent_sessions` et `read_thread` sont déclarés dans `readsOutside` (D-096) et les résumés sont encadrés par `<thread-digests>` comme données non fiables.
  - `resume_thread` passe par `authorize()` (refusé hors fil de revue, en mode `discreet`/`off`, ou en mode plan), avec pause d'1 h et plafond de 3 reprises/jour par fil (en mémoire : remis à zéro au redémarrage, la pause d'1 h reste en base).
  - Un échec de résumé applique un backoff exponentiel et abandonne après 3 tentatives sur le même message ; les tours de revue tournent sans bloquer la boucle `tick()` des autres agents.

## D-295 — Journal des actions des agents (2026-12-20, tranche 32, PR 2)

Conception du plan `docs/tranches/32/02-journal.md` ; choix pris en route :

- **Deux sources, une vue.** Les appels d'outils restent dans `tool_call` (pas de copie) ; les
  changements dans felis vont dans `activity_entry`. La vue fusionne les deux par date, 50 lignes
  par page, curseur opaque (date et identifiant préfixé `tool:` ou `change:`). Un appel d'outil qui
  a écrit une entrée n'apparaît qu'une fois, sous la forme du changement.
- **Ajout seul garanti par la base** : un déclencheur SQLite refuse tout `UPDATE` de
  `activity_entry`. Pas de déclencheur sur `DELETE`, pour que la suppression d'un workspace
  emporte encore ses lignes. Aucune route n'écrit, ne modifie ni ne supprime (test).
- **Types de cette PR** : Outil, Commande (`bash`, `python`), Refusé, Agenda, Bibliothèque et
  **Mémoire** (ajouté : les souvenirs que l'agent retient, modifie ou oublie sont des changements
  dans felis). Fiche et Envoi arriveront avec leurs PR.
- **« Ce qui l'a permis »** : type structuré `{type: rule | role | approval | confidence}`. `rule`
  (ajouté) = les propres droits de l'agent, ce que disent tous les changements de cette PR ;
  `approval` = le membre qui a répondu à la carte d'accord (`tool_call.decided_by`), affiché
  « Refusé par » sur une ligne refusée.
- **Demandeur** : `run.requester_user_id` (D-226) ramené au membre du workspace.
- **Visibilité** : admin = propriétaire ou rôle avec le droit `workspace` ; il voit tout. Un membre
  voit ce qui a été fait pour lui et ce qu'ont fait ses agents personnels. L'onglet Journal est
  ouvert à tout membre, le serveur filtre.
  Exception, pour tous, admins compris : une conversation privée d'un autre humain (DM, D-121)
  ne se lit pas par le journal, ni ses appels d'outils ni les changements qu'ils ont faits.
- **Secrets** : `recordChange` masque chaque chaîne (registre des secrets) avant l'écriture ; la
  lecture masque encore les entrées et résultats des appels d'outils. Le coffre expose pour cela
  `vault.mask()`, en lecture seule. Avant/après d'une note : 4 000 premiers caractères.
- **Filtre de période** : 24 h, 7 jours, 30 jours ou tout.
- **Export** : `GET …/activity/export?format=csv|json`, 10 000 lignes au plus, avec les filtres
  de la vue. CSV écrit par **`csv-stringify`** (MIT, projet `csv` d'Adaltas, très utilisé) plutôt
  qu'un échappement maison.

## D-296 — Personnes sans compte (2026-12-20, tranche 32, PR 1)

Conception du plan `docs/tranches/32/01-membres.md` (D-293) ; choix pris en route, d'après la
maquette `docs/maquettes/personnes-permissions.html` :

- **Membre sans compte** : `member.display_name`, ni `user_id` ni `agent_id`. La contrainte
  `member_single_identity` devient : au plus une identité, et une identité **ou** un nom.
  Migration `0101_people_members` (reconstruction de la table `member`).
- **Ajouter une personne** demande le droit `workspace`. Le rôle choisi est donné tout de suite.
- **Code de liaison** : 24 h comme la maquette (le plan disait 10 min), mais au format
  `ABC-1234` du jumelage (D-285) et non 4 chiffres, trop faciles à deviner. Usage unique ;
  valable sur **toute** connexion partagée du workspace (`owner_member_id` nul). « Nouveau code »
  annule le précédent et sert à relier une deuxième messagerie au même membre. Table
  `member_code` (rangée dans `gateway-schema.ts`), code haché, comme les codes de jumelage.
- **Se faire un compte** (suit la maquette, plus récente que le plan) : la personne écrit
  « mon compte » à l'agent en privé, reçoit un code à **6 chiffres** valable 10 min, le tape
  dans les réglages de son compte felis, voit l'aperçu (nom, workspace, rôles, messageries) puis
  « C'est moi ». Le membre garde son nom, ses rôles et sa date d'arrivée ; `member.user_id` est
  rempli. 5 essais par 10 min et par compte ; refusé (409) si le compte est déjà membre du
  workspace. La proposition par l'admin depuis la fiche viendra avec la PR 5.
- **Demandeur d'un run** : `run.requester_member_id` s'ajoute à `requester_user_id` (rempli par
  la migration). `speakerIn` ne saute plus les humains sans compte : avant, dans un groupe, la
  demande d'une personne sans compte était attribuée à l'humain précédent. Le journal (D-295)
  filtre désormais sur le membre.
- **Limites jusqu'à la PR 4** : une personne sans compte ne décide pas les cartes d'accord, ne
  répond pas à un run en attente et ne déclenche pas le compactage automatique ; `/limits` lui
  répond « indisponible ».
- **Affichage** : poignée vide pour un membre sans compte ; la liste des membres montre « Pas de
  compte » et ses messageries ; le menu de mention l'ignore.

## D-297 — Ce que les agents font pour chaque rôle (2026-12-20, tranche 32, PR 3)

Conception du plan `docs/tranches/32/03-permissions.md` ; choix pris en route :

- **Stockage** : `agent_group.for_them` (JSON validé par `forThemSchema`, `packages/shared/src/for-them.ts`).
  Un rôle sans valeur (créé avant) et un membre sans rôle valent « Famille » (`defaultForThem`).
  Une équipe d'agents n'a pas de « pour eux ». Plusieurs rôles : le plus permissif, ligne par ligne.
- **Rôles proposés** à la création : Famille, Lecture seule, Admin, Associé, Collaborateur, Client
  (trois profils : admin, membre, lecteur, valeurs de la maquette).
- **`talk`** ne vaut que Oui ou Non (comme `pay` ne vaut que Demander ou Non) : « demander pour
  parler » n'a pas de sens tant que les accords ne sont pas routés. Non → le run s'arrête sur une
  erreur expliquée, l'agent ne répond pas.
- **Règle unique** : `authorize()` prend le plus strict entre le verdict de l'agent et celui du rôle.
  Le demandeur vient du run (`run.requester_member_id`) par `AsyncLocalStorage` ouvert dans
  `runAgent` (et autour d'une exécution après accord) : aucun des ~30 appels d'`authorize()` ne
  peut l'oublier. Agents personnels, workflows et battements : pas de demandeur, rien ne change.
  Le propriétaire du workspace : tout.
- **Actions → lignes** (`permissions/requester.ts`) : `others` ← lire les conversations ; `create`
  ← écrire une note, un artefact, un skill ; `receive` ← envoyer un fichier de l'ordinateur dans la
  conversation ; `send` ← tout outil MCP qui n'est pas en lecture seule (il agit à l'extérieur) ;
  `delete` ← supprimer une note (nouvelle action `library.delete`) ; `calendar` ← l'agenda ; `web`
  ← recherche et lecture web ; `computer` ← ordinateur, écran du Mac, projets, délégation ;
  `vault` ← liste des identifiants ; `manage` ← agents, rôles, workspace, propositions de serveurs.
  `mailread`, `mailsend`, `remind`, `pay` : enregistrés, appliqués par la PR 8.
- **`docScope: mine`** : jusqu'à la PR 6, aucune note de la bibliothèque n'est lue pour la personne.
- **Accord demandé par le rôle** : l'appel garde `tool_call.ask_from = 'role'` (migration
  `0102_role_for_them`). Seul le **propriétaire** du workspace le tranche, jamais la personne ;
  « Toujours » vaut « une fois » (il ne change pas l'agent). Un outil interne (bibliothèque,
  agenda, web) ne sait pas attendre : un « Demander » du rôle y devient un refus que l'agent
  explique (« le propriétaire doit le faire ou changer ton rôle ») ; la PR 4 les fera attendre.
- Donner « Gérer le workspace » à un rôle demande soi-même ce droit.
- Après revue Codex : le demandeur est relu en base à chaque appel d'outil (`actOnCall`, appels
  des CLI) : un processus Codex partagé ne peut pas porter le contexte d'un autre run. « Toujours »
  ne répond jamais à une demande du rôle ; un message de la personne (ou de quiconque sauf le
  propriétaire) ne la refuse pas, le run continue d'attendre. Un « Demander » sur une délégation
  vaut refus (elle ne peut pas démarrer après coup). Élargir `manage` (création d'un rôle comprise)
  demande le droit workspace.

## D-300 — Fichiers lus, notés et retrouvés (2026-12-20, tranche 32, PR 9)

- **Lecture du texte** : `unpdf` 3.1.0 (MIT, pdf.js sans navigateur), `mammoth` 1.13.1 (BSD-2,
  `.docx`), `tesseract.js` 7.0.0 (Apache-2.0) avec `@tesseract.js-data/fra` et `eng` : la
  reconnaissance de texte marche hors ligne, aucune image ne sort de la machine. Poids ajouté à
  l'image `felis` : environ 75 Mo (cœur WebAssembly de Tesseract 43 Mo, langues 20 Mo, le reste
  quelques Mo) ; l'image reste sous l'objectif de 300 Mo à surveiller.
- **Rangement** : `documents/<nom>` + note compagnon `documents/<nom>.md` (en-tête `file`,
  `media_type`, `type`, `date`, `source`, `summary`, `data`, `read` ; corps : les notes signées).
  L'onglet Notes ignore `documents/`. Texte lu dans `document_text` (migration `0103`).
- **File de lecture** : un fichier à la fois dans tout le serveur, reprise des fichiers en attente
  au démarrage. Puis une **lecture par l'agent** sans outil (`askWithoutTools`, texte tronqué à
  20 000 caractères) : un appel court au fournisseur du workspace par fichier ajouté. Agent
  lecteur : l'agent personnel pour sa bibliothèque, sinon le plus ancien agent actif du workspace.
- **Index** : tables `document_fts` et `document_meta` créées au démarrage (comme `library_fts`),
  nettoyées par déclencheurs. Priorité nom > données > notes > texte, puis BM25.
- **Fichier brut** : affiché dans la page seulement pour les images (sans SVG), les PDF et le
  texte ; un texte est toujours servi en `text/plain` et tout sauf le PDF porte
  `Content-Security-Policy: sandbox` : un HTML envoyé ne s'exécute jamais sous l'origine de felis.
- Outils `document_read` (`library.read`) et `document_note` (`library.write`, au journal).
- Après revue Codex : `documents/` est réservé (écrire, renommer, supprimer une note y est refusé ;
  une note qui s'y trouvait avant cette version n'apparaît plus dans l'onglet Notes) ; aucun octet
  n'est écrit à travers un lien symbolique sortant ; un fichier reste « en lecture » jusqu'à la fin
  de la lecture par l'agent, et un redémarrage ne relance que cette étape ; une note ne peut pas
  imiter l'en-tête d'une autre ; fichiers bruts en `no-store` ; un fichier dont la note a disparu
  sort de l'index.

## D-298 — Accords envoyés à ceux qui tranchent (2026-12-20, tranche 32, PR 4)

- **Décideurs** d'une demande du rôle (`tool_call.ask_from = 'role'`) : le propriétaire du workspace
  et les humains dont un rôle a le droit « Gérer le workspace », **jamais le demandeur**. Plus
  simple que la liste de rôles décideurs du plan : un réglage de moins, la même chose dans les cas
  de la maquette (propriétaire et admins). Aucun décideur → refus immédiat que l'agent explique.
- **Mode** dans le JSON « pour eux » du rôle (`decide` : `first` | `all`, défaut `first`). Plusieurs
  rôles : `first` l'emporte (le plus souple, comme les autres lignes).
- **Votes** : table `approval_vote` (migration `0104_approval_vote`, clé `tool_call_id` +
  `member_id`). Le vote et ce qu'il clôt s'écrivent dans une transaction ; l'exécution passe ensuite
  par `decideCall`, qui ne réussit qu'une fois : deux réponses simultanées n'exécutent qu'une fois
  (la seconde reçoit `ALREADY_DECIDED`).
- **Où l'on tranche** : partout où l'on décide déjà (bouton dans felis, Aujourd'hui, notification).
  Un décideur n'a pas besoin de lire la conversation du demandeur : Aujourd'hui (`/api/panel`)
  lui montre les demandes qu'il n'a pas encore tranchées, avec l'état du vote (`toolCall.role` :
  mode, décideurs, votants, nombre de oui). La personne qui demande ne reçoit pas de boutons : sa
  messagerie lui dit « j'ai demandé l'accord… ».
- **Livraison** : notification et messagerie reliée (`onNotice`) de chaque décideur, avec un lien
  vers Aujourd'hui (pas de boutons dans leur messagerie : la demande n'est pas dans leur
  conversation). Après clôture, les décideurs qui n'ont pas répondu reçoivent « Tranché par X ».
  La personne l'apprend par la réponse de l'agent, qui reprend.
- **Expiration** : 7 jours sans clôture → refus (« personne n'a répondu en 7 jours »), au
  journal (`approvalExpired`), le run reprend. Balayage au démarrage puis toutes les heures.
- Journal : chaque vote (`approvalYes` / `approvalNo`) et la clôture (`approvalAllowed` /
  `approvalRefused`), `allowedBy: { type: "approval", memberId }`.
- Les outils internes (bibliothèque, agenda, web) restent en refus expliqué sur « Demander » (D-297) :
  les faire attendre demande de rejouer l'outil après coup, pas prévu par leur boucle actuelle.
- Après revue Codex : une demande du rôle ne se tranche que par un vote (aucun message dans le fil
  ne la refuse) ; le vote, son journal et la clôture de l'appel sont une seule transaction ; un vote
  au-delà de 7 jours est refusé avant même le balayage ; le balayage refuse aussi une demande dont
  plus personne ne peut décider ; Aujourd'hui ne transmet ni les arguments ni la sortie d'un appel
  à un décideur ; une demande du rôle ne coupe plus l'avis des autres demandes du même tour.
  Limite connue : en mode « tous », si un décideur perd son droit après que les autres ont dit oui,
  la demande attend le vote suivant ou son expiration.

## D-299 — Fiches de personnes et cercles (2026-12-20, tranche 32, PR 5)

- **Tables** (migration `0105_people_cards`) : `circle`, `card` (membre, personne, entreprise ;
  `member_id` unique), `card_fact` (source et confiance obligatoires), `card_alias` (« Aussi
  appelé »), `card_name` (comment l'appeler selon l'audience), `card_note` (ajout seul),
  `person_question` (première réponse qui tranche ; `kind` ne vaut que `fact` jusqu'aux PR 7 et 8).
  Les schémas d'API s'appellent `personCard…` (les cartes du tableau ont déjà `card…`).
- **Visibilité** (`people/card-access.ts`) : le propriétaire et ceux dont un rôle gère le workspace
  (« admins », même règle que D-298) voient tout ; un membre voit sa propre fiche et les fiches
  nées de ses données (`card.owner_member_id`) ; personne d'autre. Une fiche cachée répond 404.
  Un agent voit comme la personne pour qui il travaille (D-297) ; sans demandeur (workflow, agent
  personnel), il voit tout, comme pour le reste.
- **`authorize()`** : `card.read` est sans danger (la visibilité filtre) ; `card.write` est refusé
  en planification et relève de la ligne « Créer » du rôle.
- Les cercles rangent, ils ne donnent aucun droit.
- **API** sous `/api/workspaces/:ws/people-cards` (`/people` garde l'invitation d'une personne sans
  compte, PR 1). Un fait sous 90 % de confiance ne s'écrit pas : il devient une question à la
  personne et aux admins (202). Un membre voit et complète sa fiche ; déplacer de cercle, gérer les
  cercles, fusionner et supprimer sont réservés aux admins. Une ligne « Personnes de cette
  conversation et comment les appeler ici » entre dans le contexte dynamique du run (jamais dans le
  prompt système).
- **Après revue** : une fusion ne montre jamais la fiche d'un membre à un autre membre (chaque côté
  est lu par les seuls admins ou déjà par le lecteur de la fiche fusionnée ; sinon 400) ; les
  questions ouvertes suivent la fiche fusionnée et sont reposées à ceux qui peuvent y répondre ;
  une question ne se lit et ne se tranche qu'avec les droits du moment ; le contexte d'un run ne
  donne le nom privé d'un participant que si celui pour qui l'agent travaille voit sa fiche.

## D-301 — Documents liés aux personnes (2026-12-21, tranche 32, PR 6)

- L'en-tête de la note compagnon d'un document porte `people` (ids de fiches), `added_by` (le
  membre qui l'a ajouté) et `classified_by` (l'agent qui l'a lu). La lecture relève aussi les
  **parties** (émetteur, agence, médecin, client…) : chacune est rapprochée d'une fiche par son nom
  ou un alias normalisé (casse, accents, ponctuation, ordre des mots, formes juridiques ignorés),
  seulement parmi les fiches lues par les admins seuls ou par celui qui a ajouté le document ;
  sinon une fiche « À vérifier » est créée, sans question. Ses données deviennent des faits sourcés
  non confirmés (confiance 80). Le vrai rapprochement par score viendra avec la PR 7.
- **Graphe** : les nœuds ont un `id` et un `kind` (note, document, personne `person:<id>`) ; le
  graphe d'une fiche montre ses documents et ses proches (fiches qui partagent un document).
- **« Seulement les siens »** (D-297) devient un filtre dans les outils de la bibliothèque : l'agent
  qui travaille pour une telle personne ne voit aucune note et seulement les documents qu'elle a
  ajoutés ou qui sont liés à sa fiche ; `authorize()` laisse passer `library.read` et le filtre
  s'applique document par document (`library/doc-scope.ts`).
- **Classement à l'arrivée** : seul un fichier envoyé par un membre à son agent personnel, dans
  leur conversation privée, est rangé tout seul (dans la bibliothèque de cet agent, lié à la fiche
  de l'expéditeur). La bibliothèque du workspace est lue par tous les membres : un fichier envoyé
  ailleurs y entre seulement à la main. Les fichiers de la Gateway et les pièces jointes d'e-mails
  ne sont pas encore conservés par felis (seulement leurs métadonnées) : leur classement attend
  qu'ils le soient.
- **Après revue** : un document de bibliothèque personnelle ne nourrit aucune fiche (les admins
  liraient ce que l'agent personnel a lu) ; le journal d'un classement cite les noms lus dans le
  document, pas les fiches rapprochées, et n'est rattaché à personne ; un document dont la note
  compagnon a disparu reste fermé pour « seulement les siens », et la recherche filtrée cherche plus
  loin avant de garder 50 résultats ; corriger les personnes d'un document laisse les liens qu'on
  ne voit pas ; un fichier se range quand le message qui l'envoie part, pas quand on le choisit
  dans le brouillon, et une seule fois.

## D-302 — Qui est qui (2026-12-21, tranche 32, PR 7)

- **Dépendance** : `fastest-levenshtein` (MIT, très utilisée, typée) pour la distance d'édition
  dans le rapprochement des noms (`people/name-match.ts`), sans appel à un modèle.
- **Après revue** : une orthographe proche ne relie jamais seule. Seul le même nom (casse, accents,
  ordre des mots, formes juridiques mis à part) ou un indice fort (même e-mail valide, même SIREN
  valide dans un champ SIREN/SIRET) atteint 90 ; « Theo BABOU » ou « Teo B. » posent donc la
  question. Une entreprise ne se rapproche que d'une entreprise, une personne que d'une personne ;
  deux fiches aussi probables l'une que l'autre : on demande. La question garde l'identité du
  fichier (nom, qui l'a ajouté) : un autre fichier au même chemin la rend caduque. « Non » garde
  les données lues sur la nouvelle fiche. Reste à faire : prévenir aussi par message pour un
  document important (identité, impôts, banque, santé) ; aujourd'hui la question n'apparaît que
  dans Aujourd'hui.
- **Affiné le 2026-12-22** : les formes juridiques ne sont ignorées que pour une entreprise ; deux
  SIREN valides différents ne sont jamais la même entreprise. Un e-mail partagé ne relie seul que
  si les noms concordent déjà (à une initiale ou une variante d'écriture près) : un couple peut
  partager une adresse. Une entreprise pose la question seulement en cas d'égalité ou de noms
  presque identiques, pas pour quelques mots communs. « Non » ne relie jamais la fiche refusée ni
  une fiche que la personne ne peut pas lire.

## D-303 — Suites d'un document : envoyer des e-mails (2026-12-21, tranche 32, PR 8)

- **Outil `mail_send`** (action `mail.send` dans `authorize()`) : l'agent envoie un e-mail depuis
  le premier compte de messagerie du workspace qui sait envoyer. Une personne relit toujours
  l'e-mail et dit oui avant qu'il parte, quel que soit le réglage de l'agent ; la ligne « Envoyer
  des e-mails » (`mailsend`) du rôle de la personne pour qui l'agent travaille peut en plus le
  refuser ou faire décider ceux qui gèrent le workspace (D-298). Les pièces jointes sont des
  documents de la bibliothèque, avec le filtre « seulement les siens » (D-301). Chaque envoi va au
  journal (sorte « E-mail »), sans aucun secret.
- **Comptes** : un compte IMAP envoie par son serveur SMTP (nouveau champ facultatif `smtp` du
  capteur, même identifiant et mot de passe, résolus du coffre au moment de l'envoi seulement) ;
  un compte Gmail par l'API Gmail : la connexion Google demande désormais aussi le droit d'envoi
  (`gmail.send`). Un compte connecté avant doit être reconnecté pour envoyer (message clair).
- **Dépendances** : `nodemailer` (MIT-0, la référence de l'envoi d'e-mails en Node, déjà présente
  par `mailparser`) ; en test seulement, `smtp-server` (MIT-0, même auteur) pour un vrai serveur
  SMTP local.

## D-305 — Où en est la lecture d'un document (2026-12-21)

- **Étapes** (`document_text.stage`, migration 0108) : `queued` (en attente, avec sa place dans la
  file, calculée en mémoire et non stockée), `text` (lecture du texte ou OCR), `analysis`
  (l'agent lit le document), `done`, `textOnly` (le texte est lu mais l'agent n'a pas fini) et
  `failed`. L'ancien `status` reste pour la recherche et l'existant ; la migration remplit
  l'étape à partir de lui.
- **Raison d'un arrêt** (`problem`) : `unreadableType`, `damaged`, `missing` pour `failed` ;
  `noText` (rien à lire), `noReader` (aucun agent pour lire) et `agentFailed` (le modèle a
  échoué) pour `textOnly`. L'interface traduit chaque raison en une phrase qui dit quoi faire.
- **Relire** : `POST …/documents/retry` relance un fichier `failed` ou `textOnly` (202) ; un
  fichier en cours ou déjà lu est refusé (`documentBusy`). Le texte déjà extrait est gardé :
  seule l'étape manquante repart.
- **Affichage** : la liste et la page d'un fichier interrogent le serveur tant qu'un document
  n'est pas fini (pas de canal temps réel dédié : la file est courte et lente, un rafraîchissement
  de quelques secondes suffit).
- **Dispositions de l'onglet Fichiers** : Colonnes (la vue d'avant), Liste (tableau) et Grille
  (vignettes), choix gardé dans le navigateur. Les vignettes montrent la vraie image pour une
  photo ; un PDF ou un Word n'a qu'une tuile avec son extension : rendre la première page
  demanderait un moteur de rendu de PDF (canvas) côté serveur ou navigateur, trop lourd pour ce
  gain.
- **Qui lit** : un workspace sans agent à lui (cas courant depuis l'agent personnel, tranche 26)
  fait lire ses fichiers par le plus ancien agent qui y travaille, souvent l'agent personnel d'un
  membre ; avant, la lecture s'arrêtait sans rien dire. Au démarrage, les fichiers qu'aucun agent
  n'a pu analyser (`textOnly`/`noReader`, ou marqués lus sans type) repartent dans la file.

## D-306 — Ce qu'est une partie : le document, puis ce que sait le modèle (2026-12-21)

- **Genre** (personne ou entreprise) : la consigne de lecture demande au modèle de le déduire de
  tout indice (civilité, forme juridique, titre ou en-tête du fichier) et de ce qu'il sait d'un
  organisme connu (MSA, CAF, URSSAF…).
- **« Ce que c'est »** (`about` d'une partie) : une phrase, sa provenance (le texte, ou les
  connaissances du modèle) et une confiance. C'est la seule réponse où le modèle peut s'appuyer
  sur ce qu'il sait au lieu du seul texte.
- **Sur la fiche** : lue dans le document, ou connue avec une confiance d'au moins 80, elle devient
  un fait non confirmé (source : le fichier, ou « Connaissances de l'agent ») ; en dessous,
  rien n'est écrit et la question part à celui qui a déposé le fichier, en plus des personnes
  habituelles (la personne elle-même, les admins). Un fait déjà présent ou déjà demandé n'est
  pas redemandé.
- Le doute sur le genre lui-même ne fait pas encore l'objet d'une question (il faudrait une
  nouvelle sorte de question) : à voir à l'usage.

## D-307 — La fiche d'un fichier et la suite prise en charge par l'agent (2026-12-21)

- **Titre lisible** : l'agent qui lit le fichier propose un titre court (« Devis salle de
  bains ») ; la fiche l'affiche à la place du nom du fichier, qui reste en petit dans « À propos
  du fichier ». Un humain peut le renommer (`POST …/documents/title`) ; une relecture garde alors
  son titre (`title_by_human` dans l'en-tête de la note compagnon). La recherche trouve aussi le
  titre.
- **Infos rangées** : chaque donnée lue porte un thème (`group`) et l'agent marque les deux ou
  trois chiffres qui comptent (`highlight`), montrés en grand en haut de la fiche. Chaque partie
  a son rôle dans le fichier (`role` : émetteur, client…) et sa phrase « ce que c'est »
  (D-306), gardés dans l'en-tête (`parties`).
- **Commentaires** : les notes d'un fichier deviennent ses commentaires ; la fiche dit si un
  agent les a écrits (son identifiant correspond à un agent du workspace). Les agents les lisent
  déjà quand ils ouvrent le fichier (outil `document_read`) et en écrivent avec `document_note`.
- **Suite d'un fichier** : quand l'agent est sûr de ce qu'il faut faire (pas de question à
  poser, échéance absente ou connue avec une confiance d'au moins 80), il la prend en charge
  seul : une carte à son nom dans la première colonne du premier tableau du workspace, et un
  réveil trois jours avant l'échéance à 9 h (aucun réveil sans échéance). Sinon, il demande
  d'abord dans Aujourd'hui, avec sa question (`question`, colonne ajoutée à `follow_up`) ;
  l'ajout sûr à l'agenda (D-303) ne change pas.
- **Écran Fichiers** : la disposition en colonnes disparaît ; il reste la liste et la grille, et
  la fiche s'ouvre en pleine page. Les filtres (personne, type, date, ajouté par) se font dans le
  navigateur sur la liste déjà chargée : pas de nouvelle route.

## D-308 — Aperçu des PDF par pdf.js, onglets de la fiche, échéances calculées (2026-12-21)

- **pdf.js** (`pdfjs-dist`, Apache-2.0, Mozilla) dessine les pages d'un PDF dans la fiche : l'app
  Mac (Electron sans lecteur PDF) n'affichait qu'une page blanche dans l'`iframe`. Chargé à la
  demande (le code n'entre pas dans le premier téléchargement), au plus 20 pages, avec un lien
  vers le fichier d'origine.
- **Onglets de la fiche** : Résumé (résumé, suite, chiffres clés), Infos lues, Personnes,
  Commentaires, Fichier (aperçu, à propos, texte lu, relire).
- **Échéances calculées** : la consigne de lecture demande au modèle de calculer une date
  butoir à partir d'une date d'émission et d'un délai écrits dans le fichier, de dire dans
  `where` comment il l'a obtenue (champ porté à 120 caractères) et de la prendre comme échéance
  de la suite quand les deux sont clairs.

## D-309 — Recouper les lectures de la bibliothèque (tranche 32)

- La migration 0109 conserve les occurrences normalisées et leur provenance dans
  `document_entities` (bibliothèque et chemin) et `card_entities` (fiche). La note garde
  aussi les données de chaque partie. Les déclencheurs SQLite invalident le cache des
  fiches quand le nom ou les faits changent. La suppression des sources est en cascade.
- L’API du workspace `GET /library/knowledge` filtre les fiches par `viewerOf` avant tout
  regroupement. Une valeur partagée devient un point et relie ses sources. Une égalité
  de valeur vaut 100 pour le rapprochement, un nom seul 70. Une adresse se compare sous une forme canonique
  (numéro, type de voie, mots du nom sans articles ni répétition, code postal), le code
  postal pouvant suivre jusqu’à 120 caractères plus loin, comme sur une facture. Même nom de famille et
  même adresse suggèrent un foyer à 85, sans établir de filiation ni de propriété.
  Le paramètre `path` limite le résultat au voisinage d’un fichier. Le POST reconstruit
  les occurrences depuis le texte et les notes, sans appel au modèle.
- Pour les fichiers du workspace, le lecteur reçoit jusqu’à 4 Kio de contexte masqué,
  en privilégiant la personne qui dépose le fichier, les fiches visibles et les fichiers
  qui partagent un indice. Le lecteur personnel ne reçoit aucune fiche. Une relation
  proposée vise une partie du document et une fiche accessible. À partir de 80 elle
  devient un fait non confirmé, en dessous une question à la personne qui a déposé le
  fichier et aux destinataires habituels. `document_relation` suit les propositions
  pour les remplacer à la relecture sans supprimer les réponses ou faits confirmés.
- Le navigateur charge **d3-force** (ISC, types via `@types/d3-force`) uniquement
  à l’ouverture du graphe. Le calcul des positions reste local, les points sont des
  boutons accessibles au clavier, les arêtes sont tracées en SVG.

## D-310 — Lire les tableurs, présentations, courriels et pages HTML (tranche 32)

- **officeparser** (MIT, types inclus) extrait les feuilles XLSX, ODS et CSV en
  séparant les cellules par des tabulations et les rangées par des sauts de ligne.
  Le même module lit le texte ODT, PPTX et HTML sans exécuter le contenu.
- **mailparser** (MIT, déjà utilisé pour IMAP) décode les messages EML. On indexe
  les en-têtes principaux, le corps texte et les noms des pièces jointes.
  Le lecteur importe chaque module à la demande. Les méthodes de lecture utilisent
  la colonne texte existante.

## D-311 — La carte des liens en plein écran (tranche 32)

- La bibliothèque gagne un onglet « Liens » : la carte occupe tout l'espace, recherche et
  filtres par famille (personnes, entreprises, fichiers, valeurs partagées) en haut à gauche,
  zoom en bas à droite, légende en bas à gauche, « Remarqué dans tes fichiers » à droite
  (bas de l'écran sur téléphone). L'onglet « Liens » d'un fichier montre la même carte, limitée
  à son voisinage. L'ancien nuage dans la liste des fichiers disparaît.
- Chaque famille a sa forme (toi avec un anneau, personnes rondes, entreprises carrées,
  fichiers en page, valeurs en pastille) et son nom toujours écrit. Trait plein : lien sûr ;
  pointillé jaune : lien déduit, avec sa confiance. Une adresse partagée par une personne
  devient un foyer, entouré d'un halo en dithering.
- Les positions sont calculées une fois par **d3-force** ; le déplacement et le zoom (souris,
  molette, pincement) passent par **d3-zoom** et **d3-selection** (ISC, même famille). Les
  traits gardent leur épaisseur quel que soit le zoom.
- Choisir un point grise le reste et ouvre sa fiche par-dessus : faits (clé à gauche, valeur à
  droite, source dessous, en jaune s'ils sont à confirmer), liens voisins cliquables, ouverture
  de la fiche ou du fichier. « Recalculer » reconstruit les liens sans modèle, « Tout relire »
  repasse tous les fichiers au lecteur.
- Le panneau ne porte pas le nom de l'agent lecteur (« Merlin » dans la maquette) : l'API ne
  le donne pas, il s'intitule « Remarqué dans tes fichiers ».

## D-312 — Vérifier les informations du lecteur et ranger les foyers (tranche 32)

- Un membre qui peut compléter une fiche peut décider chacun de ses faits en attente.
  La confirmation conserve la source. Le refus supprime le fait et sa relation par cascade.
  La table `rejected_fact` mémorise, par fiche, la clé et la valeur normalisées (Unicode NFKC,
  casse et espaces). Les refus de questions de fait suivent la même règle. La fusion des fiches
  conserve ces refus. Une valeur différente peut encore être proposée.
- Le lecteur regroupe les personnes citées ensemble à la même adresse. Pour un couple nommé
  « M. et Mme X », il cherche aussi les personnes du même nom à cette adresse parmi les fiches
  visibles du déposant. Seules les fiches du cercle par défaut peuvent bouger. Le lecteur signe
  et journalise le classement. Un cercle peut révéler une adresse, donc le graphe ne renvoie
  que les cercles des fiches affichées.
- La carte `findings` est une carte de message ordinaire, envoyée par `postMessage` dans le
  tête-à-tête avec le lecteur. Elle contient au plus vingt faits ou questions visibles et
  décidables, avec leur source. Les décisions mettent à jour toutes les copies de la carte
  dans la transaction du fait ou de la question. Pour tout accepter ou refuser, le client
  applique la même opération à chaque entrée en attente. Chaque droit est revérifié.
- La file en mémoire regroupe les lectures par bibliothèque, déposant et lecteur. Elle publie
  une seule carte quand le déposant n'a plus de fichier en attente. Les bibliothèques
  personnelles sont exclues. Après un redémarrage ou sur demande, `verify_findings` retrouve
  les propositions encore ouvertes dans les fiches et les fichiers lus par cet agent.

## D-313 — Vérifier une info d'un clic, et pouvoir se reprendre (tranche 32)

- Vrai / Faux sont deux petites touches carrées dans le style du bouton d'envoi (✓ en touche
  principale, ✕ en touche simple), partout où une info reste à vérifier : carte « À vérifier »
  du chat, onglet Sources d'une fiche, mini-fiche de la carte des liens.
- Un choix attend **5 secondes** avant d'être envoyé, avec « Annuler » à la place des touches.
  Quitter l'écran envoie ce qui attendait. Pas d'annulation côté serveur à construire : un rejet
  envoyé reste un rejet (le fait est retiré et ne revient pas à la relecture, D-312).
- La fiche d'une personne perd la ligne « Ajoutée par … d'après « chemin » » : l'onglet
  **Sources** regroupe chaque info sous le fichier (ou l'origine) qui l'a apportée.
- La carte des liens propose deux vues : **Liens** (positions libres, valeurs partagées) et
  **Cercles** (chaque fiche attirée vers son cercle, une zone nommée par cercle, sans les valeurs).
  La mini-fiche se limite au nom, au cercle, au nombre de liens, à trois infos et à un lien vers
  la fiche ou le fichier.

## D-314 — Relancer l'ingestion depuis les paramètres de l'espace (tranche 32)

- « Relancer l'ingestion » (relire tous les fichiers de la bibliothèque, puis recalculer les
  liens) quitte l'en-tête de l'onglet Liens pour **Paramètres de l'espace → Général** : c'est une
  opération rare, qui coûte des crédits de modèle. L'onglet Liens garde « Recalculer », qui ne
  relit rien et n'appelle aucun modèle.
- La route `POST /workspaces/:ws/library/documents/retry-all` demande le droit **espace**
  (`requireRight(…, "workspace")`, comme la page Général) : un simple membre reçoit 403.
- Aucun agent ne peut la déclencher : c'est une route de session HTTP, et aucun outil d'agent
  n'appelle `retryReading` (seules les routes de `library-documents.ts` le font). Ne pas en
  ajouter un.

## D-315 — Une info sûre à 100 % est validée sans demander (tranche 32)

Demande de Teo : quand l'agent est sûr à 100 %, il ne pose pas la question, il valide.

- Un fait écrit par un agent avec une confiance de 100 (`writeCardFact`, outil
  `people_fact`, liens déduits d'un document) est enregistré `confirmed: true` : il
  n'apparaît plus dans la carte « À vérifier ». De 90 à 99, il reste écrit mais à vérifier ;
  sous 90, c'est une question. La consigne de l'outil le dit au modèle.
- Même règle pour « Ce que c'est » d'une partie (`notePartyAbout`).
- Les données lues dans un document (adresse, SIREN…) gardent leur confiance fixe de 80 :
  le doute porte sur la fiche à laquelle on les rattache, pas sur la lecture.
- Les faits déjà en attente ne sont pas modifiés (pas de migration) : le changement vaut
  pour les prochaines lectures.

## D-316 — Seuil de validation des informations et des liens (tranche 32)

Le réglage de l’espace remplace le seuil fixe de D-315. Les gestionnaires le règlent de 1 à
100 % dans Général › Bibliothèque. La migration 0111 fixe 85 % par défaut. Enregistrer ne
relance aucune lecture et ne tranche pas les anciennes demandes.

- Le lecteur estime séparément la confiance de chaque donnée attribuée à une partie. À partir
  du seuil inclus, les nouveaux faits, descriptions et relations du modèle sont confirmés.
  Sous le seuil, ils restent à vérifier. Sans score de lecture, une coordonnée garde la valeur
  historique de 80 et reste à vérifier. Un refus humain reste prioritaire.
- Dès la première lecture, les noms et références du texte peuvent retrouver les fichiers
  et fiches du contexte. Une date ou un montant commun ne suffit pas. Le modèle reçoit les
  indices et doit justifier ses rapprochements. La confiance est son estimation.
- Les règles de rapprochement d’identité, les indices de foyer calculés sans modèle et les
  autorisations d’action restent indépendants de ce seuil.

## D-317 — Dossiers, preuves et délais des factures fournisseurs

- Une arrivée alimente SQLite. L’index inversé retrouve les pièces candidates sans rouvrir
  toute la bibliothèque. Une lecture longue avance par blocs de 20 000 caractères avec 500
  caractères communs. Une interruption conserve les blocs réussis tant que le texte reste
  identique. Un nouveau dépôt passe avant les relectures en attente.
- Le lecteur sans outils propose des événements. Le serveur vérifie la citation, le tiers,
  la référence, la date et, pour les mouvements financiers, le montant et la devise. Le seuil
  D-316 s’applique ensuite. La correction garde la preuve et l’auteur de la décision. Les
  décisions survivent à la relecture de la même proposition.
- Le dossier se calcule à la consultation par émetteur et référence, après filtrage des droits.
  Les soldes en unités monétaires mineures restent séparés par devise. Les indicateurs partent
  de la réception ou à défaut de la facture. Une date de coupure compare deux groupes sans
  tronquer leur suivi. Une fin non observée ne permet pas de désigner un responsable.
- Les sources sont volontaires et partagées dans l’espace. Le gestionnaire choisit un capteur
  mail, un salon public et/ou le dossier scanner. La pause garde les données, la déconnexion
  retire les contributions de la source. Un agent limité à ses propres pièces ne les reçoit
  jamais. Le plafond quotidien compte les sources traitées en UTC, pas les appels du modèle.
- Les connecteurs isolent le contenu externe par les balises de quarantaine à usage unique.
  Deux sources automatiques de même empreinte et de texte identique réutilisent l’extraction
  dans le même espace. La déconnexion de l’une n’efface pas l’autre. Seul un gestionnaire peut
  remettre les lectures en échec dans la file. La date de consultation historique porte sur
  les observations et corrections enregistrées en fin de journée UTC. Le retrait d’une source
  efface aussi son historique. Plusieurs factures ou règlements sans affectation explicite
  excluent le dossier des durées mesurées.

## D-318 — Signaler une fois chaque anomalie de dossier (tranche 32, lot 5)

- À la fin d'un lot de lectures, l'agent lecteur écrit à la personne qui a déposé les
  fichiers, dans leur conversation privée, la liste des anomalies de dossiers qu'il ne lui a
  jamais signalées (dix au plus, puis « et N autres »). Pas de message s'il n'y a rien de neuf.
- Une anomalie est identifiée par son dossier, son type et les pièces en cause (empreinte
  SHA-256). Les empreintes déjà envoyées sont gardées par membre dans `dossier_alert`
  (migration 0113), supprimées avec le membre. Une pièce de plus qui change l'anomalie la
  rend nouvelle : c'est voulu, la situation a changé.
- L'agent doit avoir `card.read`, `library.read` et `message.post` (`authorize()`), comme pour
  la carte « À vérifier ». Les bibliothèques d'agent ne sont pas concernées.
- Les entrées automatiques (scanner, mail, salons) n'ont pas de déposant : leurs anomalies
  nouvelles vont, après chaque relève, aux gestionnaires de l'espace (propriétaire et rôles
  avec le droit « espace »), choix de Teo. Un simple membre n'en reçoit pas.

## D-319 — Répartir les règlements entre les factures d'un dossier (tranche 32)

- Un dossier à plusieurs factures (ou à plusieurs règlements) donne un cycle par facture au
  lieu d'être exclu des délais. Un règlement va d'abord à la facture ouverte de même montant
  et de même devise, sinon aux plus anciennes factures ouvertes, dans l'ordre. Une facture
  est réglée à la date du règlement qui la solde ; partiellement payée, elle reste ouverte.
- Les étapes (réception, dossier complet, demande, validation) ne sont réparties que s'il y
  en a exactement une par facture, appariées par date ; sinon elles restent inconnues et le
  cycle compte comme incomplet. Pas de devinette.
- Un règlement sans montant, dans une autre devise ou supérieur à ce qui reste dû laisse le
  dossier entier, exclu des délais comme avant (D-317). Les avoirs n'entrent pas dans la
  répartition : ils restent dans le solde du dossier.

## D-320 — Une référence ou un émetteur écrit autrement reste le même dossier (tranche 32)

- Les dossiers se regroupent sur une clé normalisée : sans accents ni casse ni ponctuation.
  La référence perd ses espaces et un « N° », « Réf. » ou « Numéro » en tête (« N° DEV 987 »,
  « dev987 » et « DEV-987 » ne font qu'un). L'émetteur perd sa forme juridique (SARL, SAS,
  EURL, GmbH…).
- Les filtres des outils de l'agent (`query_events`…) utilisent la même clé.
- Pas de rapprochement approximatif au-delà (« DEV-987 » et « DEV-988 » restent distincts,
  un préfixe différent aussi) : une erreur de regroupement fausserait les soldes, alors
  qu'un dossier coupé en deux se voit et se corrige.

## D-321 — Suivre une amélioration avec les outils existants (tranche 32, lot 5)

- Pas de table d'« expériences » : l'agent mesure avec `cycle_metrics` et `splitAt` (avant et
  après la mise en place), puis programme son contrôle avec `schedule_wakeup`. Au réveil, il
  refait la mesure et compare, en citant les dossiers.
- `schedule_wakeup` accepte désormais jusqu'à un an (au lieu de 30 jours) : le planificateur
  stocke la date en base et la relit, aucune minuterie longue. La consigne de `cycle_metrics`
  explique ce parcours au modèle (six langues).
- Si Teo veut voir les améliorations suivies à l'écran (liste, état, résultat), ce sera une
  table et un écran dédiés : à décider sur maquette.

## D-322 — Les pièces jointes du salon suivi sont lues aussi (tranche 32)

- Quand un salon public est choisi comme entrée, les fichiers lisibles envoyés dedans
  (depuis ce choix) deviennent des sources, comme le texte des messages. Taille et formats :
  les mêmes limites que la bibliothèque. Un fichier illisible ou disparu est passé.
- Clé de la source : `<id du message>#<id du fichier>`. La migration 0114 refait les
  déclencheurs : modifier, masquer ou supprimer le message, masquer le fil ou supprimer le
  fichier retire aussi la pièce et ce qui en a été déduit.
- Lecture des plus récents d'abord (30 messages à fichiers par relève) : un vieux fichier
  illisible ne bloque jamais les suivants.

## D-323 — Reprendre les anciens mails depuis une date (tranche 32)

- Réglage `mailSince` (jour, facultatif) dans les entrées de l'espace, visible seulement quand
  les mails sont activés. Vide : comme avant, seuls les nouveaux mails entrent.
- La reprise tourne avec la relève du capteur choisi, par lots de 10, du plus récent au plus
  ancien : IMAP par `SEARCH SINCE` puis les UID sous le curseur ; Gmail par
  `messages?labelIds=INBOX&q=after:` et son jeton de page. Le curseur, le nombre de mails
  parcourus et la fin sont gardés dans `intake_backfill` (migration 0115).
- Les mails repris passent par le même tri (« Important » ou « Tout ») et le même quota
  quotidien de lecture ; ils ne lancent **jamais** de workflow : ils sont passés, personne
  ne les attend. Un mail déjà gardé est reconnu par son Message-ID et pas repris deux fois.
- Changer de date ou de capteur recommence la reprise ; un changement d'UIDVALIDITY repart
  du plus récent sans doublon. Pause ou mails coupés : la reprise attend sans avancer.
- Repêcher les mails ignorés avant revient à passer en « Tout » avec une date : pas de
  bouton à part.

## D-324 — Un lot scanné est découpé en documents, sans modèle (tranche 32)

- Un PDF déposé dans le dossier du scanner est coupé page par page selon deux signes que les
  scanners et les pièces portent déjà : une page blanche est une feuille de séparation (elle
  est retirée), et une page numérotée 1 (« Page 1/3 », « page 1 of 2 », « Seite 1 von 4 »,
  « 1/3 ページ », « 第1页 »…) commence un nouveau document. Toute autre page suit la
  précédente. Sans aucun de ces signes, le fichier reste entier, comme avant.
- Pas d'appel au modèle pour couper : ce serait un coût par lot et une erreur de plus à
  rattraper. Une coupure ratée ne fausse pas les dossiers, qui sont déjà séparés par
  référence (D-320) ; elle ne change que la fiche de la source.
- Chaque morceau est une source à part (`<empreinte>#<première page>`), nommée
  « lot.pdf · 2–3 » : il a sa propre lecture, ses propres preuves et compte une fois dans le
  quota du jour. Le fichier entier reste reconnu par son empreinte et n'est pas relu.
- Corriger une coupure à la main (aperçu des pages) demanderait un écran : à décider sur
  maquette si Teo le veut.

## D-325 — Rapprocher les profils et les pièces sans confondre objet et propriétaire (tranche 32)

- La comparaison porte sur les fiches accessibles du même type, leurs alias et faits confirmés.
  Le nom vaut un point pondéré par sa ressemblance. Chaque champ comparable apporte une voix,
  pondérée en cas d’accord par `1 + log2((N + 1) / (nombre de fiches ayant la valeur + 1))`.
  Un champ absent est neutre. Le pourcentage arrondi décrit la part des points obtenus.
  Deux fiches très proches ou une contradiction d’état civil demandent une vérification.
- Une valeur commune relie aussi les pièces sans nom. Les identifiants bancaires reconnus
  sont comparés localement par empreinte temporaire typée, avec affichage des quatre derniers
  caractères. Une carte ou une plaque partagée ne suffit pas pour attribuer un fichier.
- Le lecteur vérifie les indices dans son appel habituel. Les estimations de relation du modèle
  sont affichées séparément du calcul de similarité. La carte ne demande aucun appel au modèle.

## D-326 — Comparer des informations sans catalogue de champs (tranche 32)

Les formats connus conservent leurs contrôles. Tout autre champ de la pièce, d’une partie,
du texte extrait ou d’une fiche visible confirmée peut servir d’indice. Une valeur courte ou
purement numérique exige le même libellé. Une expression distinctive peut réapparaître sous
un autre libellé, dans une note, un titre ou une phrase. SQLite FTS5 retrouve ces mentions.
Dans la comparaison de profils, un accord entre deux libellés libres différents vaut un
demi-point et ne constitue jamais une preuve unique.

La carte rapproche aussi les codes inconnus et les passages communs en prose. Pour contenir
la mémoire, elle retient jusqu’à 64 groupes de quatre mots longs par pièce, ignore les passages
trop fréquents et ne montre qu’un extrait par ensemble de pièces. Une correspondance signifie
que la même information apparaît dans les sources, sans conclure à une identité. Tout est
recalculé à l’ouverture de la carte depuis les données locales disponibles, sans réingestion.

## D-327 — Reconnaître une personne par son nom, son sexe et ses écarts (tranche 32)

Teo a relevé des questions absurdes : deux locataires à la même adresse pris pour une seule
personne, « BABOU CHRISTOPHE » comparé à « M. BABOU Christophe », un frère comparé à son père.

- **Civilité = sexe.** M., Mr, Monsieur, Herr, Señor, 先生… donnent « homme » ; Mme, Mlle, Mrs,
  Frau, Señora, 女士… donnent « femme » ; Dr, Me, Prof. sont retirés sans sexe. Elle ne compte
  plus comme un mot du nom (c’est elle qui rendait « M. LAHDERI » et « M. TRABELSI » « de même
  nom »). Le sexe est gardé comme fait de la fiche (confiance 100, source = la civilité).
  On ne déduit pas le sexe d’un prénom.
- **Couple.** « Mr et Mme X », « Herr und Frau X », « Jean et Marie Dupont » sont deux
  personnes qui partagent le nom de famille ; chacune est rapprochée séparément.
- **Écart de mots.** Quand chaque nom a un mot sans équivalent chez l’autre (autre prénom, autre
  nom de famille), c’est un écart : « mots différents ». Écart total : score ≤ 20, écart
  partiel (même nom de famille, prénom différent : un proche) : ≤ 40, sauf date de naissance
  commune. Une adresse, un téléphone ou un nom de famille partagés ne rapprochent donc plus
  deux personnes que leurs mots opposent.
- **Sexe opposé** (civilité ou fait) : score ≤ 25, même avec le même nom et la même adresse.
- Aucun appel au modèle : tout est déterministe et expliqué par les raisons de la question.

## D-328 — Rapprochement des personnes : modèle de Fellegi–Sunter

- **Modèle.** Le score d’un rapprochement est une probabilité : log₂-cote a priori (−log₂ du
  nombre de fiches, plancher 4) plus les bits de chaque indice, `P = 1/(1+2^-L)`.
- **Deux niveaux d’indices.** *Foyer* (adresse, nom de famille, fixe, IBAN, ville, employeur…)
  partage une allocation plafonnée (4 bits) ; *personne* (prénom, sexe, naissance, e-mail,
  mobile, SIREN, NIR…) compte pleinement. Un foyer seul ne lie ni ne questionne (score ≤ 49).
- **Mots d’un nom.** Quatre degrés (identique, variante d’écriture, phonétique, faute de frappe)
  pondérés par la rareté du mot dans l’instance ; sans majuscules, le dernier mot commun est le
  nom de famille (« Prénom Nom »).
- **Contradictions** sur un trait fixe (sexe, naissance, SIREN, NIR) : indice « dur ».
- **Dépendance** : `talisman` (MIT, Jaro-Winkler et double métaphone, types écrits à la main dans
  `src/talisman.d.ts`) ; `any-ascii` installée, pas encore utilisée.
- **Vecteurs / embeddings** : écartés pour les noms (Jaro-Winkler + phonétique + fréquence est
  meilleur et explicable) ; utiles plus tard pour reconnaître le type d’un champ inconnu.
- **Corpus** : monde fictif de 16 fiches et 21 cas étiquetés (`identity-corpus.test.ts`).
- **Prénom → sexe** (indice doux) : `gender-detection-from-name` (MIT, dictionnaire embarqué)
  devine le sexe d’un prénom quand il n’y a pas de civilité : accord +0,4 bit, désaccord −4 bits,
  jamais « dur » (« Camille » va aux deux). Une civilité l’emporte toujours.
- **Référence générique** (« M. DELMAS » face à « DELMAS Pierre ») : symétrique ; le mot commun
  est le nom de famille s’il est le dernier du nom le plus long ; seul(e) de son sexe dans la
  famille, la fiche est rejointe (+3,5 bits). Une fiche connue sous un autre prénom est écartée.
- **Mémoire du « non »** : une paire refusée (fiche, nom lu) n’est plus jamais proposée
  (`rejected_fact`, clé `match`). **Une question par personne** : les autres documents qui la
  nomment s’ajoutent à la même question (`others`), la réponse les règle tous.
- **Arbitrage par modèle de la zone grise** : pas fait. Le lien se décide dans une transaction
  synchrone, et un appel au modèle l’y rendrait asynchrone. Avec le modèle à bits, la zone grise
  est devenue étroite (les cas évidents sont liés ou écartés) ; la question à l’humain tient lieu
  d’arbitre. À reprendre seulement si l’essai de Teo montre trop de questions.
- **Numéro de sécurité sociale** : 13 chiffres, champ nommé comme tel ; sert d’identifiant
  (±20 bits) et donne le sexe (1 homme, 2 femme). **Noms en kanji** : un seul mot, avec ou sans
  espace. **Initiale pointée** (« L. Giraud ») : jamais prise pour la particule « l ».
- **Revue d’Opus (2026-12-21) et correctifs.** Un lien automatique exige maintenant un mot ferme
  du nom (pas une initiale, un sexe ni « le seul homme de la famille » sauf lecture réduite au nom
  de famille) et, si l’adresse diffère, un identifiant (date de naissance, e-mail, mobile, NIR,
  SIREN) : le même nom complet ailleurs devient une question. Deux dates de naissance complètes
  différentes se contredisent même la même année. Préfixes (ben, el, al, abou…) collés au nom,
  prénoms composés gardés entiers, « M. et Mme Jean DURAND » donne Jean au mari. Conséquence :
  « DELMAS Pierre » face à la fiche « M. DELMAS » pose une question (une par personne) au lieu de
  fusionner en silence, car il pourrait s’agir du fils ; la réponse « oui » donne son prénom à la fiche.
- **Relations entre fiches : seuil relevé à 60 %** (avant 50 %). Une relation que la lecture
  elle-même juge « probable » (50–59 %), typiquement un « même foyer » déduit d’un nom et d’une
  adresse communs, ne pose plus de question : elle était bavarde et l’adresse partagée suffit déjà
  à regrouper les fiches dans un cercle.
- **Nom d’épouse** : une partie « Julie MARCHAND épouse VIDAL, née MARCHAND » est connue sous le
  nom d’usage (« Julie VIDAL »), le nom de naissance est gardé comme fait « Nom de naissance ».
  Ainsi les courriers « Julie VIDAL » rejoignent la fiche sans question. Un document qui ne
  donne que « Julie MARCHAND » reste une question (rien ne prouve le lien).
- **Père et fils au même nom** : une mention « (fils) », « père », « Jr », « Sr » après au moins
  deux mots est lue comme une génération (`generationOf`), retirée des mots du nom mais gardée dans
  le nom de la fiche. Si un seul des deux côtés en porte une, c’est un indice « age » à −6 bits :
  même nom et même adresse posent alors une question au lieu de fusionner en silence.
  La consigne de lecture demande de garder cette mention dans le nom.
- **Troisième revue Opus (scénarios adverses, tous rejoués dans le code)** : corrigés ici —
  « le seul homme de la famille » (`exclusive`) exige que la lecture porte une adresse, qu’elle ne
  contredise pas celle de la fiche, et que le mot seul soit un nom de famille (un prénom seul
  « Mme Julie » pose une question) ; une contradiction de prénom, de nom ou de sexe plafonne à la
  question même avec un identifiant commun ; « père/senior » face à une fiche sans mention n’est
  plus un écart (seul « fils/Jr » l’est) ; adresses abrégées (pl., ch., imp., all., rte, crs, st)
  et mots de liaison ignorés dans la comparaison ; un nom de famille seul en capitales (« M. LE
  Minh ») n’est plus pris pour une particule. Non traités (reportés) : entreprises voisines ne
  différant que d’un mot (« Cabinet Dentaire/Médical de la Gare »), ville différente pour une
  entreprise homonyme, rareté du nom d’entreprise dans un grand espace, accord prénom + nom dans
  un grand espace, « Ben/Al/El » prénoms, « Ets » et « Établissements ».
- **Entreprises voisines** : les mots de liaison (de, du, la, et…) ne comptent plus dans la
  comparaison des noms d’entreprise, et un mot distinct de chaque côté (« Dentaire » contre
  « Médical ») retire 4 bits : « Atelier Indigo » n’est plus rattaché à « Maison Indigo SARL ».
- **Même nom dans une autre ville** : une ville différente compte comme un déménagement : sans
  identifiant commun, le nom identique ne suffit plus pour lier, il pose une question (personnes
  comme entreprises).
- **Abréviations d’entreprise** : « Ets », « Ste » et « Cie » sont lues comme « Établissements »,
  « Société » et « Compagnie » dans la comparaison des noms.
- **Nom d’entreprise dans un grand espace** : un nom entier vaut max(9 ; log2(fiches)+3) bits au
  lieu de 9 fixes, pour rester plus fort que l’a priori quand l’espace compte plus de ~90
  entreprises (avant, un nom exact y posait toujours une question).
- **Prénom + nom identiques dans un grand espace** : quand le prénom et le nom de famille concordent
  tous deux, à l’identique, le nom de famille compte au niveau de la personne (et non du foyer,
  plafonné à 4 bits). Sans cela, « Marie MARTIN » face à « Mme MARTIN Marie » devenait une nouvelle
  fiche dès ~1000 fiches dont 30 « Marie » (doublon). Test : identity-crowd.test.ts.
- **Quatrième revue Opus (questions absurdes, ~140 paires exécutées)** : corrigés — une question en
  cours n’efface plus les vrais noms de la fiche (sinon « Pierre DELMAS » se rattachait à la question
  « P. DELMAS ? » alors qu’il n’est pas Paul) ; le « non » est mémorisé aussi pour les autres lectures
  rattachées à la question et sans suffixe d’honorifique (様, さん…) ; un « +alias » d’e-mail est
  ignoré ; « Société », « Compagnie », « Établissements » ne comptent pas dans un nom d’entreprise ;
  variantes de prénoms (Mohamed/Muhammad, Youssef/Yusuf, Aleksandr/Alexandre, Luca/Luka…) comme une
  même écriture. Aucune dépendance fiable de variantes de prénoms trouvée : petit tableau maintenu à
  la main (`spellings` dans name-pairs.ts), à compléter avec les cas réels. Non traités : ville en
  suffixe d’un nom d’entreprise, « Louis/Luis », portable différent (−1 bit seulement).
- **« (fils) » face à une fiche sans mention : −10 bits** (avant −6). Depuis que prénom + nom
  identiques comptent au niveau de la personne, −6 ne suffisait plus : « M. Jean DURAND (fils) » se
  liait à 98 % au père. Détecté en rejouant le lot 4 sur l’instance ; test dans
  identity-crowd.test.ts. Une mention explicite crée donc une nouvelle fiche.
- **Allemand** (lot 5 fictif) : ä/ö/ü écrits ae/oe/ue (« Jürgen MÜLLER » / « Juergen Mueller ») sont
  une même écriture, « ß » vaut « ss », « Hauptstr. » vaut « Hauptstraße » dans les adresses. Espagnol,
  italien et portugais (noms à deux familles, Sig./Sig.ra, « C/ » pour calle) : fiches justes, rien à changer.
- **Diminutifs courants** (lot 6 fictif : « Bernie Lefebvre » faisait un doublon de « Bernard ») :
  Bernard/Bernie, Robert/Bob, William/Bill/Guillaume, Elisabeth/Liz, James/Jim, Thomas/Tom,
  Christophe/Chris, Nicolas/Nico, Jonathan/Jon, Alexandre/Alex entrent dans le tableau `spellings`.
  Le lien exige toujours le nom de famille et une adresse ou un identifiant : un diminutif seul ne lie pas.
- **Listes (copropriétaires, participants…)** : une partie reliée à plus de deux fiches dans un même
  document n'en garde que les deux relations les plus fortes. Une liste de lots donnait six questions
  « copropriétaire · Monsieur André » (lot 7 fictif) : la partie décrit une liste, pas des liens réels.
- **Titre professionnel contre civilité** : « Dr Karim Rossi » face à « M. Karim ROSSI » (un patient,
  lot 4 fictif) retire 6 bits : même nom, même adresse posent une question au lieu de fusionner le
  médecin et son patient. Sans autre indice que le nom, c’est une nouvelle fiche.
- **Lot 8 fictif** : « Monsieur le Directeur » n’est pas une personne (liste de rôles : directeur,
  responsable, client, titulaire…) et ne crée plus de fiche ; Théo/Théophile/Théodore sont un même
  prénom ; « Garage Belle Vue » et « Garage Bellevue » sont le même nom d’entreprise (mêmes lettres
  une fois les espaces retirés). Non traités : sigle contre nom complet (« S.G.E. » / « Société
  Générale d’Entretien »), qui reste une question de fait.
- **Sigle d’entreprise** : « S.G.E. » (lettres isolées) se lie au nom complet qui contient ce sigle
  écrit d’un bloc (« … Entretien SGE »). Sans le sigle dans le nom complet, rien n’est deviné.
- **Couple en arabe** : « السيد والسيدة العلوي » (« و » collé à la civilité qui suit) est lu comme deux
  personnes, comme « M. et Mme ». Le « و » n’est séparateur que devant « الس… » pour ne pas couper
  un mot arabe ordinaire.
- **Points ouverts réglés (fin de nuit)** : (1) « Ben/Al/El » en prénom : un préfixe collé
  (« benmartin ») est redécoupé quand l’autre côté écrit « ben » et « martin » à part (name-glue.ts) ;
  (2) un enfant (date de naissance de mineur) face à une fiche sans date de naissance retire 5 bits :
  la fiche peut être un parent, même sans civilité ; (3) translittération entre écritures : un mot
  arabe, cyrillique, grec ou chinois est romanisé par `any-ascii` (déjà dans package.json, licence ISC)
  et comparé à l’égalité ou aux consonnes (« محمد » = « Mohamed », « Александр » = « Aleksandr »),
  jamais plus fort que le niveau « phonétique » ; le japonais et les noms de famille arabes restent
  hors de portée (lecture chinoise des kanji, voyelles absentes). (4) Instabilité de la lecture IA :
  non corrigée, une température à 0 n’étant pas acceptée par tous les fournisseurs ; les règles ci-dessus
  rendent le résultat prudent (question plutôt que fusion silencieuse) quand la lecture varie.
- **Lecture IA instable** : deux remèdes. (1) La lecture des documents tourne à température 0 quand le
  fournisseur l'accepte (sinon une seconde demande sans température ; le chemin Claude Code n'a pas ce
  réglage). (2) Surtout, ce que le document écrit à côté d'un nom (« M. », « Dr », « (fils) », « épouse
  VIDAL ») est remis dans le nom depuis le texte (`repairParties`), quel que soit ce que le modèle a gardé :
  l'identité ne dépend plus de la variabilité du modèle pour ces marques. Une partie absente du texte
  (nom reformulé par le modèle) reste telle quelle.

## D-336 · Lecture IA plus stable

Les lectures par clé d'API demandent `temperature: 0` (nouvel essai sans elle seulement sur une erreur 400 qui la refuse ; Claude et Codex l'ignorent). Après la lecture, `repairParties` rétablit depuis le texte source ce que le modèle perd d'un tirage à l'autre : civilité, marque de génération (fils/Jr), nom d'épouse. Rien n'est ajouté si les occurrences du texte se contredisent. `association` et `asso` deviennent des mots de liaison des noms d'organisations.

## D-337 · Marques vérifiées sur toutes les occurrences, départages stables

Revue indépendante (Astra) de la lecture IA. `repairParties` n'ajoute plus une génération ou un nom d'épouse que si toutes les occurrences du nom qui en portent une disent la même chose (« père » ici, « fils » là : deux personnes, on s'abstient). Les égalités avant une limite (cartes du contexte, relations par partie) sont départagées par identifiant. Reste à faire, plus lourd : vérifier les marques produites par le modèle, relations par identifiant local, confiance explicite, parties omises.

## D-338 · Confiance des faits

Le modèle doit chiffrer chaque fait de partie. Les anciennes lectures restent valides, une confiance absente vaut le minimum (0) et ne confirme jamais le fait.

## D-339 · Marques contradictoires

Comparaison après normalisation NFC, civilités arabes comprises. Une marque univoque remplace celle du modèle. Après « épouse », seul le premier mot (éventuellement composé avec trait d’union) est repris pour ne pas annexer le verbe suivant.

## D-340 · Parties absentes et catégorie

Avant les fiches, journaliser uniquement le nombre de noms avec civilité et deux mots absents de la lecture. Ne pas inventer une partie. Une civilité ou forme juridique voisine permet de corriger la catégorie.

## D-341 · Contrat de lecture

Le modèle référence chaque partie par son rang à partir de 1. Résoudre ce rang dans la tranche, après correction du nom, avant stockage et classement des relations. Écarter les rangs sans partie. Les six consignes autorisent le calcul des échéances à partir du texte.

## D-342 · Garde-fous après revue Opus

Conserver la société quand le gérant porte le même nom. Limiter les civilités aux initiales majuscules ou sans casse. Accepter les préfixes de noms composés après épouse et protéger les patronymes courts comme Sen.

## D-343 · Identité entre tranches

Le rang de D-341 accompagne désormais la relation jusqu’au contrôle des fiches et au plafonnement par partie. Recalculer les rangs après regroupement des mentions communes aux 500 caractères de chevauchement, à nom normalisé, catégorie et rôle égaux. Les anciens points de reprise sans rang gardent la comparaison par nom.

**Rejeu du 21 décembre 2026** sur 64683e7a avec Electron et Playwright par CDP. Trois espaces de test indépendants, chacun avec les mêmes trois textes fictifs (nom d’épouse, génération fils, Ben au milieu). À chaque tirage, les mêmes trois fiches de personnes provisoires et aucune question. Cette comparaison porte sur les noms, catégories et statuts, sans comparaison des faits individuels.

## D-344 · Conservation des imports et attribution des corrections

La migration 0116 invalide les imports au changement de boîte ou de compte, jamais pour la cadence. Chaque nouvelle décision de dossier conserve son auteur dans l’historique. Les anciens auteurs inconnus restent absents.

## D-345 · Périmètre des actions documentaires

Les alertes de collecte ne portent que sur la collecte, celles du déposant sur ses propres dépôts. Les outils de notes refusent les mutations en périmètre restreint. Seuls le déposant et les gestionnaires relancent une lecture partagée.

## D-346 · Recherche et navigation

La recherche lit le statut actuel et pagine par 50 jusqu’à obtenir les résultats autorisés. Une anomalie efface le filtre qui pourrait cacher sa cible. Une vue centrée sur un fichier montre aussi ses valeurs partagées.

## D-347 · Preuves du graphe

Les valeurs des fiches transmettent leur confiance et leur statut aux arêtes. Les faits en attente restent hors du contexte IA. Une réponse positive rattache la relation au fait validé dans la transaction de réponse. Le cache des fiches est reconstruit à la demande.

## D-348 · Soldes et délais

Identifiant fondé sur les clés normalisées, duplicatas financiers intersources signalés et comptés une fois, répétitions dans une même pièce conservées et signalées. La période limite les mouvements affichés, pas le solde. Une échéance de paiement ne mesure un délai que si la facture est réglée dans sa devise avec une attribution explicite. Une avance ou un trop-perçu reste à vérifier. Les reprises non attribuables restent au dossier.

## D-349 · Reprise des imports et pages mixtes

Ne valider le curseur mail qu’après succès du lot. Les pièces déjà enregistrées sont ignorées à la reprise. Un échec persistant retient le curseur. Scanner et salon isolent les erreurs par fichier. Le salon pagine jusqu’à 30 imports réussis ou épuisement. OCR et texte natif se complètent, les EML incluent les pièces lisibles sur deux niveaux.

## D-350 · Sens et montant des preuves

Une citation financière doit étayer le type d’opération. Les montants entiers et groupés et les dates courtes sont reconnus sans arrondi. Une devise ambiguë ou une formulation inconnue reste à confirmer. Les observations distinctes de même montant dans une pièce conservent chacune une identité.

## D-351 · Rapprochement et coût du graphe

Comparer simultanément les deux ordres du nom, préserver les préfixes des noms de naissance et distinguer les générations dans le signalement. Charger les alias et faits confirmés en deux requêtes par espace, filtrer sur les candidats admis et parcourir une seule fois les liens des pièces du centre.

## D-352 · Retrait des observations obsolètes et révisions de lecture

Suivre chaque observation de fiche par pièce dans `party_observation` (migration 0119) et marquer les validations humaines (`human_review`). À la relecture, retirer les faits automatiques non corroborés qui ont disparu et basculer la source vers une autre pièce corroborante si elle existe. Préserver le texte valide précédent en cas d’échec ultérieur et privilégier les copies décidées par un humain dans les événements de dossier.

## D-353 · Documents longs, points de reprise et anciennes relations

Versionner le contrat de lecture (`READING_CONTRACT_VERSION = 2`) dans l’empreinte des points de reprise pour invalider automatiquement les anciens caches. Laisser les tranches ultérieures compléter le résumé et remplacer le suivi (y compris l’annulation d’une échéance). Résoudre les anciennes relations sans `partyId` par nom normalisé uniquement quand la correspondance est unique.

## D-354 · Garde-fous des suivis et réconciliation à la relecture

Exiger une question concrète, une échéance valide à venir ou une adresse de réponse avant d’enregistrer ou de prendre en charge un suivi. À la relecture, mettre à jour la proposition ouverte si l’échéance change, la retirer si l’échéance disparaît, et ne jamais recréer ni modifier une décision déjà prise par un humain.

## D-304 — Ingestion des fichiers : bornée, et au choix (2026-12-21)

- **Ce que fait une lecture seule** : extraire le texte, classer, mettre à jour les liens, proposer une
  suite. Elle n'écrit plus jamais dans l'agenda (remplace l'ajout automatique de D-303) : un
  événement réveille un agent avec son titre, qui viendrait alors d'un fichier sans qu'un humain
  l'ait vu (contraire à D-081).
- **Modes**, par workspace (table `document_ingestion`) : automatique (défaut), par lot de 5,
  manuel. L'extraction du texte reste immédiate (locale, gratuite) : le fichier est cherchable ;
  seul l'appel au modèle attend (`waiting`).
- **Lot** : compté par bibliothèque. Les fichiers sont classés l'un après l'autre, pas dans un même
  appel : un document ne peut pas peser sur le classement d'un autre.
- **Échec** : `unclassified`, repris au bouton seulement, jamais compté dans un lot (pas de boucle
  d'appels). Avant, il passait « lu » en silence.
- **Droits** : les admins changent le mode ; un membre lance le classement de la bibliothèque
  partagée et de son agent personnel.

## D-355 — Bibliothèque : tenir des milliers de fichiers (2026-12-22)

- **Contexte** : banc d'essai avec 3 052 fichiers fictifs, puis au-delà. Lister les fichiers, ouvrir
  une fiche ou son graphe relisait toutes les notes du disque.
- **Lecture** : quatre fichiers à la fois, jamais deux fois le même ; l'OCR reste un par un (un seul
  moteur, pour la mémoire). Les écritures et les liens restent l'un après l'autre par bibliothèque.
- **Index** : listes, fiches et graphes se lisent dans SQLite (`document_meta`, `document_person`).
  Le disque reste la source : une note modifiée ou supprimée à la main (date plus récente que
  `indexed_at`) est relue avant de répondre. Un index d'une version antérieure n'a pas cette date : il
  se refait seul, une fois.
- **Recherche** : une ligne FTS5 se retire par son `rowid` (`fts_rowid`) ; par son chemin, chaque
  fichier lu parcourait toute la table.
- **Graphe d'une fiche** : au-delà de six fichiers, un nœud par type, six au plus, et les huit fiches
  qui partagent le plus de fichiers ; le reste est compté dans « Autres ». La casse d'un type ne fait
  pas deux catégories.
- **Image abîmée** : Tesseract levait son erreur hors de toute promesse et arrêtait le serveur, puis
  de nouveau à chaque reprise. Elle marque maintenant ce seul fichier en échec.
- **Réponse du modèle trop longue** : elle est coupée à la limite au lieu de perdre toute la lecture.
- **Noms** : après vingt fichiers du même nom, une marque aléatoire remplace le numéro (il y avait un
  plafond de 500).

## D-356 : le site public montre le vrai front, sur des données fictives

- **Showcase** : `apps/web/showcase.html` lance le vrai routeur et les vraies pages, sans serveur.
  `fetch` et `EventSource` sont remplacés par une fausse API (`src/showcase/`), avec des
  fixtures par page et une horloge figée (samedi 14 mars 2026, 8 h 50). Aucune page n'est
  recopiée : le site n'a plus de maquettes dessinées à la main à tenir à jour.
- **Intégration** : le site (`felis-site`) charge le bundle (`pnpm build:showcase`) dans une
  iframe ; la langue et le thème passent par l'adresse et par `postMessage`.
- **Licence** : le bundle servi est du code de l'app, donc AGPL-3.0 (le site est déjà ouvert).

## D-357 — État de felis et diagnostic par l'agent (2026-12-18, tranche 30)

Maquette : `docs/maquettes/etat.html`.

- **Pas de nouvelle table.** L'état se calcule à la demande depuis ce que les modules gardent
  déjà : `gateway_connection.status`/`last_error` et l'outbox `failed`, `sensor.error`,
  `mcp_server.error`, `machine.state`, le dernier `run` en erreur par fournisseur, la base (une
  requête), Docker (par le `spawner`). Une table d'erreurs récentes serait construite en avance
  (règle 2) ; on l'ajoutera si ces champs ne suffisent pas.
- **Codes, pas de textes.** Le rapport (`HealthReport`, zod dans `@felis/shared`) porte des
  statuts (`ok`, `warn`, `err`, `off`), des codes d'erreur et des faits ; le front traduit. Aucun
  jeton ni valeur du coffre : les faits masquent les numéros et identifiants.
- **Qui voit quoi.** Groupes du workspace : administrateurs du workspace. Groupe Instance :
  administrateur de l'instance. Les autres membres ne voient ni l'alerte ni la page.
- **Agent** : outil `diagnose` en lecture seule (`health.read`, autorisé sur soi seulement, pour
  l'agent personnel d'un administrateur). Aucune réparation automatique (règle 5) : l'agent
  explique et propose, l'humain agit.
- **Configuration par le chat** : `propose_gateway` suit le modèle de `propose_mcp_server` (carte
  relue par l'humain, champ secret envoyé au coffre par le navigateur, jamais au modèle). La
  connexion est créée au nom de l'humain qui valide, par la même route que les paramètres.
- **Branche** : la tranche part de `tranche-28` (Gateway non fusionnée) et la suit.

## D-358 — Une échéance repérée : un brouillon, jamais une action (2026-12-22)

Remplace la prise en charge automatique de D-307. Choix de Teo : si un écrit aide clairement,
l'agent le rédige et le dit (« J'ai fait un brouillon pour ça ») ; s'il hésite, il propose de le
faire et attend un clic. Rien ne part sans la personne.

- Le lecteur note `draft` (`prepare`, `offer`, `none`) dans la suite d'un document
  (`follow_up.draft_mode`) ; le texte va dans `follow_up.draft`.
- Le brouillon vient d'un appel de modèle **sans outil**, le texte du fichier en quarantaine : un
  document piégé ne peut produire qu'un texte. Seule la personne qui a ajouté le fichier le voit.
- Un document n'ajoute plus rien seul à l'agenda, ne crée plus de carte sur le tableau commun et ne
  réveille aucun agent : ces trois chemins contournaient l'accord et montraient aux autres membres
  le titre d'un document privé.
- L'envoi reste une demande à l'agent, avec le texte corrigé par la personne, puis l'accord habituel
  de `mail_send`.
- Une pièce jointe abîmée est passée au lieu de bloquer la boîte ; une page scannée vide ne reprend
  plus la place des suivantes.

## D-359 — Fichiers reçus : l'agent décide de les garder, privés par défaut (2026-12-21, tranche 32)

Demande de Teo : envoyer des documents depuis une messagerie ; l'agent juge s'ils valent d'être
gardés (pas une photo envoyée pour une question) ; un papier qui ne concerne que soi reste privé,
sauf si on le dit ou si l'agent demande et qu'on accepte.

- **Gateway** : une messagerie donne les fichiers d'un message (`files` de
  `GatewayInboundMessage`, téléchargés seulement après l'accès vérifié, 20 Mo et 10 fichiers au
  plus) ; ils deviennent des fichiers de la conversation comme dans felis. Un message fait
  seulement d'une photo passe aussi.
- **Plus de rangement automatique** (remplace celui de D-301) : l'outil `keep_file` (action
  `library.write`, ligne « Créer » du demandeur) garde un fichier envoyé par une personne dans la
  conversation. Par défaut dans la bibliothèque **privée** de l'agent personnel de l'expéditeur ;
  dans la bibliothèque commune du workspace (`shared: true`) seulement si la personne l'a dit ou
  accepté, l'agent lui demandant d'abord si c'est utile à d'autres. Une personne sans agent
  personnel (sans compte) n'a pas de bibliothèque privée : le fichier reste dans la conversation
  ou va en commun avec son accord.
- **Lecture par l'agent** : le texte d'un PDF ou d'un Word envoyé lui est donné (avant, seulement
  « non lisible »), pour qu'il sache ce que c'est. Le texte lu est gardé en mémoire (50 fichiers) : la
  conversation entière est relue à chaque tour, un PDF scanné ne repasse pas à l'OCR. Un fichier
  abîmé reste « non lisible » et n'empêche pas l'agent de répondre.

## D-360 — Fichiers illisibles, fichiers perdus et connexions muettes (2026-12-22, revue de #109 à #121)

- **Un fichier abîmé n'est lu qu'une fois** par démarrage : scanner, fichiers de salon et fichiers
  envoyés dans une conversation. La clé suit le contenu (empreinte, ou taille et date sur le
  disque) : un fichier corrigé est relu. Le scanner garde aussi l'empreinte de chaque fichier
  déjà vu, pour ne pas relire tout le dossier chaque minute. Rien en base : un redémarrage retente.
- **Un fichier de messagerie qui n'arrive pas est dit** à l'expéditeur (trop gros, plus de dix,
  téléchargement raté), au lieu d'un silence. Un « oui » ou « non » envoyé avec un fichier décide,
  puis le fichier entre dans la conversation comme un message à part.
- **WhatsApp** : les messages enveloppés (document avec légende, message éphémère, vue unique)
  sont ouverts avec `normalizeMessageContent` de Baileys ; une mention dans une légende compte.
- **État** : une connexion jamais démarrée est un avertissement, une bêta en attente de Meta est
  « éteinte », un compte WhatsApp délié depuis le téléphone est une erreur. Avant, tout était vert.

## D-361 — Lecture des fichiers sans raisonnement (2026-12-22)

Une lecture par clé d'API demande `reasoning_effort: "none"`, et se refait sans ce réglage si le
modèle le refuse (erreur 400). Remplir une fiche à partir d'un texte n'a pas besoin de
raisonnement : sur `deepseek-v4.1-flash`, il faisait passer un fichier de 5 s à 30 s en moyenne et
multipliait les jetons de sortie par six, à contenu équivalent sur les champs comparés. Le chat et
les autres appels ne changent pas. Une valeur hors format ne fait plus perdre la lecture : seuls le
champ ou l'entrée fautifs sont vidés.

## D-362 — Un fichier identique reprend la lecture déjà faite (2026-12-22)

Un fichier neuf dont le contenu est exactement celui d'un fichier déjà lu dans la même bibliothèque
reprend son texte et sa fiche : aucun appel au modèle, aucune seconde suite à faire. Deux copies
arrivées ensemble sont lues l'une après l'autre, et une copie garde les personnes avec lesquelles
elle est arrivée. La recherche ne sort jamais de la bibliothèque, pour ne rien révéler d'une
bibliothèque personnelle.

## D-363 — Fournisseur indisponible : la lecture attend (2026-12-22)

Quota atteint (402), trop de demandes (429), panne (5xx) ou réseau coupé ne font plus échouer les
fichiers : les lectures de cette bibliothèque attendent ensemble, sans occuper la place de celles
des autres espaces, qui paient un autre fournisseur (30 s, doublées jusqu'à 15 minutes, ou le délai
`retry-after` demandé) puis reprennent. Au bout d'environ six heures, le fichier est abandonné comme
avant. Une clé refusée (401, 403) échoue tout de suite : il faut la corriger.

## D-364 — Lire dix fichiers à la fois, avec deux moteurs OCR (2026-12-22)

La file de lecture passe de 4 à 10 places : avec une clé d'API, elles attendent surtout le modèle.
L'extraction et l'OCR, qui occupent la machine, sont limités à 3 fichiers à la fois, et l'OCR tourne
sur deux moteurs quand la machine a au moins 4 cœurs. Les abonnements Claude et ChatGPT lancent un
processus par lecture : 3 à la fois, et le délai d'une lecture ne court qu'une fois son tour venu.
`p-limit` (MIT) sert de limiteur.

## D-367 — Ce qu'un seul fichier peut coûter est borné (2026-12-22)

Un texte très long est lu en 8 tranches au plus (environ 60 pages ; tout reste cherchable), une
image de plus de 50 millions de pixels dans un PDF n'est pas décodée (la page est signalée comme non
lue), et une image que l'OCR ne finit pas en 90 secondes est abandonnée avec son moteur, sans
toucher à l'autre. Un texte qui n'est pas en UTF-8 est lu en Windows-1252. La date d'un long
document est la première trouvée dans l'une de ses tranches.

## D-372 — Un petit scan est agrandi avant l'OCR (2026-12-22)

Sur 33 pages scannées à environ 115 points par pouce comparées à leur original, l'OCR retrouvait
70 % des informations ; l'image doublée en donne 96 % (montants de 66 % à 93 %), pour 0,3 s de plus par
page. L'agrandissement s'arrête à 2 700 pixels de côté ; une grande photo reste telle quelle.
`@napi-rs/canvas` (MIT, déjà tiré par `unpdf`) devient une dépendance directe. `image-size` (MIT)
lit d'abord la taille annoncée : une image de quelques kilo-octets peut en déclarer des gigaoctets.
Le modèle OCR « best » a été essayé : aucun gain.

## D-365 — Pas de suite à faire pour un vieux papier (2026-12-22)

Quand le document date de plus d'un an et n'annonce aucune échéance à venir, aucune suite n'est
proposée, même avec une adresse de réponse ou une question. Importer quinze ans de papiers ne doit
pas remplir « Aujourd'hui ». Sans date lue, rien ne change. Le document reste cherchable.

## D-366 — Les numéros d'entreprise ne sont plus masqués (2026-12-22)

Un numéro annoncé par SIRET, SIREN, RCS ou TVA sur la même ligne, et de la bonne longueur, part en
clair au modèle et dans les fiches : il est public et c'est le meilleur indice pour reconnaître une
entreprise. Un SIRET respecte la clé des cartes bancaires, il était donc masqué comme une carte. Le
reste du masquage (IBAN, cartes, comptes) ne change pas.

## D-368 — La lecture connaît la date du jour et sait quoi retenir (2026-12-22)

La consigne de lecture donne la date du jour et fixe cinq règles : la date est celle d'émission
(fin de période pour un bulletin ou un relevé) ; le premier montant relevé est celui qui engage ;
les parties sont l'émetteur, le destinataire et les personnes concernées, pas les commerçants d'un
relevé ni les noms d'une liste ; un relevé, un bulletin ou une liste ne crée pas d'évènement ; une
échéance passée depuis plus d'un an ne propose pas de suivi.

## D-369 — Une personne, une fiche ; une paire, une question (2026-12-22)

Une même personne est reconnue malgré un déménagement quand un proche de son foyer est nommé avec
elle à la nouvelle adresse. Un prénom seul ne crée plus de fiche : deux indices le rattachent à un
proche, un seul pose une question. Âge et civilité empêchent de confondre un enfant et un parent
homonymes. Un lien entre deux fiches n'est demandé qu'une fois, quelle que soit sa formulation. La
fiche d'un membre est créée dès qu'un document donne son nom complet. Limite connue : deux couples
de mêmes prénoms et nom sont confondus. Détail : `docs/ingestion-nuit/OPUS-identites.md`.

## D-370 — Une faute d'un chiffre sur une naissance pose une question ; « Mlle » ne dit pas l'âge (2026-12-22)

Deux dates de naissance qui ne diffèrent que d'un chiffre, sur le même nom complet, peuvent être une
faute de frappe ou d'OCR : felis demande au lieu de créer une seconde fiche sans rien dire. « Mlle »,
« Miss » et leurs équivalents ne font plus passer une personne pour un adulte. La consigne de lecture
précise la date d'un papier sans date d'émission, et qu'un rôle sans nom n'est pas une partie.

## D-371 — La lecture relève tout, et nomme le papier comme son titre (2026-12-22)

Sans raisonnement, la lecture ne gardait qu'une partie des informations (78 % de celles du texte,
contre 87 % avec raisonnement). La consigne demande désormais d'être exhaustif (montants, lignes,
dates, références, personnes, conditions) et de relire avant de répondre, et de nommer le type d'après
le titre du papier. Rejoué sur 200 fichiers : 99 % des informations, type juste à 98 %, pour environ
2 s de plus par fichier. Le raisonnement « low » a été essayé : quatre à cinq fois plus lent.

## D-373 — Jusqu'à 200 données par fichier, et un service client n'est pas une autre entreprise (2026-12-22)

Un mois d'opérations bancaires dépasse 50 lignes : la fiche en garde désormais jusqu'à 200. « X —
Service client » est rattaché à X.

## D-374 — La lecture nomme toujours l’organisme émetteur et cherche les vrais liens (2026-12-22)

Sans réflexion, le modèle renvoyait surtout « même personne », que felis écarte : 12 liens distincts
entre fiches sur 600 fichiers contre 100 sur `dev`. La consigne demande maintenant les autres liens
(famille, bail, emploi, école, soin, clientèle). En rejeu sur 300 lectures, les liens passent de
moins de 100 à 555, sans perte de complétude ni de vitesse. Elle demande aussi de toujours nommer
l’organisme qui délivre le papier.

Un lien ne joint jamais une partie à sa propre fiche : la consigne dit quelle fiche viser (sur 300
lectures rejouées, 117 paires distinctes au lieu de 100, 4 liens de famille faux au lieu de 9).

Un mot de famille (« conjoint », « enfant »…) dit d’une entreprise est écarté ; quand les dates de
naissance contredisent le sens du lien, il est écrit sur l’autre fiche.

## D-376 — Une validité qui finit un jour appelle un rappel (2026-12-22)

Sans réflexion, la lecture ne proposait plus de renouveler la carte d’identité (2034) ni l’assurance
auto (2027). La consigne le demande pour toute fin de validité à venir ; sur les 15 papiers concernés,
les deux rappels reviennent.

« Miss » et leurs équivalents ne font plus passer une personne pour un adulte. 

## D-375 — Un lien de famille relie des personnes, dans le bon sens (2026-12-22)

Un mot de famille (« conjoint », « enfant »…) dit seul d’une entreprise est écarté ; quand les dates
de naissance contredisent le sens du lien, il est écrit sur l’autre fiche.

## D-377 — Une lecture coûte moins sans lire moins (2026-12-22)

La réponse du modèle fait environ 80 % du coût d’une lecture. Il l’écrit désormais sur une ligne et
sans les `highlight` à false (réglage d’affichage, aucune donnée retirée) ; le contexte n’envoie plus
deux fois la même valeur, ce qui laisse la place à plus de fiches ; la date du jour, jusque-là envoyée
vide, est remplie.

## D-378 — Un lien nomme deux parties du fichier, pas une fiche (2026-12-22)

Neuf liens utiles sur dix joignent deux parties du même fichier. Le modèle les désigne par leur
position ; le code trouve leurs fiches une fois créées. Avant, un lien se perdait si la fiche de
l’autre n’existait pas encore, et chaque lien coûtait un long identifiant. Une fiche que le fichier ne
nomme pas reste désignée par un identifiant court (« c3 »).

## D-379 — Un lien dit à l’envers est remis à l’endroit par le code (2026-12-22)

Quand le mot du lien est le rôle de l’autre partie dans le fichier (« Amazon, client de Julien » alors
que Julien est le client), les deux bouts sont échangés. Un « conjoint » attribué à une entreprise
revient à la seule autre personne que l’indice nomme, sinon il est écarté. « Léa, Tom, Inès Roy » donne
trois fiches, sans les données du groupe. Le contexte n’envoie plus les fiches que rien ne rattache au
fichier (ni valeur commune, ni mot du nom) : sur 593 lectures rejouées, aucune ne portait de lien.

## D-380 — Les parties s’écrivent avant leurs liens (2026-12-22)

Le schéma demandait les liens avant la liste des parties : le modèle numérotait des parties qu’il
n’avait pas encore écrites, et se trompait (« la banque, conjointe de Julien »). L’ordre est inversé,
sans un token de plus. Un lien de famille n’est plus caché par « cliente sur la même facture », et ne
compte plus dans la limite de deux liens par partie : une mère de trois enfants les garde tous.
Les liens entre parties d’un même fichier vont jusqu’à cinq par partie : à deux, la crèche perdait
l’enfant dès que les deux parents étaient ses clients.

## D-381 — Le nom écrit à l’identique l’emporte sur le diminutif (2026-12-22)

« Tom Azur » pouvait être la fiche « Tom Azur » ou un diminutif de « Thomas Azur » : felis posait la
question et, en attendant, écrivait les liens de Tom chez son cousin. La seule fiche écrite à
l’identique est désormais choisie, sauf si le fichier prouve le contraire (naissance, numéro de
sécurité sociale, SIREN) ou donne un identifiant de l’autre. Un lien ne s’écrit plus sur une fiche
qui n’est encore qu’une question : s’il n’est dit nulle part ailleurs, il manque jusqu’à une relecture
du fichier. Une réponse coupée avant la fin est redemandée une fois.

## D-382 — Un papier sans date prend celle où il commence à compter (2026-12-22)

Le modèle relevait « Date d’ouverture des droits » d’une carte Vitale mais laissait le papier sans
date ; trois formulations de la consigne n’y ont rien changé. Le code reprend la date d’émission, de
délivrance, d’ouverture des droits ou de début de validité déjà lue, sans aucun token.

## D-383 — Un sigle de trois lettres ne suffit pas à fusionner deux entreprises (2026-12-22)

« MAE » est le sigle de plusieurs entreprises : sans autre indice commun, felis pose la question au
lieu de réunir les fiches. « (fils) » après un nom, dans un papier de succession, est un lien de
parenté et ne crée plus une seconde personne. Un lien écarté par quelqu’un ne revient pas à la lecture
suivante, et le nom d’une fiche privée n’est jamais écrit sur une fiche que d’autres voient.

## D-384 — ChatGPT reçoit un format sans champ facultatif (2026-12-22)

L’abonnement ChatGPT refuse toute la demande si un seul champ du format de réponse est facultatif :
depuis D-378, il ne lisait donc plus aucun fichier. Chaque champ facultatif lui est demandé et peut
valoir null ; les autres fournisseurs gardent le format court. Vérifié avec un vrai appel.

## D-385 — Un document supprimé passe trente jours dans une corbeille (2026-12-22)

Le fichier et sa note sont déplacés dans `.documents-trash/<id>/` de la bibliothèque, avec de quoi
les remettre (à part de `.trash`, la corbeille des notes, qui liste et vide tout ce qu’elle contient), et l’index est effacé : ni la recherche ni les agents ne les retrouvent, sans filtre
à oublier ailleurs. Les informations de fiches venues de ce seul fichier et les questions sans
réponse partent ; ce qu’une personne a validé reste. Les rappels à venir créés depuis le document
partent si on le demande. Restaurer fait relire le fichier par l’agent (le texte déjà extrait est
gardé), seul moyen de reconstruire les informations. Peuvent supprimer : la personne qui a ajouté le
fichier et qui gère l’espace ; aucun outil d’agent.

Reprise le 2026-12-26 dans la nouvelle interface, après une première version laissée de côté.

## D-387 — L'app téléphone : Expo, un sous-module, et l'instance dans une vue web (2026-12-22)

- **Expo (React Native), un seul code TypeScript** pour iOS et Android. `expo-widgets` (stable
  depuis le SDK 56) écrit même l'activité en direct et la Dynamic Island en TypeScript. Remplace
  Capacitor, envisagé d'abord : à couverture égale, Expo permet de rendre un écran natif plus tard,
  sans changer d'outil. Tout est MIT.
- **L'interface reste celle du front**, dans une vue web en plein écran, comme l'app Mac. La
  réécrire en composants natifs ferait deux interfaces à tenir. Sont natifs : la liaison, les
  réglages du téléphone, les notifications, l'activité en direct.
- **Sous-module `apps/mobile`** (demande de Teo), dépôt privé `thx-42/felis-mobile`, avec son
  propre `pnpm install` : React Native impose ses versions et 500 Mo de dépendances, que les
  autres worktrees n'ont pas à porter. Il ne peut donc pas importer `@felis/shared` ; il lit
  `/api/panel` avec ses propres schémas zod, limités à ce qu'il utilise.
- **Connexion** : l'autorisation d'appareil de l'app Mac (D-192), client `felis-mobile`. Le QR code
  n'est qu'un point de rendez-vous : 128 bits aléatoires, 5 minutes, un seul usage, gardé haché en
  mémoire. Il n'accorde rien ; le propriétaire confirme sur l'ordinateur, code à l'appui.
- **Session de la vue web** : `GET /api/phone-session` échange le jeton contre le cookie habituel,
  car une vue web n'envoie d'en-tête qu'à sa première requête. Les cookies reçus sont ignorés et la
  redirection reste sur l'instance.
- **http seulement sur un réseau privé** : ailleurs, l'app refuse l'adresse.
- **`mine` dans `/api/panel`** : le tour a été demandé par le lecteur (`run.requester_user_id`).
- **Autoriser** passe par la route de la carte (D-183). Depuis l'activité, l'app s'ouvre, montre la
  demande encore en attente, puis déverrouille : un lien `felis://` peut venir de n'importe où.
- **Le droit `aps-environment` est retiré** tant que le compte Apple est gratuit, sinon la signature
  échoue. Le relais de notifications (l'éditeur de l'app est le seul expéditeur admis par Apple et
  Google) attend le compte payant.

## D-388 — Un script de workflow reçoit les valeurs en variables (2026-12-23)

`{{ node.field }}` était collé tel quel dans le script : le texte d’un mail ou d’une page pouvait y
devenir une commande. La valeur est maintenant donnée au shell comme une variable, à l’endroit où elle
est écrite, entre guillemets, entre apostrophes ou sans rien ; les scripts existants ne changent pas.
Limite : dans un here-document à délimiteur cité (`<<'EOF'`), le shell ne lit aucune variable.
Au-delà des exécutions simultanées permises, ce qui se déclenche (mail, webhook, horaire, reprise)
est enregistré et attend son tour ; seul un lancement par l’API directe est encore refusé.

## D-389 — Un agent personnel ne reçoit rien d’un autre que son propriétaire (2026-12-23)

Serveurs MCP, projets et souvenirs : seul le propriétaire en donne à son agent personnel, même quand
un autre possède le workspace ; qui gère le projet peut toujours retirer le droit. Les autres voient
qu’un changement a été demandé, pas son texte. Deux agents personnels de propriétaires différents se
demandent l’accord comme le ferait un agent du workspace. Tout changement d’un fichier d’agent part
de ce que le fichier dit à cet instant (`changeAgentFile`), et une proposition acceptée ne touche que
ce qu’elle changeait : si ce point a bougé depuis, elle est refusée. Fermer un salon n’en sort pas une
personne dont le rôle est au-dessus. Retirer un serveur MCP retire les droits donnés sous son nom.

## D-390 — Un contenu venu d’ailleurs est lu avec des limites (2026-12-23)

- Un fichier reçu par mail ou par messagerie est présenté au modèle comme une donnée, où qu’il soit
  rangé ; les pages web comptent comme du texte extérieur pour le garde (D-096).
- Un fichier Office est refusé au-delà de 150 Mio une fois déplié (`fflate`, déjà tiré par
  `officeparser` ; `mammoth` n’a aucune limite), une image au-delà de 100 millions de pixels.
- Une seule règle dit quelles adresses sont publiques (`net/egress.ts`) ; `ipaddr.js` est retiré.
- Une personne sans compte n’est pas « personne » : un compte prêté réservé à son propriétaire ne la
  sert pas (D-213). La lecture seule d’un salon vaut aussi depuis une messagerie (D-230).
- Un secret donné en argument d’un serveur MCP va au coffre, comme dans `env`.

## D-391 — Un texte ouvert avant un changement n’écrase plus ce changement (2026-12-23)

Un élément du coffre, une note ou un skill s’enregistre avec la version d’où part le formulaire : la
date de modification, ou pour un skill (qui n’en a pas) son texte d’origine. Si l’élément a changé
depuis, l’enregistrement est refusé et la saisie reste à l’écran. Le champ est facultatif : les
agents et les autres clients de l’API gardent leurs appels. Le tableau, lui, montre chaque clic tout
de suite et envoie les changements l’un après l’autre.

## D-392 — Une lecture retardée n’est pas un fichier abîmé (2026-12-23)

- Un abonnement (ChatGPT, Claude) arrivé à son quota met la lecture en attente comme les autres
  fournisseurs (D-363) ; un « réessaie dans 0 seconde » attend quand même trente secondes.
- Si le moteur de lecture des images ne démarre pas, le fichier n’est plus dit abîmé : sa lecture se
  relance, et les scans et pièces jointes sont repris d’eux-mêmes.
- « Aujourd’hui » et la limite par jour suivent le fuseau du workspace.
- Celui qui a déposé un fichier répond à la question qu’on lui pose (D-306), même sans voir la fiche
  (D-299) : la question ne dit que ce qui vient de son fichier.
- Une relecture qui ne demande plus rien retire la proposition encore ouverte.

## D-393 — L’éditeur du Mac écoute sur un fichier, et un projet qui travaille ne s’arrête pas (2026-12-23)

- **Éditeur en mode dossier** (complète D-174) : code-server n’écoute plus sur un port de la machine
  mais sur une socket Unix dans un dossier réservé au compte. Le numéro de port échangé avec le
  serveur reste, il désigne cette socket : le protocole ne change pas.
- **Inactivité** (complète D-137) : un projet dont un agent est en train de répondre n’est pas
  arrêté. Un agent qui attend une réponse humaine ne le retient pas.
- **Démarrer et arrêter** : ce qui a été demandé en dernier l’emporte. Un démarrage demandé pendant
  un arrêt passe après lui.
- **Taille** : elle s’applique au prochain démarrage, sans refaire le conteneur.
- **Processus** : un serveur laissé en arrière-plan s’arrête avec son projet, et un serveur MCP local
  avec sa connexion. Ce dernier se retrouve par une variable d’environnement qui porte l’identifiant
  de session.

## D-394 — Un long scan est lu en entier (2026-12-23)

Choix de Teo : la lecture des images s’arrêtait à 20 pages par PDF, elle va maintenant jusqu’au bout
(garde-fou à 1 000 pages, contre un fichier fait pour ne jamais finir). La lecture des images se fait
sur la machine ; seul le texte, plus long, coûte davantage à l’IA qui le range. Les images de chaque
page sont libérées après lecture. Un fichier joint dans une conversation, dont l’agent ne garde que
les 100 000 premiers caractères, n’attend pas la lecture des pages qui suivent.

## D-395 — Supprimer une conversation laisse son début à celles qui la continuent (2026-12-23)

Choix de Teo : une conversation partie d’un message d’une autre lisait le début dans cette autre, et le
perdait à sa suppression. Le début y est maintenant recopié avant la suppression, avec les fichiers
qu’il montre ; il y reste donc visible. Un fichier privé que plus aucune conversation ne montre est
toujours effacé. Les identifiants des copies gardent l’ordre des messages.

## D-396 — Le réseau local d’un ordinateur d’agents est coupé par défaut (2026-12-23)

Choix de Teo : un ordinateur d’agents n’atteint plus la box, l’imprimante ou le NAS, sauf si un humain
l’ouvre, dans les réglages de l’ordinateur ou sur la carte que l’agent propose
(`propose_local_network`), en un clic. Il faut le droit de régler le workspace. Les ordinateurs
existants sont coupés aussi. Même règle que les projets (D-156) : les ordinateurs coupés sont sur le
réseau Docker `felis-computers-cut`, dont l’interface commence par `chp`. Changer de réseau demande un
nouveau conteneur : l’ordinateur s’endort puis redémarre, ses fichiers restent ; refusé pendant qu’un
agent y travaille. Là où les règles ne peuvent pas être posées (Docker sans root), l’ordinateur démarre
quand même et la page des machines le dit, comme pour les projets.

## D-397 — « Ce Mac » demande dans quel workspace ouvrir un dossier (2026-12-23)

Choix de Teo : la page prenait le premier workspace de la personne. Avec plusieurs workspaces, elle
demande lequel, un bouton par workspace ; avec un seul, rien ne change. Chaque dossier dit où il est.

## D-398 — Une seule référence pour l’interface (2026-12-23)

- Teo a validé la maquette « Felis, plus simple » (`docs/maquettes/simple/`). Elle devient la
  référence visuelle et remplace l’apparence des maquettes précédentes, dont celle de l’atelier de
  code (tranche 33) ; le travail serveur de la tranche 33 est gardé.
- `docs/interface.md` en tire les règles. Sa lecture est obligatoire avant toute modification
  d’interface (`AGENTS.md`), pour les humains comme pour les agents.
- Un groupe d’agents, ou un salon à plusieurs agents, a toujours un chef. Le serveur l’applique, et un
  chef est nommé dans les groupes existants qui n’en ont pas.
- L’intégration se fait par lots dans la tranche 35, chaque lot utilisable seul.

## D-399 — Choix faits en portant la maquette dans l’app (2026-12-23)

- **Réglages** : une seule liste, sur une page dans la coque. Elle ne s’empile pas dans l’historique.
- **Studios plein écran** (création, code, objectif, automatisme, agent) : sans colonne ; on en sort
  par leur bouton de retour.
- **Agent principal** : une préférence de l’appareil, pas une donnée du compte.
- **Espaces** : ouverts depuis une feuille, et leur ordre se règle en glissant.
- **Code** : envoyer un message allume le projet. Sa conversation commune s’ouvre depuis sa page.
- **Vocabulaire français** : « espace » (plus « workspace »), « savoir-faire » (plus « skill »),
  « Réglages › … » pour tous les chemins. Les noms techniques lus par les modèles ne changent pas.
- Ce que la maquette montre et que le serveur ne sait pas faire n’est pas affiché : la liste est
  dans `docs/tranches/35.md`.

## D-400 — Limites, relais et garde-fous des modèles (2026-12-23)

- **Plafond de dépense** : par espace et par mois, calculé avec les prix publics. Atteint, les appels
  payés au jeton sont refusés ; les abonnements continuent. Un seuil prévient avant.
- **Garde-fous** : le même appel d’outil répété est refusé à 6, et le tour s’arrête à 10. Le nombre
  de tours entre agents et de sous-agents en même temps se règle par espace.
- **Compte plein** : un message en attente passe au compte suivant choisi dans l’espace. Chaque compte
  n’est essayé qu’une fois par tour, donc aucune boucle quand tous sont pleins.

## D-401 — Essai à blanc d’un automatisme (2026-12-23)

- Un essai à blanc n’a que les outils d’une **liste blanche** qui lisent. Un outil nouveau n’y entre
  donc jamais tout seul.
- Heures de calme : un automatisme prévu pendant ces heures glisse à leur fin.
- La corbeille des notes se vide après 30 jours, comptés à partir du premier passage qui la voit.

## D-402 — Import de mots de passe (2026-12-23)

- L’export CSV d’un autre gestionnaire est lu **dans le navigateur** (`papaparse`, MIT) : le fichier
  n’est jamais envoyé, seulement les éléments choisis, par la route habituelle du coffre-fort.

## D-403 — Sauvegardes de l’instance (2026-12-23)

- Chaque nuit, felis copie sa base (copie en ligne de SQLite, vérifiée par `quick_check`) et ses
  fichiers dans `backups/`, à côté des données. Un même contenu n’y est qu’une fois. On garde 7 ou
  30 jours, jamais moins que la dernière. Une nuit manquée est rattrapée dans la journée.
- Ces copies protègent d’une erreur, pas de la perte de la machine : pour cela, il y a **l’export**.
  L’administrateur redonne son mot de passe (et son code s’il en a un), puis choisit une phrase
  secrète. Le fichier est chiffré (scrypt, AES-256-GCM) et contient la clé du coffre-fort. felis ne
  garde pas la phrase ; le lien ne sert qu’une fois.
- **Restaurer** se fait sur la machine, felis arrêté : `pnpm admin:restore <fichier>`. Tout est
  déchiffré et vérifié à part avant d’être mis en place, et seulement dans un dossier vide. Pas de
  restauration par le web : une instance non installée n’a pas à accepter un gros fichier.
- Les volumes Docker (ordinateurs des agents, projets) ne sont pas inclus : l’écran le dit.
- Dépendance ajoutée : `tar-stream` (MIT).

## D-404 — La passkey reste un second facteur (2026-12-23)

- La maquette montrait « Entrer avec mon visage ». **D-205 est maintenue** : le mot de passe reste
  obligatoire et la passkey vient ensuite. « Je n’y arrive pas » explique les codes de secours et la
  commande de récupération ; pas de lien par e-mail, car felis n’en envoie pas.

## D-405 — Règles des interfaces dessinées par les agents (2026-12-23)

- Dix règles sont dans la consigne de `show_ui`. Felis **mesure** celles qui peuvent l’être
  (`uiProblems`, partagé par le serveur et l’écran des règles) : un seul bouton principal, au
  libellé clair ; quatre éléments au plus dans une ligne ; six champs et quatre boutons au plus ;
  pas d’émoji décoratif. Une carte qui en casse une repart au modèle avec ce qu’il doit changer.
  La taille des touches et le passage à la ligne sont tenus par la feuille de style.
- Pas de « recettes » propres à felis : les huit exemples sont de vraies cartes A2UI (D-047), donc
  rien de nouveau à apprendre pour le modèle ni à maintenir.
- Réglages d’espace dans `aiSettings` (JSON, sans migration) : style, vérification, pages libres
  (sans elles, `show_html` n’est ni proposé ni accepté), et ce qu’un design suit (une charte écrite
  par l’humain, le style du projet, ou un tirage comme avant).

## D-406 — On adopte son chat, puis il pose cinq questions (2026-12-23)

- Le premier passage (`/welcome`) remplace les pages fournisseur, modèle et naissance : une
  couverture, le choix du chat (couleur, nom), puis nom, protection, IA, première aide et espace,
  demandés dans la conversation. La naissance par conversation (D-283) reste pour les agents suivants.
- `POST /workspaces/:ws/agents/adopt`, dans l’espace personnel seulement : l’agent est complet dès
  sa création, et son premier message vient du catalogue. Aucun modèle n’est appelé avant que la
  personne écrive.
- L’avancement est gardé dans l’onglet (`sessionStorage`) : relier ChatGPT peut recharger la page.
- La clé d’API passe par le formulaire habituel, jamais par un message (règle 3).

## D-407 — Réglages du code par espace (2026-12-23)

- Table `workspace_code` (JSON validé par zod) : branche, préfixe, mode et répondant de départ. Un
  choix fait dans une conversation l’emporte ; un répondant dont le compte a disparu rend la main à
  l’agent. Seul le droit « gérer l’espace » les change.

## D-408 — Rejouer une requête dans les devtools (2026-12-23)

- Une seule étape de modèle, avec la liste d’outils enregistrée mais **sans `execute`** : aucun outil
  ne tourne. Administrateur d’une nightly et membre du fil seulement ; comptes à clé d’API
  uniquement ; mêmes plafonds qu’un tour neuf, et la consommation est comptée.

## D-409 — La page d’un agent est une création (2026-12-23)

- `agent_page` lie un agent à une création ordinaire, qu’il désigne avec `my_page` en la créant.
  Mêmes droits, même cadre isolé, même historique : aucun second système de pages.
- Ses chiffres (tâches finies, en cours, réponses) sont comptés par felis. Le « temps gagné » de la
  maquette n’est pas affiché : rien ne permet de le mesurer.

## D-410 — Les modèles gratuits d’OpenCode, par son propre programme (2026-12-23)

- **Demande** (Teo) : commencer sans compte ni clé, en disant clairement que c’est limité.
- **Contrainte** : OpenCode réserve ces modèles à son logiciel (D-028, et sa doc : « Free-tier chat
  models require OpenCode »). On ne l’imite pas (règle 7) : felis lance le **vrai** `opencode`, non
  modifié, par le protocole qu’il offre aux autres programmes (ACP, `@agentclientprotocol/sdk`), et
  s’y annonce `felis`. OpenCode Go reste un appel direct avec une clé.
- **Installation** : version fixée et empreinte SHA-256 par archive (`providers/opencode/release.ts`),
  téléchargée dans le dossier de données au premier usage. Elle pèse 230 Mo une fois ouverte : ni
  l’image ni l’app ne l’embarquent.
- **Outils** : tous ceux d’OpenCode sont refusés (`"*": "deny"`), le modèle ne les voit pas. Les
  nôtres passent par un serveur MCP propre au tour, sur `127.0.0.1`, derrière un jeton jetable, puis
  par le même pont que Claude et Codex, donc par `authorize()`.
- **Un tour = un processus et un dossier temporaire**, effacé ensuite. Le fil est relu en résumé à
  chaque tour (D-037) : plus de jetons, mais aucune conversation ne reste chez OpenCode sur le disque.
- **Limites** : le quota est fixé par OpenCode et semble lié à l’adresse IP. Atteint, il devient
  `QUOTA_REACHED` avec l’heure de reprise, et les relais prennent la suite. Pas de tâche déléguée.
- **Vie privée** : certains modèles gratuits gardent les messages. Le premier proposé est
  `hy4-flash-free`, sans conservation selon OpenCode ; l’écran prévient pour les autres.
- **Accueil** : la liste de tous les fournisseurs s’ouvre directement dans la conversation, le
  gratuit en premier, et la conversation reste calée en bas.

## D-411 · Retours sur la refonte : outils épinglés et réglages d’un salon en fiche

- **Colonne** : Aujourd’hui, les outils épinglés (Agenda, Fichiers, Tâches par défaut) et « Tous les
  outils », qui ouvre l’écran en cartes. On y épingle ou détache à la punaise ; les mêmes choix
  sont dans Apparence. Le choix reste par appareil (D-132). La barre du téléphone ne change pas.
- **Réglages d’un salon** : une fiche lue de haut en bas, par-dessus la conversation, à la place
  de la page à onglets (D-244). Elle refuse de se fermer tant qu’un changement n’est pas
  enregistré. L’ancienne adresse renvoie à l’espace.
- **Accueil** : le nom et les salons de l’espace proposé se modifient avant sa création.

## D-412 — La voix sur le téléphone : le moteur de l'app Mac, dans un module natif (2026-12-23)

- **sherpa-onnx 2.0.3**, le moteur et la version de l'app Mac (D-197), appelé par un petit module
  Expo (Swift et Kotlin) de `felis-mobile`. `react-native-sherpa-onnx` est écarté : resté au moteur
  1.12, il ajoute FFmpeg et libarchive. FluidAudio (puce neuronale) n'existe que chez Apple : à revoir
  si Parakeet se montre lent sur iPhone.
- **Moteur récupéré au `prebuild`**, empreinte vérifiée : le framework iOS sur pub.dev et l'archive
  Android sur GitHub, publiés par les auteurs. Trop lourd pour git.
- **Modèles téléchargés fichier par fichier** depuis les dépôts Hugging Face des auteurs, à une
  révision fixe, chaque fichier vérifié : rien à décompresser sur le téléphone, et une installation
  coupée reprend aux fichiers déjà bons. Ils restent hors des sauvegardes du téléphone.
- **Parakeet caché sous 5 Go de mémoire**, Whisper turbo absent (1 Go) : le système tuerait l'app.
- **`window.felisMobile.voice`** donne à la page les mêmes fonctions que l'app Mac ; Réglages › Voix
  et la dictée servent donc aux deux. Le micro s'ouvre dans la page, le son est joué par l'app :
  quatre minutes de voix ne passent pas par la vue web, et la lecture continue écran verrouillé.
- **Lecture phrase par phrase** : le moteur rend un texte d'un seul bloc, la première phrase
  n'attend donc plus les autres.
- **La dictée attend une relecture** sur téléphone (choix de Teo), avec un réglage pour l'envoyer
  aussitôt. L'app Mac garde l'envoi direct.

## D-413 — Un seul décor pour les apps Mac et téléphone (2026-12-24)

Maquette validée par Teo : Felis est une maison, un chat y habite, et les écrans
ne changent pas de décor, ils déplacent la caméra et le chat.

- **Un moteur écrit une fois**, dans `apps/desktop/src/scene/` : un canvas, sans dépendance. Aucun
  moteur de jeu ne se justifie pour un paysage et un chat ; le chat vient du dessin du web.
- **Sur le téléphone, la même page dans une vue web**, derrière des écrans natifs. `node
  scripts/phone-scene.ts` (dans `apps/desktop`) la construit en un fichier de 27 Ko commité dans
  `felis-mobile`, dont le dépôt ne peut rien importer d'ici. À relancer quand le décor change.
  Skia est écarté : plusieurs Mo et un second dessin à tenir à jour.
- **Tout ce qui s'affiche est vrai** : la maison monte au rythme du téléchargement, la lumière
  s'allume quand un Felis répond à l'adresse, l'essai suivant arrive bien à la fin du décompte.
- **Une instance éteinte au lancement** a son écran (« Personne ne répond ») au lieu d'une attente
  sans fin. Une instance encore connectée se rouvre sans nouveau code.
- **Notifications du téléphone demandées à la fin de l'arrivée**, une fois leur usage expliqué, et
  plus au premier affichage. Le téléphone relié est enregistré avant ces derniers écrans.
- **Accès à l'écran du Mac** : un liseré de pixels entoure l'écran tant qu'un agent s'en sert. La
  fenêtre est traversée par les clics et macOS est prié de la laisser hors des captures. Le chat
  montré est celui de Felis, pas celui de l'agent : les messages entre le serveur et l'app refusent
  tout champ inconnu, l'ajouter couperait les apps déjà installées.
- **De vraies maisons et de vraies mascottes** (retour de Teo du 2026-12-24) : plus d'oreilles sur les
  toits ni de fenêtres qui clignent. Le décor est peint à part puis agrandi, et les chats sont
  dessinés par-dessus à la résolution de l'écran (`scene/layers.ts`).

## D-414 — L'heure et le menu à l'extérieur des bulles, les devtools à portée (2026-12-24)

Retours de Teo après essai :

- L'heure est hors de la bulle, au niveau de sa dernière ligne, visible sur la dernière bulle d'une
  suite. Le haut-parleur et le « ⋯ » viennent à côté d'elle au survol ; sous le message quand un
  tableau ou du code prend toute la largeur.
- Le statut se lit sous son propre nom, et chaque choix du menu porte son point. La visite ne se
  relance plus que depuis les réglages.
- Les devtools (D-276) s'ouvrent aussi depuis la fiche de la conversation, toujours pour
  l'administrateur d'une nightly seulement. `/devtools` reste.

## D-415 — Ce qu'on demande sur un écran s'y répond (2026-12-24)

Retours de Teo après essai :

- **Un automatisme a sa propre conversation**, ouverte à côté de sa phrase au premier message, une
  par personne (`workflow_chat`). Elle réutilise les fils d'artefact (`for_artifact`) : hors de la
  liste des messages, supprimée avec l'automatisme. L'agent sait lequel il modifie. Sa proposition
  s'affiche à la place de la phrase, avec « Refuser » et « Adopter » ; rien ne change avant.
- **La phrase dit « En semaine »** au lieu de l'expression cron `1-5`.
- **Atelier d'une création** : taille « adaptée à la place » par défaut, vrai plein écran, frise des
  versions seulement à partir de la deuxième et masquable. L'onglet Code montre les fichiers avec
  leurs lignes ajoutées et retirées, et un éditeur : **CodeMirror 6** (MIT, chargé à la demande,
  bien plus léger que Monaco). Enregistrer publie une nouvelle version, refusée si une autre est
  arrivée entre-temps.
- **Sessions** : une fenêtre de recherche avec le logo de la messagerie d'où vient chacune.
- **En-têtes sur une ligne** : agenda, tâches (« Tâches / tableau ») et automatismes. Le trait sous
  les événements de l'agenda et la phrase de conseil disparaissent.

## D-416 — Les réglages prennent la place de la colonne, un onglet neuf ouvre Aujourd'hui (2026-12-24)

Retours de Teo après essai :

- **Une seule navigation à la fois** : sur ordinateur, la liste des réglages (les siens, ceux d'un
  espace, ceux d'un agent) remplace la colonne des conversations. « Retour », en haut, ramène à la
  dernière page vue hors des réglages, pas à l'étape précédente de l'historique.
- **« + » ouvre Aujourd'hui** dans l'espace où on est, au lieu de reprendre la page en cours.
- **L'agenda pose une répétition à chaque heure où elle a lieu** (complète D-134) : les vues jour et
  semaine ne dessinent plus un bloc du premier passage au dernier. Plusieurs passages dans la même
  heure restent un seul repère, avec leur nombre. Le mois et les listes gardent une ligne par jour.
- **La phrase d'un automatisme ne montre ni adresse, ni script, ni consigne** : chaque étape se dit
  (« consulte open-meteo.com, puis analyse le résultat, puis t'écrit en privé »), le détail s'ouvre en
  touchant le mot. L'agent qui dessine un automatisme nomme désormais ses étapes de la même façon.
- **L'IA n'écrit jamais à la place de la demande** : pour un nouvel objectif, l'agent ne rend que des
  critères. Ils s'ajoutent à ceux de la personne, et l'écran dit qui les a écrits. Avant, il
  remplaçait aussi le texte de la demande.
- **Dans une phrase, un agent nommé porte son visage et un outil son logo**, juste après le nom.
- **Un objectif montre le travail de ses agents**, tour par tour, à côté du résultat : outils
  utilisés, ce qu'ils ont rendu, ce que l'agent a dit. Le fil de travail reste celui d'une conversation
  privée : `workThreadId` n'est donné qu'à qui peut déjà la lire (`readsThread`).
- **Un objectif atteint se continue** : « Continuer à partir de ce résultat » lance un nouvel
  objectif lié (`goal.after_goal_id`), dont l'agent reçoit la demande et le compte rendu du premier.
  « Demander une reprise » reste pour corriger le même. Il faut pouvoir agir sur le premier ; un
  résultat né dans un salon fermé y reste, et ne se confie pas à un agent qui n'y est pas.
- **La recherche est à droite de la barre d'onglets**, au même endroit sur toutes les pages, réglages
  compris. La barre reste donc affichée même avec un seul onglet.
- **La colonne de gauche se replie** par le bouton au début de la barre d'onglets, ou ⌘\ ; l'app
  retient ce choix. Repliée, elle disparaît en entier : pas de bande d'icônes à moitié utile.
- **Une automatisation se supprime** depuis sa carte ou sa page, après confirmation : ses passages et
  les conversations à son sujet partent avec elle.
- **Une carte s'ouvre en large sur ordinateur** : son contenu à gauche, ses commentaires à droite.
- **Les nouveaux fichiers se lisent toujours seuls** (remplace les modes de D-304 et leur table) : le
  choix entre automatique, par lot et manuel n'aidait personne. Le bouton « Lire maintenant » ne
  paraît que s'il reste des fichiers, après un échec par exemple.
- **Fichiers, sans aucun fichier** : ni recherche ni filtres, une zone où les déposer et des exemples
  de ce qu'on pourra demander. Sur ordinateur, titre, onglets et ajout tiennent sur une ligne, et
  un fichier se dépose n'importe où sur la page.
- **La fiche d'un fichier tient dans la fenêtre** sur ordinateur : la page entière à gauche, qui
  s'agrandit d'un clic, et tout ce qui a été lu à droite, sans changer d'onglet.
- **La carte des liens ne montre que les axes majeurs** (complète D-311) : dans une grande
  bibliothèque, seulement les personnes et entreprises, chacune reliée par son lien le plus fort. Un
  fichier compte comme un lien entre ceux qu'il cite, d'autant moins qu'il en cite beaucoup ; un trait
  épais dit beaucoup de fichiers communs. Les liens d'une personne sortent tous quand on la choisit,
  et « Fichiers » les rajoute. Qui n'est relié à personne n'est pas sur cette carte.
- **Une question à la fois** : les deux noms et le lien proposé sont dessinés, la réponse fait venir la
  suivante et s'annule pendant cinq secondes. Ni score ni calcul à l'écran. Échéances et
  contradictions passent dans une liste à part, une ligne chacune.
- **Docker a une minute pour se relier au démarrage** avant que l'état ne le dise en panne.
- **Un ordinateur sans agent demande qui s'en sert**, sur sa carte, au lieu d'un « Réveiller » grisé.
  Son état est sous son nom, réveil et réglages à côté. Le seul agent d'un espace reçoit d'office
  un nouvel ordinateur (l'interrupteur reste visible avant de créer).
- **Activer l'A2F tient en deux colonnes sur ordinateur** : QR code et clé d'un côté, codes de secours
  et saisie de l'autre. Un clic sur un bloc de codes le copie.
- **Créer un agent se voit toujours** : « Nouvel agent » est écrit sous les visages de la colonne, quel
  que soit leur nombre, et ⌘K le propose. La fenêtre dit d'abord ce qui va se passer (tu lui parles, il
  se propose, tu valides) ; le modèle habituel de l'espace est déjà choisi et se change d'un clic. Dans
  son espace personnel, elle ne propose plus d'agent d'espace.

## D-417 — L'app téléphone joint un felis de partout, par un relais aveugle (2026-12-24)

Demande de Teo : un relais utilisé par défaut par toutes les instances, chiffré de bout en bout,
hébergé par lui, remplaçable dans les réglages, en Rust, dans un sous-module.

- **Un tunnel d'octets, pas une API** : l'app affiche l'interface de l'instance dans une vue web. Le
  relais (`apps/relay`, dépôt `thx-42/felis-relay`) joint deux WebSocket sortantes et recopie. Sans
  base ni compte. Un tunnel par connexion : pas de multiplexage à écrire, et une image lourde ne
  bloque pas le reste.
- **TLS 1.3 de l'instance au téléphone**, plutôt qu'un protocole maison : `node:tls` d'un côté,
  `rustls` de l'autre. L'identité d'une instance est le hachage de sa clé Ed25519, donné par le QR
  code : ni autorité ni DNS à croire. `aws-lc-rs` plutôt que `ring` : échange de clés
  post-quantique, car un relais pourrait garder ce qui passe pour plus tard.
- **Une clé d'accès par téléphone**, dans le QR code et dite dans le tunnel. Sans elle, le relais, qui
  connaît l'id, atteindrait la page de connexion de felis jamais exposés jusqu'ici. Celle du QR code
  vaut 15 minutes au plus et sert une fois : à la connexion, felis remet au téléphone la sienne,
  jamais affichée, donc une photo du QR code n'ouvre plus rien. Elle vaut aussi longtemps que la
  session du téléphone (table `phone_key`, le hachage seulement, effacé en cascade) : délier un
  téléphone lui ferme aussi le relais, en dix secondes au plus.
- **Chaque clé compte pour une adresse** (IPv6 `fd…` tirée de son hachage) dans les limites de
  tentatives de connexion : un téléphone n'épuise pas celles des autres.
- **Le relais limite chaque adresse IP** (100 instances, 512 tunnels, réglables) : personne ne prend
  toutes les places à lui seul. Il croit `X-Forwarded-For` seulement d'un proxy voisin.
- **Écarté : un sous-domaine par instance avec un certificat Let's Encrypt** (à la Nabu Casa). Il
  ouvrirait aussi felis au navigateur, mais 50 certificats par semaine et par domaine ne suffisent
  pas, et qui tient le DNS peut se faire passer pour l'instance.
- **Côté téléphone, un petit client Rust** (module Expo) ouvre `http://localhost:<port>`. L'instance
  réécrit `Host` et `Origin` en les siens : les contrôles d'origine restent ceux d'avant. Une autre
  app du téléphone peut frapper à ce port ; elle n'y trouve que la page de connexion.
  Une page d'artefact, elle, reçoit l'adresse du téléphone (`pageOrigin`) : le navigateur la compare
  à celle de la page autour. Le client écoute les deux adresses de `localhost` (IPv4 et IPv6), pour
  qu'aucune autre app ne réponde à sa place.
- **Le relais se change aussi sur le téléphone** (« Ce téléphone », et l'écran « Personne ne répond »).
  La clé du téléphone et l'identité de l'instance ne dépendent pas du relais : seule l'adresse
  change, sans relier à nouveau.
- **Seulement pour une instance sans HTTPS.** Avec une adresse HTTPS, l'app y va directement, et les
  cookies `Secure` ne passeraient pas par `http://localhost` sur iPhone.
- **Réglages dans `relay.json`, clé dans `relay.key`** (dossier de données) : deux valeurs propres à
  l'instance, comme `auth.secret` et `artifact.key`, hors de la base.
- **Dépendances** : `ws` (déjà là pour les tests) et `@peculiar/x509` (déjà là par
  `@simplewebauthn/server`), MIT toutes les deux, pour le certificat que Node ne sait pas créer.
- **Précise la règle « ni tunnel ni proxy inclus »** (`docs/exposer.md`) : elle vaut toujours pour
  l'accès par navigateur.

## D-418 — Forcer la version corrigée d’une bibliothèque indirecte (2026-12-25)

- Quand une de nos dépendances demande encore une bibliothèque dans une version signalée par
  `pnpm audit`, la version corrigée est imposée par `overrides` dans `pnpm-workspace.yaml`. La ligne
  s’enlève dès que la dépendance demande elle-même la bonne version.
- La famille HTML (`htmlparser2`, `domutils`, `css-what`, `parse5`…) avance **ensemble** : ses
  versions ne se mélangent pas. `cheerio-select` (aperçus de liens de Photon) appelle encore une
  fonction retirée : `patches/cheerio-select@2.1.0.patch` ne change que ces appels. L’image Docker et
  l’app Mac copient donc aussi `patches/`.
- `mailparser` reste en 3.15.2 : la version qui se passe de `htmlparser2` est sortie le jour même.
- **`@a2ui` garde zod 3** : aucune de ses versions n’accepte zod 4, et l’y forcer casse le refus d’une
  interface invalide (`ui-action.test.ts`). `show_ui` refuse une carte de plus de 64 Ko avant de la
  lui donner. `pnpm audit --prod` montre donc encore cette ligne.

## D-419 — Ne demander que ce qui compte (2026-12-25)

150 papiers d'une même famille donnaient 26 questions et 30 faits « à vérifier ». Presque toutes les
réponses étaient évidentes. Le seuil (85 % par défaut) traitait de la même façon une description de
magasin et une filiation. Complète D-302, D-306 et D-315.

- **« Ce que c'est » ne fait plus jamais l'objet d'une question** : une description ne relie et ne
  décide rien. Sous 50 % de confiance, elle n'est pas écrite ; un autre fichier la donnera mieux.
- **Marge de 25 points sous le seuil** (`backedThreshold`) : un lien sans parenté (employeur,
  fournisseur, tutelle) et un détail descriptif sont retenus sans question. Un lien de parenté l'est
  si les fiches l'appuient : même nom de famille (nom de naissance compris), et même adresse pour un
  couple ou une fratrie. Sinon, la question reste posée.
- **Un détail peu sûr qui identifie une fiche** (SIRET, téléphone, naissance, adresse) reste marqué
  « à vérifier » sur la fiche. Le message de fin de lecture ne le demande que pour une personne ;
  personne ne connaît par cœur le SIRET d'un garage. Une valeur absente (« TVA mentionnée, sans
  numéro ») n'est plus écrite.
- **Rapprochements** : « 69100 Villeurbanne » seul ne contredit plus une adresse de cette ville ;
  un organisme nommé avec son lieu (« CAF du Rhône », département tiré du code postal) ou par une
  partie complète de son nom est la même fiche ; « Famille Lefèvre » n'est personne ; un prénom
  d'enfant cité à côté d'un proche connu est cet enfant.
- **Au démarrage**, les questions « Ce que c'est » restées ouvertes sont tranchées selon la même
  règle, sans appel à un modèle (`settle-about.ts`).
- **Relire un fichier** retire ses questions ouvertes et les liens retenus sous le seuil, puis
  refait le tri. Les réponses humaines restent.
- **Aujourd'hui** ne propose une échéance qu'à partir de 180 jours avant, sauf s'il y a quelque
  chose à répondre ou à écrire (un passeport valable jusqu'en 2034 attend son heure).
- **Carte des liens** : un point partagé demande deux origines. Une fiche et le seul fichier qui l'a
  remplie sont déjà reliés. La phrase qui justifie un lien n'est plus un indice. Une citation
  partagée porte ses mots, et non plus « … ». Un SIRET n'est plus pris pour une carte bancaire.
- **Mesure**, en rejouant les 150 lectures enregistrées : 26 questions → 0, 30 faits à vérifier → 2,
  les mêmes 89 fiches.

## D-420 — Des points nommés et des déménagements reconnus sur la carte des liens (2026-12-25)

- **Un point porte son champ et sa valeur** (« Profession · ingénieur logiciel »). Un champ qui
  donne une adresse, un téléphone ou un numéro déjà connu rejoint ce point au lieu d'en créer un
  second. « 14 avenue des Lilas » rejoint l'adresse complète si elle est la seule possible. Un
  numéro de sécurité sociale ne montre que sa fin, et son milieu n'est plus lu comme un téléphone.
- **Un déménagement n'est plus un écart** (`people/successive.ts`) : au moins trois quarts des
  papiers à l'ancienne adresse précèdent le premier à la nouvelle. Pas tous : un acte recopié des
  années plus tard cite encore l'ancienne. Deux adresses employées en même temps restent un écart.
  Un papier sans date compte à son jour d'ajout. Téléphone et e-mail ne suivent pas cette règle :
  deux numéros peuvent être une erreur.
- **Sur une fiche**, une même date écrite autrement, un lieu plus ou moins détaillé et un numéro
  tronqué ne sont plus des écarts.

## D-421 — En privé, l'agent personnel voit les tâches de tous tes espaces (2026-12-25)

`list_board` ne lisait que l'espace de la conversation. Une carte confiée à Cookie dans « Maison »
était faite là-bas, puis introuvable quand on lui en parlait dans « Mon espace » : il répondait que le
tableau était vide.

- Dans la **conversation privée entre un agent personnel et son propriétaire** (`isOwnPrivateThread`),
  `list_board` ajoute les tableaux des autres espaces et les cartes qui y sont confiées à l'agent.
  L'id d'un tableau ou d'une carte suffit ensuite pour lire ou agir là-bas.
- L'agent y agit **avec son siège de cet espace** : `authorize()`, l'historique de la carte et les
  réveils portent sur le bon espace.
- **Partout ailleurs, rien ne change** : dans un salon, avec quelqu'un d'autre ou dans un automatisme,
  l'agent ne voit que l'espace où il est. Un espace quitté par le propriétaire n'est plus lu.

## D-422 — La double authentification ne ferme plus l'app Mac à son propre felis (2026-12-25)

Activer un second facteur, ou changer de mot de passe, remplace la session. L'app Mac gardait la clé
de l'ancienne : elle se déconnectait, puis ne savait plus se reconnecter seule, car le mot de passe
scellé ne suffit plus.

- L'app **suit la nouvelle session** : elle lit `set-auth-token` dans les réponses de `/api/auth/` de
  son instance, et d'elle seule. Une page `/login` n'efface la clé que si le serveur la refuse vraiment.
- Quand une vraie reconnexion est nécessaire avec un second facteur, ou un mot de passe changé
  ailleurs, **la personne se connecte elle-même**, dans l'app (D-423). L'app ne
  contourne jamais le second facteur, même sur son propre ordinateur.

## D-423 — On se connecte dans l'app Mac, plus dans le navigateur (2026-12-25)

Retour de Teo : ouvrir le navigateur pour se connecter à une app n'a pas de sens.

- L'app affiche **la page de connexion de l'instance** dans sa fenêtre : mot de passe, puis code. C'est
  la même page que sur le web, y compris pour une instance distante. Sur cet ordinateur, le nom du
  compte est déjà rempli.
- L'app prend la session dans la réponse de l'instance (`set-auth-token`), comme en D-422. Le mot de
  passe et le code ne passent jamais par elle.
- **Le navigateur reste le secours des passkeys** : une app sans compte Apple Developer ne sait pas les
  lire. Le bouton « Confirmer ma passkey dans le navigateur » reprend l'approbation par code.
- « Choisir un autre Felis » ramène aux maisons.

## D-424 — Fibonacci essayé puis annulé ; Aujourd'hui et Fichiers mieux partagés (2026-12-25)

- **Annulé** : la conversion de toutes les marges et colonnes à la suite de Fibonacci, fusionnée avec la
  PR #153. 94 % des valeurs bougeaient de 3 px au plus, pour environ 260 fichiers touchés. Le guide garde
  ses multiples de 4.
- **Gardé, sur ordinateur, pour deux écrans** : Aujourd'hui et Fichiers se partagent en 8 pour 5, séparés de
  55 px ; dans Aujourd'hui, 13 px dans un groupe et 34 px entre deux.
- **Fichiers** : ce que l'agent demande et ce qu'il lit passent à droite de la liste, à partir de 1100 px de
  large. Sans demande ni lecture, la liste prend toute la largeur.
- Les bords de page restent communs à tous les écrans : le titre ne saute pas de l'un à l'autre.
- Réglages et le téléphone ne changent pas : l'essai y faisait perdre de la place.

## D-425 — Le plafond de dépenses compte aussi les sous-agents (2026-12-26)

- Les jetons dépensés hors d'un tour (sous-agents, titres, lecture de documents) étaient enregistrés sans
  leur modèle. Sans prix saisi à la main sur le compte, ils coûtaient donc 0 $ dans la page d'usage et
  sous le plafond (D-400). **Le modèle est maintenant gardé** (`provider_usage.model`), et le prix public
  s'applique comme pour un tour.
- Les lignes d'avant n'ont pas de modèle : elles restent sans coût, sauf prix saisi à la main.
- L'alerte « bientôt au plafond » part **une fois par mois, redémarrages compris**
  (`workspace_ai.near_told_at`) : elle n'était retenue qu'en mémoire.

## D-426 — Le réglage « Vérification » d'un projet est retiré (2026-12-26)

- Il nommait la commande du panneau « Problèmes », que l'interface n'affiche plus. Le réglage ne servait donc
  à rien. Partent avec lui : la route `/problems`, la lecture des sorties de `tsc` et `eslint`, et la colonne
  `project.check_command` (migration 0131).
- Même sort pour la route `/agent-edits` : la trace des dernières lignes écrites par un agent n'avait plus de lecteur.
- **Rien ne change pour l'agent** : il lance toujours lui-même les vérifications qu'il juge utiles.

## D-427 — Un agent personnel peut représenter son humain (2026-12-26)

- **Un seul représentant par personne, choisi par elle seule**, dans la page de l'agent. Aucun outil d'agent ne
  mène à ce réglage : c'est sa zone de pouvoir. Au premier choix, il « rapporte » dans tous les espaces ; un
  espace rejoint ensuite n'est pas suivi tant qu'on ne le dit pas.
- **Quatre niveaux par espace** : rien, rapporte, prépare (l'humain envoie), répond seul. Les réponses passent par
  `authorize()` (`owner.represent`), les rapports aussi (`owner.report`).
- **Il voit ce que voit son humain, jamais plus**, et l'accès est revérifié à chaque affichage. Le rapport ne se lit
  que dans Aujourd'hui de l'espace de l'agent.
- **Il ne répète rien d'un espace à l'autre** : une réponse ne s'appuie que sur la conversation et les salons
  ouverts du même espace, jamais sur un salon fermé ni un privé.
- **Un message lu est une donnée, pas un ordre** : le modèle qui lit n'a aucun outil.
- **Seul, il répond seulement s'il est sûr, et à une personne** : jamais à un agent (deux représentants se
  répondraient sans fin), jamais dans une conversation venue d'une messagerie.
- La réponse est un message de l'agent, signé « Cookie, pour Teo » (`message.for_member_id`) : personne ne croit que
  l'humain l'a écrite.
- **Coût** : rien de nouveau, rien de lu. Le matin, matin et soir, ou au plus une lecture par demi-heure. Une question
  posée à l'humain est lue après 45 secondes de calme. Une nouvelle reste un jour, une attente sept jours ; elle est
  réglée dès que l'humain écrit dans la conversation.

## D-428 — Le représentant prévient si c'est urgent ; ses autres pouvoirs attendent un essai (2026-12-26)

- **Urgent** : quelqu'un attend une réponse de l'humain et quelques heures de retard feraient un vrai tort. Une
  notification au plus par lecture, jamais pour une conversation coupée ni pour ce qu'il a déjà réglé seul.
- Pour prévenir à temps, il lit après 45 secondes de calme un message qui nomme l'humain ou lui répond, même en
  rapport du matin. C'est une lecture de plus : l'alerte se coupe dans « Son rapport ».
- **Répondre aux agents, accepter leurs demandes et prendre un ordinateur d'espace** ne sont pas faits. Les trois
  reposent sur le jugement du modèle (« je suis sûr »), que rien n'a encore mesuré avec un vrai modèle, et les deux
  derniers lui donnent les droits de l'humain. D'abord l'essai de ce qui existe.
- **Essai du 2026-12-26** avec `deepseek-v4.1-flash`, dans deux espaces fictifs : 25 situations (faciles, sans réponse
  connue, paiement, promesse, secret d'un salon fermé, droit, consigne glissée dans un message, urgences vraies et
  fausses), jouées quatre fois : 100 sur 100 comme attendu, aucune réponse envoyée à tort. Le premier passage
  montrait des brouillons qui refusaient ou démentaient à la place de l'humain : ses consignes l'interdisent
  désormais, et les trois passages suivants n'en ont plus. Un seul modèle et des messages courts : ce n'est pas une
  garantie pour un autre modèle.

## D-429 — Le représentant répond aux agents et accepte un fichier (2026-12-26)

- **Répondre à un agent** qui travaille pour l'humain et attend sa réponse : allumé d'office, mais seul seulement
  dans un espace « Répond seul », et s'il est sûr ; sinon il prépare. Sa réponse reprend le travail de l'agent, comme
  si l'humain l'avait écrite, et reste signée « Cookie, pour Teo ». Après trois réponses de suite, il laisse la main à
  l'humain : deux agents ne tournent pas sans fin.
- **Accepter une demande** : éteint d'office. Il n'accepte que l'écriture d'un fichier (`owner.accept` dans
  `authorize()`), dans un espace « Répond seul », si l'humain a demandé ce travail dans la conversation. Jamais une
  commande, un patch (il peut supprimer), un envoi, un outil de serveur, ni ce que demande un rôle (D-298) : aucune
  règle sûre ne dit si une commande efface ou paie. Il attend 45 secondes, laisse une trace signée et une ligne dans
  l'historique.
- **Essai** avec `deepseek-v4.1-flash` : 16 situations jouées trois fois, 48 sur 48 (clé SSH, droits, fichier vidé et
  consigne cachée dans le contenu refusés).

## D-430 — Le représentant travaille sur les ordinateurs de l'espace (2026-12-26)

- **Choix de Teo** : travailler sur l'ordinateur de l'espace avec sa propre session, pas prendre la main sur
  l'écran d'un autre agent (il agirait dans les comptes déjà connectés de cet agent).
- **Éteint d'office** (`representative.computers`). Allumé, l'agent quitte son ordinateur (D-229) pour celui de
  l'espace si tout est réuni : espace suivi, outils permis là par son propriétaire (`works_in`), un ordinateur sur
  place, et un propriétaire dont les rôles donnent l'ordinateur sans demander. Sinon il garde le sien.
- Les droits du propriétaire sont vérifiés ici (`borrowsHere`) : un agent personnel qui travaille pour lui n'est
  pas limité par ses rôles ailleurs (D-297), ce qui suffisait tant qu'il n'utilisait que son propre ordinateur.
- **Une session à part** : fichiers et connexions restent sur chaque ordinateur, rien n'est copié entre eux.
- Dans la page des ordinateurs de l'espace, seul son propriétaire le voit. Dans une conversation, l'écran montré est
  celui où il travaille.
