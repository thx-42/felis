# felis : règles pour tout agent qui code ici

felis est une plateforme auto-hébergée d'agents IA proactifs. Avant toute tâche, lis
`docs/charpente.md` (décisions de fond) et `docs/tranches/<n>.md` (la tranche en cours).
**Avant de toucher à l'interface** (écran, composant visible, texte affiché, animation), lis aussi
`docs/interface.md`.

Ce fichier est **la seule source des règles** pour tous les agents : Claude Code, Codex,
Antigravity, OpenCode. Chacun le lit (directement ou par `CLAUDE.md` et `GEMINI.md`, qui n'y
ajoutent que ce qui est propre à leur outil). Une règle commune s'écrit ici, jamais dans le
fichier d'un seul agent. Les consignes personnelles d'un développeur (son mode de travail, ses
outils, ses quotas) restent sur sa machine, dans `.agents-local/` ou `CLAUDE.local.md`, non
versionnés.

## Plusieurs agents sur le même dépôt

Teo peut faire travailler Claude Code, Codex et Antigravity en même temps sur cette machine.

- **Un agent = un worktree** (`.worktrees/<sujet>`) sur sa propre branche. On ne travaille
  jamais dans le dossier principal ni dans le worktree d'un autre agent ; avant de toucher un
  fichier hors de son worktree, on vérifie qu'aucun autre agent ne s'en sert.
- Les branches, PR, commits et poussées suivent la section Git, quel que soit l'agent.
- **Rôles.** Un agent principal orchestre les tranches (selon les consignes locales de Teo). Codex et Antigravity, ouverts
  directement par Teo, travaillent comme lui sur une tâche hors tranche (branche
  `<type>/<sujet>`, PR vers `dev`) ; lancés par Claude comme délégués, ils suivent la section
  « Si tu es un agent délégué ».
- **Skills communs** : un seul exemplaire dans `.agents/skills/<nom>/SKILL.md` (lu par Codex et
  OpenCode), relié par un lien symbolique dans `.claude/skills/` (Claude Code) et
  `.agent/skills/` (Antigravity). Disponible : `review-pr <numéro>` (revue complète d'une PR,
  commentaires, correctifs, seconde revue, poussée sur la branche de la PR).

## Quand lancer les tests

La machine (8 Go) ne supporte pas une suite complète à chaque tour d'agent. Règle unique :
**les tests tournent au commit et au push, par les hooks, pas après chaque modification.**

| Moment | Ce qui tourne | Comment |
|---|---|---|
| Pendant le travail | **Rien d'automatique.** Au plus le fichier de test qu'on écrit ou corrige | `pnpm exec vitest run <chemin du test>` |
| Fin de tâche d'un délégué (il ne commite pas) | Lint, types, tests touchés par ses changements | `pnpm check:changed` |
| `git commit` | Biome sur les fichiers indexés, puis lint, types et tests liés aux fichiers indexés | hook `pre-commit`, automatique |
| `git push` | `pnpm check` complet | hook `pre-push`, automatique |

- Ne lance **ni `pnpm check` ni `pnpm test`** pour « vérifier » en cours de travail : le hook
  de commit le fait. Un échec du hook se corrige, puis on recommite ; jamais `--no-verify`.
- Les commandes lourdes (`pnpm check`, `check:changed`, `test`, `test:browser`, hooks) passent
  par `scripts/serial.ts` : **une seule à la fois sur la machine**, tous worktrees et agents
  confondus. Une seconde attend que la première finisse (« waiting… ») : on la laisse attendre,
  on ne la tue pas et on n'en relance pas une autre.
- Seule exception : relancer un fichier de test précis pour comprendre un échec.

## App téléphone et relais (sous-modules)

`apps/mobile` est un sous-module git (dépôt `thx-42/felis-mobile`, D-387), hors de l'espace pnpm,
de Biome et de Vitest d'ici. Pour y travailler : `git submodule update --init apps/mobile`, puis
`pnpm install` et `pnpm check` dans ce dossier. On commite et on pousse là-bas d'abord, puis on
commite ici le nouveau pointeur. Un worktree qui n'y touche pas n'a pas à le récupérer.

