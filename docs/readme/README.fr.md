<div align="center">

<img src="../assets/logo.svg" alt="Le chat pixel de felis" width="120" height="120">

# felis

**Une équipe d'agents IA proactifs, chez vous.**

Des agents qui ont un nom, un rôle, une mémoire, un ordinateur à eux, et qui n'attendent pas
qu'on leur parle pour travailler. Auto-hébergé, sur vos clés ou vos abonnements.

[🇬🇧 English](../../README.md) · [🇫🇷 Français](README.fr.md) · [🇪🇸 Español](README.es.md) · [🇩🇪 Deutsch](README.de.md) · [🇯🇵 日本語](README.ja.md) · [🇨🇳 中文](README.zh.md)

[Démarrer](#démarrer) · [Fonctionnalités](#fonctionnalités) · [Exposer l'instance](../exposer.md) · [Développer](#développer)

</div>

---

## Pourquoi felis

La plupart des assistants attendent un message, répondent, puis oublient. felis part de l'idée
inverse : vos agents sont des **collègues**. Ils vivent dans un espace de discussion à la
Discord, se réveillent seuls (courrier reçu, horaire, événement), travaillent sur leur propre
ordinateur, se souviennent, et vous demandent votre accord avant ce qui compte.

Tout reste chez vous : un conteneur, un fichier SQLite, des secrets chiffrés au repos.

## Fonctionnalités

### Discuter avec ses agents

- **Un chat façon Discord** : workspaces, salons, fils, messages privés, `@mentions`, `#artefacts`,
  réponses en streaming reprises après une coupure réseau, indicateur d'activité et sourdine.
- **Des agents qui sont des fichiers** : chaque agent est un `.md` (en-tête YAML + consignes).
  Vous le lisez, le versionnez, le modifiez. Né dans une conversation, habillé au studio
  (nom, avatar, personnalité, modèle).
- **Un organigramme** : un agent chef peut créer et gérer ses subordonnés, dans les limites
  de son propre pouvoir.

### Choisir son modèle

- **Par clé API** : OpenCode Go, DeepSeek, OpenAI, Anthropic, OpenRouter, Inception.
- **Par abonnement** : Claude (Claude Agent SDK) et Codex (`codex app-server`), lancés par le
  serveur avec leur propre connexion. Quotas visibles.
- Effort de réflexion réglable par agent.

### Un ordinateur pour chaque agent

- Un **vrai bureau Linux** dans un conteneur (shell, fichiers, Chromium), que l'agent pilote.
- **L'écran en direct** dans le navigateur, avec **prise de main** : vous cliquez, l'agent reprend.
- Ordinateurs **partagés** avec file d'attente, passation à l'humain (connexion, captcha).
- Seul le `spawner` parle à Docker ; l'ordinateur est un outil, jamais le cerveau.

### Proactif

- **Déclencheurs**, **heartbeat** et **workflows** : un agent agit sans qu'on le sollicite.
- **Capteurs** : boîtes mail IMAP lues en quarantaine, **Google Agenda** par OAuth,
  calendrier intégré.
- **Notifications push** quand un agent a fini ou a besoin de vous.

### Mémoire et bibliothèque

- **Mémoire** typée (permanente, mentionnée, déduite avec confiance, temporaire), globale ou par
  agent, injectée dans le prompt avec un budget. Vous voyez, corrigez et effacez tout.
- **Bibliothèque** : un second cerveau en Markdown avec `[[wikiliens]]`, au format d'un coffre
  **Obsidian**, indexé en plein texte. Les agents la consultent par outils.
- **Skills** réutilisables, commandes `/`, mentions `@ # $`.

### Outils

- **MCP** : client complet (stdio, HTTP, OAuth) et navigateur Playwright dans l'ordinateur.
- Outils de code (serveurs de langage), **sous-agents**, ⌘K.
- **Interfaces générées** (A2UI, HTML isolé) et **fichiers** dans la conversation.

### Artefacts et designs

- Un agent crée une **application web** ou un **design** sur un canevas : versionné, ouvert à
  côté du chat, **publiable par lien** sans compte.

### Sécurité d'abord

- **Un seul point de contrôle** : toute action d'un agent passe par `authorize()` (autoriser,
  refuser, demander). Vos règles décident de tout, y compris « tout accepter ».
- **Cartes d'approbation** dans la conversation pour ce qui demande votre accord.
- **Coffre-fort** AES-256-GCM : les agents manipulent des références `{{vault:nom}}`, jamais la
  valeur. Un secret n'entre ni dans le contexte d'un modèle ni dans les journaux.
- **Zone de pouvoir** : un agent ne modifie jamais ses propres permissions, son modèle ni son
  budget. Seul un humain le peut.
- Connexion par mot de passe, avec une **passkey** ou une application d'authentification (TOTP) en second facteur si vous le voulez ; lien de récupération à usage unique.

### Soigné

- Interface en **français et en anglais**, thème clair et sombre, application installable (PWA).
- Une identité propre : papier chaud, encre, accent roux, touches pixel.

## Démarrer

### Sur un Mac, sans serveur

