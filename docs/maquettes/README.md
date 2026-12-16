# Maquettes

Les maquettes sont réalisées avec Claude Design. Chacune existe en deux versions : le fichier
HTML du dépôt (référence de la tranche) et la version publiée sur claude.ai, à ouvrir
pour la consulter ou la commenter.

| Maquette | Fichier du dépôt | Version publiée | Contenu |
|---|---|---|---|
| **Tranche 1** : bureau et téléphone, chat, profil, sécurité | `tranche-1.html` (+ `tokens.css`) | https://claude.ai/artifact/Pfd9WzHJ44GLSmiY21XKQX | Référence visuelle de la tranche 1 : mise en page à la Discord, conversation, membres et cartes de profil, paramètres |
| **Tranche 7** : coffre-fort | `coffre-fort.html` | — | Déverrouillage (reconnexion et A2F), activation de l’A2F, coffres, éléments, garde dans le chat |
| **Tranche 10** : artefacts et designs | `artefacts.html` | https://claude.ai/artifact/Sk1y3YMr97eHWNvKSrG3bG | Carte dans le fil, panneau d'un artefact, partage, page publique, liste, canevas de design, téléphone |
| **Tranche 11** : organigramme à groupes | `organigramme.html` | https://claude.ai/artifact/J3FuEAz17VhEZ6zSkWxKNP | Groupes à la Discord en cadres colorés, chef, réglages par-dessus le cadre, sans groupes, Mon espace, liste des membres par groupe, `@groupe` |
| **v1.1** : redesign complet, éditeur de design, mode code (tranches 13 à 15) | `v1.1/` (un `.dc.html` par écran, `canvas.json`, `ds/`) | https://claude.ai/artifact/9C1tDzX5FfZksPACbWnFzm | **Référence de toute l'interface à partir de la 1.1** : 73 planches, sombre, accent pervenche, dithering en dégradés. Remplace `vision.html` et les maquettes plus anciennes pour l'apparence |
| **App Mac** (tranche 18) : page « App Mac » du canevas v1.1 | `v1.1/Mac-*.dc.html` (+ `ds/mac.css`) | https://claude.ai/artifact/9C1tDzX5FfZksPACbWnFzm | Animation de lancement (jouable), adresse de l’instance, connexion par code, fenêtre et menu de la barre, voix, Ce Mac, accord et bandeau du computer use, installation et mises à jour |
| **Page d’un projet** (mode Code) | `page-projet.html` | https://claude.ai/artifact/3VooVzk5hoMv9Rr4Xnu7qb | Grands boutons, CPU, mémoire, disque, messages par jour façon contributions, tours, tokens, lignes, sessions ; allumé et éteint. En attente de validation |
| **Mode Code : saisie et outils** | `code-saisie-outils.html` (+ `v1.1/ds/`) | https://claude.ai/artifact/Lv76in29ppZtbYLHGhbqaF | Dans le style de l’app, avec dithering : conversations (une seule notion), volets découpables en tous sens (conversation, navigateur, VS Code, terminal, VM), saisie Agent ou Claude Code, branche, pièces jointes ; premier démarrage, éteint. En attente de validation |
| **Goals** (tranche 21) | `goals.html` (+ `v1.1/ds/`) | https://claude.ai/artifact/8YfgxJfRzppRhxBho3H3ge | `/goal` dans le chat, goal qu’un agent se fixe, page d’un goal d’équipe (répartition, discussion, « Convenu »), carte du tableau, goal proposé à une autre équipe, téléphone. Validée le 2026-12-13 |
| **Goals et to-do** (page Tâches) | `taches-goals.html` (+ `v1.1/ds/`) | https://claude.ai/artifact/CgwtWdwTPX7v9k156Chgtm | Page Tâches en deux vues : goals (besoin de toi, en cours, terminés) et to-do (le tableau), création d’un goal, carte qui devient un goal, page d’un goal, téléphone. Validée par Teo le 2026-12-13 |
| **Ordinateurs partagés** (tranche 24) | `ordinateurs-partages.html` (+ `v1.1/ds/`) | https://claude.ai/artifact/RHSoZTFMB8XVKrsm9utH1x | Plusieurs agents sur le même ordinateur, chacun son écran ; ordinateur et agents endormis, réveil ; qui s’en sert le plus, par agent ; fiche d’un agent, téléphone |
| **Page des artefacts** (D-236) | `page-artefacts.html` (+ `v1.1/ds/`) | https://claude.ai/artifact/GVEv5gNzapMkk87mHfTuNK | Demander une page ou un design, choisir l’agent, partir d’une idée ou d’un design vierge, galerie en vignettes, aucun artefact, téléphone. Faite après le code, en attente de validation |
| **Mises à jour** (tranche 23) | `mises-a-jour.html` (+ `v1.1/ds/`) | https://claude.ai/artifact/BpYXpAZxrcvquastAmXvZG | Bouton « Mise à jour » quand une version est prête, nouveautés, agents au travail, progression, échec et retour en arrière, réglages ; navigateur, app Mac, téléphone. Validée par Teo le 2026-12-13 |
| **Paramètres d’un workspace et d’un salon**, rôles | `salon-parametres.html` (+ `v1.1/ds/`) | https://claude.ai/artifact/2Gh4Pnww9WZfT8fXjvaDLJ | Deux pages pleines à onglets verticaux. Workspace : photo, nom, couleur, membres, rôles, puis les pages existantes (fournisseurs, ordinateurs, etc.). Salon : général, agent principal, accès, permissions. Rôles communs aux humains et aux agents, cumulables, ordonnés ; une équipe est un rôle avec un chef et un cadenas. Clic droit sur un membre pour donner ou retirer un rôle plus bas que le sien. « Vu par » montre chaque point de vue. Téléphone. Validée le 2026-12-14, intégrée (tranche 25) |
| **Panneau de la barre des menus** (app Mac, D-253) | `panneau-barre.html` (+ `v1.1/ds/`) | — | Activité, calme, agent sur l’écran, instance injoignable. Validée par Teo le 2026-12-15 ; la section « Limites » demandée ensuite est dans le code |
| **Gateway** (D-257) | `gateway.html` (+ `v1.1/ds/`) | https://claude.ai/artifact/M9SX6RRmKcC6rZ2bPpU5RN | Parler à ses agents depuis Telegram, Discord, WhatsApp, iMessage, Matrix et Slack : onglet des paramètres du workspace, une connexion (agent qui répond, groupes, qui peut parler, ce que l’agent peut faire d’ici), assistant de connexion propre à chaque messagerie, compte relié par un code, vue dans la messagerie et dans felis ; propriétaire et membre, téléphone. En attente de validation |
| **Vision** : écrans des tranches suivantes | `vision.html` | https://claude.ai/artifact/6nrGRb1T6eA6Mou2AYNhJm | Tâches, agenda, bibliothèque, workflows, organigramme, computer, paramètres complets ; fixe la navigation. Chaque écran sera retravaillé quand sa tranche arrivera |

Les autres fichiers du dossier (`installation.html`, `tranche-1bis.html`, `tranche-2.html`,
`tranche-3.html`, `chat-angles.html`, etc.) sont les maquettes des tranches et parcours précis ;
la tranche qui les utilise les cite dans sa section « Écrans ».

Les versions publiées ne sont pas à jour du dépôt : en cas d'écart, le fichier du dépôt fait foi.