`apps/relay` en est un autre (dépôt `thx-42/felis-relay`, D-416), en Rust : le relais par lequel les
téléphones joignent les instances. Vérification : `cargo fmt --check`, `cargo clippy --all-targets
-- -D warnings` et `cargo test` dans ce dossier. Le protocole (`PROTOCOL.md`) a trois côtés à
changer ensemble : le relais, `apps/server/src/relay` et `modules/felis-relay` de l'app.

## Langue

- Identifiants, code, commentaires, routes du front, chemins de l’API, paramètres, valeurs
  d’énumérations, titres de tests, journaux : **anglais**.
- Messages de commit, titres et descriptions de pull request, notes de version, noms de
  branche : **anglais**.
- Doc du dépôt (`docs/`, ce fichier) : français.
- Textes pour un humain ou un modèle (interface, erreurs, messages écrits dans le chat,
  consignes) : **jamais en dur dans le code**, toujours dans les catalogues de traduction,
  français d’abord puis chaque autre langue. Règles : `docs/i18n.md`.

## Règles non négociables

1. **Réutiliser avant d'écrire.** Avant de coder quoi que ce soit, cherche la dépendance
   maintenue et largement utilisée qui le fait. N'écris que la colle. Une dépendance doit être
   maintenue, adoptée, typée, de licence compatible (MIT, Apache-2.0, BSD, ISC ; jamais AGPL/GPL)
   et de taille raisonnable. Toute nouvelle dépendance importante est notée dans `docs/decisions.md`.
2. **Ne construis rien en avance.** Aucune table, option, abstraction ou interface pour une
   fonctionnalité qui n'est pas dans la tranche en cours.
3. **Un secret n'entre jamais dans le contexte d'un modèle ni dans les journaux.** Le code
   manipule des références `{{vault:nom}}` ; la valeur n'est résolue qu'au moment de l'appel réseau.
4. **Toutes les actions d'un agent passent par `authorize()`** (le point de contrôle unique des
   permissions). Aucun contournement, même « temporaire ».
5. **Un agent ne modifie jamais sa zone de pouvoir** (voir `docs/charpente.md`).
6. **Seul le `spawner` parle à Docker.**
7. **N'imite jamais un client officiel** (en-têtes, user-agent, identifiant OAuth, nom de client,
   prompt système d'un autre produit). On s'annonce toujours comme `felis`.
8. **Toute interface suit `docs/interface.md`** et sa référence, `docs/maquettes/simple/`. On passe sa
   liste de contrôle avant de proposer l'écran. Un écart se maquette et se fait valider par Teo, puis
   le guide est mis à jour dans la même PR.

## Normes de code (appliquées par l'outillage)

- TypeScript `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `erasableSyntaxOnly` (Node exécute le TypeScript directement : pas d'`enum`, pas de `namespace`).
- Aucun `any`. Un cas inévitable porte un commentaire `// biome-ignore …: <raison>`.
- **zod à chaque frontière** : requêtes HTTP, variables d'environnement, fichiers lus, sorties
  de modèles, messages entre processus. Les types se dérivent des schémas (`z.infer`).
- **Erreurs** : jamais avalées. Un `catch` relance, journalise avec contexte ou convertit en
  erreur typée (`AppError` avec un `code`). Les messages d'erreur disent quoi faire.
- **Tailles** : 300 lignes de code max par fichier (comptées par Biome, sans les commentaires ni
  les lignes vides), 60 lignes max par fonction (vérifié par `pnpm check`). Au-delà, découpe.
- Pas de code mort, pas de `console.log` (utilise le logger), pas de `TODO` sans tranche.
- Format et lint : **Biome**, bloquant.

## Tests

- On teste le **comportement réel** : vraie SQLite (fichier temporaire), vrai système de
  fichiers (dossier temporaire), vrai serveur Hono appelé par `app.request()`, vrais processus
  quand c'est possible.
