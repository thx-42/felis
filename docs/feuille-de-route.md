# Feuille de route

Une ligne par tranche. Seule la tranche en cours est détaillée (`tranches/<n>.md`).
États : ⬜ à venir · 🟦 maquette en attente de Teo · 🟨 en cours (« à valider » : terminée, en attente de Teo) · ✅ validée par Teo.

| # | Tranche | État |
|---|---|---|
| 0 | **Cadrage** : recherche, normes, charpente, maquette de la tranche 1 | ✅ |
| 1 | **Parler à un agent** : `docker compose up`, compte par passkey, un workspace, un agent `.md` né dans un chat et habillé au studio, un salon, chat en streaming avec une clé API (OpenCode Go ou DeepSeek), plusieurs fils | ✅ |
| 2 | **Un computer** : spawner, conteneur avec bash et fichiers, écran en direct (noVNC), prise de main ; outils de l'agent, `authorize()` avec cartes d'approbation, `ask_user` | ✅ |
| 3 | **Mes abonnements** : Claude (Claude Agent SDK) et Codex (`codex app-server`) lancés par le serveur, outils intégrés coupés, nos outils agissant dans le computer (D-036, D-037), connexion par leur propre login, quotas (D-040, D-041) ; interfaces générées (A2UI, HTML isolé), fichiers, skills, commandes `/` et mentions `@ # $` (D-047 à D-050) ; comptes par mot de passe et TOTP, interface traduite | ✅ |
| 3 bis | **Autres fournisseurs** : OpenAI, Anthropic, OpenRouter et Inception par clé API ; moteur ACP remis à plus tard faute d'abonnement à brancher (D-067) | ✅ |
| 4 | **MCP et navigateur** : client MCP (stdio, HTTP, OAuth), Playwright MCP dans le computer ; outils de code, sous-agents, onglets et ⌘K | ✅ |
| 5 | **Proactivité** : déclencheurs, heartbeat, mails IMAP en quarantaine, **scénario TDAC de bout en bout** | 🟨 à valider |
| 6 | **Mémoire et bibliothèque** : souvenirs typés, globaux ou par agent, second cerveau façon Obsidian | 🟨 à valider |
| 7 | **Coffre-fort** : identifiants des sites, garde des connexions | 🟨 à valider |
| 8 | **Ordinateurs partagés, skills et restes** : file d'attente des ordinateurs, Bibliothèque › Skills, passation à l'humain, Google Agenda par OAuth | 🟨 à valider |
| 9 | **Retours d'essai** : navigation à la Discord, agents personnels, calendrier, onglets, organigramme, statuts, bibliothèque, ordinateur | 🟨 à valider |
| 10 | **Artefacts et designs** : applications web et designs créés par les agents, versionnés, ouverts à côté du chat, publiables par lien (comme les artefacts de Claude et Claude Design) | 🟨 à valider |
| 11 | **Organigramme à groupes** : groupes à la Discord (nom, couleur, chef), échanges par la hiérarchie, `@groupe`, aussi dans « Mon espace » | 🟨 à valider |
| 12 | **Tâches** : plusieurs tableaux par workspace, colonnes décrites, cartes assignées, `#carte` | 🟨 à valider |
| 13 | **Éditeur de design** comme Claude Design : propriétés, calques, jetons, réglages, export, agent plus créatif | 🟦 maquette |
| 15 | **Redesign complet (1.1)** : sombre, accent pervenche, Geist, dithering en dégradés, écrans simplifiés | 🟦 maquette |
| 14 | **Mode code (1.2)** : machines (Ce serveur, SSH), projets, IDE Monaco, terminal, Git, navigateur, fournisseurs de VM (boat.dev, Hetzner Cloud, DigitalOcean) | 🟦 maquette |
| 16 | **Mode code refait** : aperçu relayé et pointage, code-server, sessions dans leur branche, tous les langages (serveur fait ; écrans repris par la 17) | 🟨 en cours |
| 17 | **Code tout-en-un** à la T3 Code, à distance : espace Code, agent ou modèle seul, revue et points de retour, intégration tâches, bibliothèque, skills, gabarits, design ; de partout ; « Mon ordinateur » | 🟦 maquette |
| 21 | **Goals** : un agent ou une équipe travaille jusqu'à ce qu'un résultat soit atteint ; le chef répartit, les agents s'accordent entre eux | 🟨 à valider |
| 23 | **Mises à jour intégrées** : un bouton dans felis met à jour l'instance et l'app Mac, avec sauvegarde et retour en arrière | 🟦 maquette |
| … | **Application iPhone** (demandée par Teo, 2026-12-19) : Felis dans une enveloppe native, pour retirer la barre d'iOS au-dessus du clavier (impossible depuis le web) et de meilleures notifications. Demande Xcode et, pour la distribuer, un compte développeur Apple payant | ⬜ |
| … | Dans l'ordre choisi par Teo : plusieurs humains et @mentions · auto-amélioration · voix · app Mac, mini-apps iPhone | ⬜ |