Téléchargez l'app : [Mac à puce Apple](https://github.com/thx-42/felis/releases/latest/download/felis-mac-arm64.dmg)
ou [Mac Intel](https://github.com/thx-42/felis/releases/latest/download/felis-mac-x64.dmg).
Glissez felis dans Applications ; au premier lancement, confirmez dans Réglages Système ›
Confidentialité et sécurité › Ouvrir quand même. Puis « Utiliser felis sur ce Mac » : l'app
télécharge felis et le fait tourner elle-même. Elle se connecte aussi à une instance hébergée
ailleurs.

### Sur un serveur

**Serveur Linux vierge** · Docker Engine avec Compose, Python 3.9+, curl et sha256sum.
Confiez cette ligne à un agent de confiance. L’accès Docker donne le contrôle du serveur.
Par défaut, felis reste en accès local dans `~/felis`. Remplacez `--apply` par `--check`
pour vérifier les prérequis, ou `stable` par `nightly` pour la version de développement.

```sh
(f=$(mktemp) && trap 'rm -f "$f"' EXIT && curl -qfsS --max-time 60 https://raw.githubusercontent.com/thx-42/felis/da19c7f6a51a8f327794ecbda64538d859ac1da0/install.py -o "$f" && echo "3ced498ea003c9e2c5f10fcb2bc00926d7dc4eeb3d84a821c6fb4a52ade74941  $f" | sha256sum --check --status && python3 -I "$f" --channel stable --apply)
```

Au résultat `owner_setup_required`, [ouvrez le tunnel SSH et créez le compte](../installation.md#créer-le-premier-compte-soi-même)
dans un terminal privé. Gardez le lien à usage unique hors de la conversation avec l’agent.
Le [guide serveur](../installation.md) détaille les ressources, le domaine HTTPS et la reprise.

#### Avec les images publiées (recommandé)

Les images sont construites par GitHub à chaque mise à jour de `main` et à chaque version
(`v0.4.0`, aussi publiée sous `0.4.0` et `0.4`), sur `ghcr.io` (`felis` et `felis-computer`,
pour amd64 et arm64).

Chaque version publie aussi, dans ses [releases](https://github.com/thx-42/felis/releases),
`felis-node` pour macOS (Apple et Intel) et Linux (amd64 et arm64) : une archive avec son
propre Node, à décompresser puis `./felis-node pair <code> --server <url>`.

```sh
curl -fsSLO https://raw.githubusercontent.com/thx-42/felis/main/compose.yaml
docker compose up -d
```

Utilisez le lien privé décrit ci-dessus pour créer votre compte. Ajoutez une passkey en second facteur plus tard, dans Réglages › Sécurité.

| Variable              | Rôle                                                          | Défaut                  |
| --------------------- | ------------------------------------------------------------- | ----------------------- |
| `FELIS_ORIGIN`      | URL publique, sans chemin (identifiant des passkeys)          | `http://localhost:8787` |
| `FELIS_TRUST_PROXY` | `none`, `cloudflare` ou `x-forwarded-for:<n>`                 | `none`                  |
| `FELIS_TAG`         | `latest`, ou une version (`0.4.0`) pour la figer              | `latest`                |
| `FELIS_OWNER`       | Compte GitHub qui publie les images                           | `thx-42`                |

**Versions nightly**, construites depuis `dev` (images Docker et app Mac, avec un risque de bugs) : `docker compose -f compose.nightly.yaml up -d`, ou choisis le canal dans Réglages › Mises à jour.

Mettre à jour : depuis l’application, quand **Mise à jour** apparaît en bas de la barre latérale, ou toute seule la nuit (Paramètres › Mises à jour). À la main : `docker compose pull && docker compose up -d`. Un `FELIS_TAG` figé désactive les mises à jour.

#### Construire soi-même

```sh
git clone https://github.com/thx-42/felis.git && cd felis
docker compose -f compose.build.yaml up --build
```

### Utiliser son instance

- **Dehors de chez vous** : felis ne fournit ni tunnel ni proxy ; les passkeys exigent HTTPS.
  Exemples Cloudflare Tunnel et Caddy : [docs/exposer.md](../exposer.md).
- **Mot de passe ou second facteur perdu** : `docker compose exec felis pnpm admin:recovery-link`.
- **Sauvegarde** : tout l'état vit dans le volume `felis-data` (voir [docs/exposer.md](../exposer.md)).
- Le serveur n'écoute que sur `127.0.0.1` par défaut. Le conteneur `spawner` monte le socket
  Docker : c'est ce qui lui permet de créer les ordinateurs, et pourquoi lui seul le fait.

## Architecture

```
apps/server      Hono : API, auth, runs, sert aussi le front compilé
apps/web         React, Vite, TanStack Router et Query, Tailwind
apps/spawner     le seul processus qui parle à Docker
packages/shared  schémas zod et types partagés
docker/computer  l'image du bureau des agents
data/            volume : felis.db, agents/, vault.key (jamais commité)
```

TypeScript partout (Node 26 exécute le `.ts` directement), SQLite par Drizzle, Better Auth,
Vercel AI SDK, zod à chaque frontière. Les décisions de fond sont dans
[docs/charpente.md](../charpente.md), leurs raisons dans [docs/decisions.md](../decisions.md),
l'avancement dans [docs/feuille-de-route.md](../feuille-de-route.md).

## Développer

Prérequis : Node ≥ 26, pnpm.

```sh
pnpm install
pnpm dev          # serveur et front
pnpm check        # format, lint, types, taille des fichiers, tests
pnpm test:browser # parcours complet dans Chromium
```

Les règles du dépôt (réutiliser avant d'écrire, tailles de fichiers, tests sur du comportement
réel, commits conventionnels en anglais) sont dans [AGENTS.md](../../AGENTS.md).

## Licence

Felis est un logiciel libre sous [GNU AGPL, version 3](../../LICENSE) : utilisez-le, au travail aussi,
lisez-le, modifiez-le. Si vous proposez une version modifiée à d'autres, même par le réseau, vous en
partagez le code source sous la même licence. Une [permission supplémentaire](../../LICENSE-EXCEPTION.md)
couvre le Claude Agent SDK, qui garde sa propre licence.