- **Mocks** : seulement pour ce qu'on ne contrôle pas (un modèle distant). Pour les modèles,
  utilise les modèles simulés de `ai/test` et `simulateReadableStream` du Vercel AI SDK, pas un
  mock maison.
- Un test vérifie un résultat observable. Pas de test qui vérifie seulement que le code s'exécute,
  pas de snapshot géant.
- Visé : moins de lignes de tests que de code.

## Commandes

| Commande | Rôle |
|---|---|
| `pnpm install` | Installe les dépendances (pnpm, store partagé : peu de disque) |
| `pnpm dev` | Serveur et front en mode développement |
| `pnpm check` | **CI locale** : format, lint, types, taille des fichiers, tous les tests. Lancé par le hook `pre-push` ; à la main, seulement avant une PR |
| `pnpm check:changed` | Lint, types et seulement les tests touchés par les changements non commités. Fin de tâche d'un délégué |
| `pnpm test` | Tests seuls (`vitest run`, 4 workers max, sérialisé par `scripts/serial.ts`) |
| `pnpm test:browser` | Parcours complet dans Chromium (passkey virtuelle, faux fournisseur) ; à lancer avant de proposer une tranche à la validation. Première fois : `pnpm --filter @felis/server exec playwright install chromium` |
| `docker compose -f compose.build.yaml up --build` | L'instance complète, construite localement (`docker compose up` tire les images publiées) |
| `pnpm test:live` | Vraie IA sur OpenCode Go, avec `FELIS_TEST_API_KEY` : consomme des crédits, seulement avec l’accord de Teo |
| `pnpm clean` | Supprime tout ce qui se régénère (builds, caches, worktrees orphelins) |
| `pnpm disk` | Affiche la place prise par le projet |

## Contraintes de la machine

MacBook Air 8 Go : **une seule suite de tests ou vérification complète à la fois** (garanti par
`scripts/serial.ts`, voir « Quand lancer les tests »).
Pas de `--watch` laissé ouvert. Supprime ce que tu crées et qui ne sert plus (builds, dossiers
temporaires, images Docker).

## Git

**Branches**
- `main` : toujours livrable. **Personne n'y commite directement** : tout y entre par une
  pull request, et seulement avec l'accord de Teo.
- **Travail hors tranche** (correction, petite fonctionnalité, doc, outillage) : une branche
  `<type>/<description-courte>` créée depuis `main` (ex. `fix/login-redirect`,
  `feat/chat-noir`), le `type` étant celui des commits. Une PR par branche, fusionnée en
  **squash** : le titre de la PR devient le commit sur `main`.
- `tranche-<n>` : branche d'intégration de la tranche en cours, créée depuis `main`. Elle entre
  dans `main` par **une PR**, fusionnée en **merge commit** (pour garder un commit par tâche).
- `tache-<n>/<tâche>` : une branche par tâche (ex. `tache-1/t2-coffre`), créée depuis
  `tranche-<n>`, dans un **worktree** `.worktrees/<tâche>` (ignoré par git).
- Fusion d'une tâche : `git merge --squash` dans `tranche-<n>`, **un commit par tâche**.
- Après fusion : `git worktree remove .worktrees/<tâche>` puis `git branch -D tache-<n>/<tâche>`.
  Après fusion d'une PR dans `main` : supprimer la branche, localement et sur GitHub.

**Pull requests** (modèle : `.github/pull_request_template.md`)
- **Titre** : au format d'un commit (`type(scope): description in English`), vérifié par la CI.
  C'est lui qui apparaît dans les notes de version : il décrit ce que l'utilisateur gagne ou
  corrige, pas le détail du code.
- **Description**, en anglais : résumé, pourquoi, changements, comment l'essayer, case `pnpm check`, et
  « Release notes » si une migration ou une rupture est à signaler. Une PR sans description
  n'est pas prête.
- Une PR = un sujet. Au-delà de quelques centaines de lignes de changement hors tranche, on
  découpe.
- Ouverte en brouillon tant que `pnpm check` n'est pas passé ; la CI doit être verte pour
  fusionner. Teo fusionne (ou donne son accord explicite).