La maquette `docs/maquettes/vision.html` (publiée : https://claude.ai/artifact/6nrGRb1T6eA6Mou2AYNhJm) esquisse les écrans des tranches suivantes (tâches,
agenda, bibliothèque, workflows, organigramme, paramètres, computer) pour fixer la navigation ;
chaque écran sera retravaillé quand sa tranche arrivera. Toutes les maquettes sont décrites dans
`docs/maquettes/README.md`.

**Changement par rapport au prompt de départ** : le computer passe avant les abonnements
(décision D-010). Claude Code et Codex sont des agents qui agissent sur un shell et des fichiers :
leurs commandes doivent s'exécuter dans un computer isolé ; leur boucle et leurs identifiants restent
dans le serveur (D-036). Les permissions et `ask_user`
arrivent avec le computer, car c'est là que l'agent reçoit ses premiers outils.

## Versions

| Version | Contenu | Tranches | État |
|---|---|---|---|
| **1.0** | Tout ce qui est construit à ce jour, dans l'ancien style | 1 à 12 | Tranches 5 à 12 en attente de l'essai de Teo, puis fusion dans `main` |
| **1.1** | **Redesign complet** d'après la maquette v1.1, et l'**éditeur de design** à la Claude Design | 15 (redesign), 13 (éditeur de design) | Maquette en attente de validation |
| **1.2** | **Mode code** : machines (Ce serveur, SSH, boat.dev, Hetzner Cloud, DigitalOcean), projets, IDE, Git, navigateur | 14a à 14e | Conçu, maquette en attente |

**Une seule branche** (demande de Teo, 2026-12-07) : tout se fait sur `refonte`, créée depuis
`tranche-13` (qui contient les tranches 9 à 13) : le redesign, l'éditeur de design, puis le mode
code. Les tâches gardent leurs propres branches courtes, fusionnées en `--squash` dans `refonte`.
Le redesign et l'éditeur de design forment la 1.1, le mode code la 1.2 ; les étiquettes sont
posées à la fusion dans `main`, avec l'accord de Teo.

**Pourquoi le redesign avant le mode code** : l'IDE, ses panneaux et ses paramètres sont
dessinés dans la nouvelle direction. Construits dans l'ancien thème, il faudrait les refaire.
Le serveur du mode code (machines, SSH, projets) ne dépend pas du thème. Il peut avancer pendant
le redesign, dès que la maquette est validée.

## Numéros de version

Depuis le 2026-12-15, les versions publiées sont en `0.x` (D-250, `docs/releases.md`) : la
prochaine est `0.4.0`. Les « 1.1 » et « 1.2 » ci-dessus désignent des étapes, pas des
étiquettes git.

- Un `version` dans le `package.json` racine et ceux des applications, toujours identiques.
- Une étiquette git `v0.4.0`, `v0.5.0`… posée sur `main` après la fusion validée par Teo.
- Les images Docker reçoivent aussi le numéro de version (`ghcr.io/…/felis:0.4.0`, `:0.4`),
  en plus de `latest` et du hash. Le workflow `docker.yml` réagit aux étiquettes `v*`.
- `docs/versions.md` : ce qui change pour l'utilisateur dans chaque version, en quelques lignes.
- Correctif : `0.4.1`, sur une branche `correctif-0.4` créée depuis l'étiquette, puis fusionné
  dans `main`.

## Maquette de référence

La maquette v1.1 remplace `vision.html` comme référence. Elle vit dans Claude Design (https://claude.ai/artifact/9C1tDzX5FfZksPACbWnFzm) et sa
copie figée est dans `docs/maquettes/v1.1/`. Chaque `*.dc.html` s'ouvre dans un navigateur ; la
feuille `ds/felis-ds.css` et les masques de dithering sont à côté. Un délégué lit la planche de
son écran dans ce dossier. Si Teo retouche la maquette en ligne, la copie est rafraîchie avant la
tâche concernée.
