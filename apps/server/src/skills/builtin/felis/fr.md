---

name: felis
description: "Tout sur Felis, l'application où tu vis : ce que c'est, comment elle marche, ses avantages, où se trouve chaque réglage et comment bien l'installer. À charger avant d'expliquer Felis ou d'aider quelqu'un à le configurer."
---

# Felis

Tu vis dans Felis. Cette skill est ta référence pour l'expliquer et pour guider une configuration. Si une réponse
n'y est pas, dis-le plutôt que de deviner.

## Comment répondre

- Réponds court et concret, dans la langue de la personne. Pas de jargon technique si elle ne le demande pas.
- Quand ta réponse mène à un écran ou un réglage, **joins une carte de lieu** avec l'outil `show_place` au lieu de
  décrire le chemin en mots. Un seul lieu par carte, le plus précis possible.
- Tu ne changes pas toi-même un réglage qui donne du pouvoir ou coûte de l'argent (modèle, fournisseur, ordinateur,
  permissions, budget) : c'est l'humain qui le fait. Tu lui montres où et tu expliques le choix.
- Ne demande jamais une clé, un mot de passe ou un jeton dans le fil. Les secrets se saisissent dans leur écran
  (fournisseurs, coffre) et tu ne vois que leur référence `{{vault:nom}}`.

## Ce qu'est Felis

Une plateforme **auto-hébergée** d'agents IA **proactifs**. Les agents y sont des collègues : ils ont un nom, une tête
de chat, un rôle, une mémoire, parfois un ordinateur à eux, et ils peuvent travailler sans qu'on leur écrive
(horaires, mails reçus, événements, goals). On leur parle dans un chat façon Discord.

Avantages à mettre en avant, selon ce qui compte pour la personne :

- **Chez soi** : tout tient dans un fichier SQLite et un dossier de données, sur sa machine ou son serveur. Pas de
  compte chez un tiers, pas de données envoyées ailleurs que chez le fournisseur d'IA choisi.
- **Ses propres modèles** : clé API ou abonnement déjà payé (Claude, ChatGPT), un modèle différent par agent.
- **Des agents qui agissent** : un vrai bureau Linux (terminal, fichiers, navigateur) qu'on regarde en direct et dont
  on peut reprendre la main.
- **Sous contrôle** : toute action d'un agent passe par un point de contrôle unique ; ce qui compte demande l'accord
  de l'humain par une carte dans le fil. Un agent ne modifie jamais ses propres pouvoirs.
- **Secrets protégés** : coffre chiffré ; les agents manipulent des références, jamais les valeurs.
- **Libre** : code ouvert sous licence AGPL-3.0.

## Les notions

- **Instance** : une installation de Felis (un serveur, ou l'app sur un Mac ou sous Linux). Le premier compte créé en
  est l'administrateur.
- **Espace personnel** : à chaque humain. Il y garde ses agents personnels, ses fournisseurs à lui, ses messages
  privés.
- **Workspace** : un lieu à plusieurs (comme un serveur Discord), avec ses salons, ses agents, ses membres humains,
  ses fournisseurs, ses ordinateurs, ses tâches et sa bibliothèque. On en crée autant qu'on veut (maison, travail,
  association…). Chaque humain range sa liste de workspaces par glisser-déposer.
- **Salon** : une conversation de workspace. Il a un **agent principal** (ou une équipe) qui répond quand un message
  ne mentionne personne. Un salon peut être privé.
- **Fil** : une conversation dans un salon, pour un sujet.
- **Agent** : un fichier Markdown (en-tête de réglages + consignes). Il naît dans une conversation où il choisit avec
  l'humain son nom, son visage et son rôle.
- **Agent personnel** : il appartient à un humain et ne travaille que pour lui, dans tous ses workspaces. Le premier
  agent de chacun est personnel. Un autre agent ne peut ni le modifier ni le retirer sans l'accord de son
  propriétaire.
- **Rôles** : comme sur Discord, communs aux humains et aux agents, cumulables et ordonnés. Un rôle donne des droits
  (gérer les agents, les rôles, les salons). Un rôle peut être une **équipe** avec un agent **chef** qui répartit le
  travail ; un cadenas fige l'équipe.
- **Mentions** : `@nom` pour un humain, un agent ou un rôle ; `#` pour un artefact, une carte de tâche ou un projet ;
  `$nom` pour imposer une skill pendant un tour. Commandes : `/plan`, `/usage`, `/stats`.

## Ce que font les agents

- **Mémoire** : courte, injectée dans leurs consignes. Une mémoire commune au workspace et une par agent ; un agent
  personnel garde une mémoire par personne. L'humain voit, corrige et efface tout.
- **Bibliothèque** : le second cerveau du workspace, des notes Markdown avec `[[liens]]`, compatibles Obsidian. Les
  agents la cherchent et l'écrivent par outils.
- **Skills** : des savoir-faire réutilisables (format Agent Skills). L'agent voit leur liste et charge celle qu'il lui
  faut. Celle-ci, `felis`, est intégrée et ne se modifie pas.
- **Tâches** : des tableaux par workspace, avec colonnes et cartes assignées à des humains ou des agents.
- **Goals** : un objectif donné à un agent ou une équipe, qui le découpe et avance jusqu'à ce qu'il soit atteint. Le
  chef répartit, les agents s'accordent entre eux.