**Versions et notes de version** : règles dans `docs/releases.md` (SemVer, tag `vX.Y.Z`, notes
générées depuis les commits).

**Pousser souvent** (dépôt `origin` sur GitHub) : le travail ne reste pas seulement sur la machine.
- Toute branche de PR (`tranche-<n>` comprise) est poussée (`git push -u origin <branche>`) dès sa création, puis **après chaque
  commit qui y entre** : tâche fusionnée, correction, retour de Teo, mise à jour de l'« État ».
- `main` ne reçoit que la fusion d'une PR, avec l'accord de Teo.
- Les branches de tâche ne sont pas poussées (elles vivent le temps d'une délégation).
- Avant chaque push, `pnpm check` passe (hook `pre-push`) ; aucun secret dans ce qui part.

**Commits** : [Conventional Commits](https://www.conventionalcommits.org/), vérifiés par
commitlint au `commit-msg`.
- Format : `type(portée): description`. Tout en **anglais**, description à l'impératif, sans
  majuscule ni point final. Ex. : `feat(vault): encrypt secrets at rest`.
- Types : `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `build`, `ci`, `perf`, `style`.
- Portées : `server`, `web`, `shared`, `auth`, `vault`, `agents`, `runs`, `chat`, `providers`,
  `docker`, `docs`, `tooling`, `relay`, `desktop`, `mobile` (on en ajoute quand une tranche en crée le besoin).
- Corps facultatif, en anglais : le **pourquoi**, pas le comment. Rupture : `!` après la portée.
- Hooks (lefthook) : `pre-commit` formate les fichiers indexés (Biome) puis lance lint, types
  et tests liés ; `commit-msg` lance commitlint ; `pre-push` lance `pnpm check` complet.

**Délégués** : ils ne commitent pas. Ils laissent leurs changements dans le worktree ;
l'orchestrateur relit puis commite (le hook vérifie).

Jamais de `--no-verify`, de `push --force` ni de réécriture d'un historique déjà poussé.

## Disque

Le disque est limité : **chaque agent nettoie ce qu'il crée dès que ça ne sert plus.**

- **pnpm** seulement (store partagé, liens physiques) : un worktree ne copie pas les dépendances.
  Jamais `npm install` ni `yarn`.
- Pas de dossier de build pour le serveur (Node exécute le `.ts`). Le front ne se compile que pour
  l'image Docker ou un test qui l'exige ; `dist/` est supprimé ensuite.
- Fichiers temporaires des tests : dossiers créés par `fs.mkdtemp` sous `os.tmpdir()`, supprimés
  dans `afterEach`/`afterAll`. Rien d'écrit dans le dépôt par un test.
- Worktrees supprimés après fusion ; `git worktree prune` en cas de doute.
- Docker : deux images. `felis` (serveur et `spawner`, étapes multiples, base `node:26-slim`,
  objectif < 300 Mo) et `felis-computer` (le bureau des agents, Chromium compris).
  Après un build : `docker image prune -f` ; cache de build limité
  (`docker builder prune -f --keep-storage 2gb`).
- `pnpm clean` supprime tout ce qui se régénère (`dist/`, `coverage/`, caches Vite et Vitest,
  worktrees orphelins). `pnpm disk` affiche ce que prend le projet (dépôt, store pnpm, images
  Docker). Objectif : dépôt et worktrees sous 1 Go, hors store pnpm et images.

## Si tu es un agent délégué

- Reste **strictement** dans le périmètre de ta tâche. Si quelque chose manque ou te semble
  faux, arrête-toi et dis-le dans ta réponse au lieu d'improviser.
- Ne lance aucun test pendant le travail, sauf le fichier de test que tu écris
  (`pnpm exec vitest run <chemin>`). Termine par **une seule** `pnpm check:changed` et donne son
  résultat **réel**.
- Ta réponse finale : fichiers créés ou modifiés, dépendances ajoutées (et pourquoi), résultat
  de `pnpm check:changed`, points d'attention.