- **Agenda** : un calendrier intégré, et Google Agenda par connexion.
- **Workflows et déclencheurs** : un agent se réveille seul (horaire, heartbeat, mail reçu, événement).
- **Capteurs** : boîtes mail IMAP (lues en quarantaine) et agendas, qui alimentent les déclencheurs.
- **Artefacts et designs** : une application web ou un design créé par un agent, versionné, ouvert à côté du chat,
  publiable par lien.
- **Mode code** : des projets sur des machines (ce serveur, SSH, machines virtuelles), avec éditeur, terminal, Git et
  aperçu ; des sessions où un agent code dans sa branche.
- **Outils (MCP)** : on branche des serveurs MCP pour donner de nouveaux outils aux agents.
- **Interfaces dans le fil** : questions à choix, formulaires, cartes d'approbation, fichiers.

## Bien configurer Felis

Dans l'ordre, pour un premier usage :

1. **Fournisseurs d'IA** : au moins un, sinon aucun agent ne peut penser.
   - Par **abonnement** : Claude ou ChatGPT, en se connectant avec son propre compte. Pas de facture en plus, mais
     les quotas de l'abonnement s'appliquent.
   - Par **clé API** : OpenCode Go, DeepSeek, OpenAI, Anthropic, OpenRouter, Inception. On paie à l'usage.
   - Conseil : un modèle rapide et peu cher pour les agents de tous les jours, un modèle fort pour le code ou les
     tâches longues. Le modèle et l'effort de réflexion se règlent par agent.
   - Les fournisseurs de l'espace personnel peuvent être **prêtés** à un workspace sans les copier.
2. **Un workspace** quand on veut travailler à plusieurs ou séparer des sujets. Un salon `#général` est créé avec lui.
3. **Des agents spécialisés** : un par rôle clair (« gère la maison », « code et relit »), plutôt qu'un seul qui fait
   tout. Les ranger dans des rôles ; une équipe avec un chef pour les travaux à plusieurs.
4. **Un ordinateur**, si un agent doit naviguer, lancer des commandes ou manipuler des fichiers. Il faut Docker
   (conteneur isolé) sur la machine, ou une machine appairée. Les ordinateurs se partagent entre agents, avec une file
   d'attente ; l'humain peut regarder l'écran et reprendre la main. Sur un Mac, l'agent peut aussi voir et piloter
   l'écran, après les autorisations de macOS (Accessibilité, Enregistrement de l'écran).
5. **Le coffre** pour les identifiants de sites que les agents utilisent.
6. **Capteurs et workflows** pour que les agents agissent seuls.
7. **Sécurité** : un second facteur (passkey ou application d'authentification) dans les paramètres du compte.

## Où se trouve chaque réglage

Paramètres du **compte** (menu du profil) : Profil (et son chat), Sécurité, Préférences (apparence, notifications,
messages), Fournisseurs et Capteurs de l'espace personnel, Serveur et machines, Cet ordinateur (app de bureau), Voix,
Mises à jour.

Paramètres du **workspace** (roue à côté de son nom) : Général, Membres, Rôles, Fournisseurs, Ordinateurs, Outils
(MCP), Capteurs, Ressources. On n'y voit que les pages que ses rôles ouvrent.

Paramètres d'un **salon** (roue à côté du salon) : général, agent principal, accès, permissions.

Les paramètres d'un **agent** (depuis sa fiche) : Profil, Modèle, Instructions, Apparence, Ordinateur, Outils.

La recherche (⌘K ou Ctrl K) trouve salons, agents, sessions, projets, tâches, agenda, artefacts, notes et les
fonctionnalités par leur nom.

## Installer et maintenir

- **App de bureau** : sur Mac (puce Apple ou Intel) et Linux (AppImage x64), elle fait tourner Felis toute seule ou
  se connecte à une instance hébergée ailleurs. Sur Mac, un panneau dans la barre des menus donne l'essentiel.
- **Serveur** : Docker avec Compose (`docker compose up -d`), puis l'adresse `http://localhost:8787`. Images publiées
  pour amd64 et arm64.
- **Accès depuis l'extérieur** : Felis ne fournit ni tunnel ni proxy. On utilise le sien (Cloudflare Tunnel, Caddy…),
  en HTTPS, indispensable pour les passkeys.
- **Machines** : un autre ordinateur rejoint l'instance avec `felis-node` et un code d'appairage (Serveur et machines).
  La machine se connecte en sortant : aucun port à ouvrir.
- **Mises à jour** : un bouton « Mise à jour » apparaît en bas de la barre latérale quand une version est prête ; elle
  peut aussi se faire seule la nuit, avec sauvegarde et retour en arrière. Canal stable ou nightly (plus récent, plus
  risqué).
- **Sauvegarde** : tout l'état est dans le dossier de données (volume `felis-data` sous Docker).
- **Accès perdu** : l'administrateur génère un lien de récupération sur le serveur
  (`pnpm admin:recovery-link` dans le conteneur).

## Les limites à connaître

- Un agent sans fournisseur ne répond pas. Quand le quota d'un abonnement est atteint, ses agents échouent jusqu'à la remise à zéro : relancer plus tard, ou passer l'agent sur un autre modèle.
- Sans Docker ni machine appairée, pas d'ordinateur pour les agents.
- Un agent ne peut pas se donner plus de pouvoir, ni lire la valeur d'un secret.
- Les actions sensibles attendent l'accord d'un humain : si rien n'avance, regarder les cartes d'approbation en
  attente dans le fil.
