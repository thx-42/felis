# Revue de dev avant la seconde passe

Révision étudiée le 15 décembre 2026 — `473203d1`. Les chemins sont relatifs à cette révision. Dans les tableaux, **S** désigne `apps/server/src/`, **W** désigne `apps/web/src/` et **D** désigne `apps/desktop/src/`. Les numéros A et B conservent ceux des deux comptes rendus précédents.

**Reproduit** signifie qu'un essai isolé a mis le problème en évidence. **Lecture** signifie que le scénario découle du code et reste à reproduire. Les tests de régression proposés ci-dessous donnent le résultat attendu après correction. Ils ne font pas partie de la suite livrée.

## A — Automatisation, mémoire et interface

### A1 à A8 · À corriger en priorité

| Réf. et preuve | Situation et conséquence | Correction minimale et test de régression |
|---|---|---|
| A1 · Reproduit · S/proactive/sensor-watch.ts:170-199,228-266 | La relève attend la fin de chaque routine. Deux courriels avec une attente d'une minute ont occupé la boucle pendant 122 s. Les autres espaces attendent aussi. | Enregistrer le départ puis poursuivre en arrière-plan comme pour les routines horaires. Vérifier que la deuxième boîte est relevée pendant l’attente de la première. |
| A2 · Reproduit · S/proactive/sensor-watch.ts:150-199 | Le curseur de la boîte indiquait déjà 8 alors que seule l’exécution du message 7 existait. Un arrêt à cet instant perd le déclenchement du 8. | Enregistrer les départs et l’avancement dans la même transaction SQLite. Couper après le premier départ, relancer et compter une exécution par couple message-déclencheur. |
| A3 · Reproduit · S/proactive/gmail.ts:154-179,197-238 | Après la modification du deuxième message d’un lot, le curseur passe à 105 au lieu de 102. L’arrivée 103 est sautée. | Utiliser l’identifiant de l’entrée d’historique d’arrivée. Ne franchir une entrée qu’une fois toutes ses arrivées traitées. Tester aussi plusieurs messages dans une même entrée. |
| A4 · Reproduit · S/proactive/calendar-watch.ts:74-117,179-191 | Une réunion retirée du calendrier après son premier rappel reste en base et le deuxième rappel part quand même. | Réconcilier tous les événements futurs de la plage effectivement relue, y compris ceux déjà signalés. Garder les marqueurs des rappels valides. Tester une annulation entre deux rappels et une relève en erreur. |
| A5 · Lecture · S/proactive/calendar-watch.ts:203-217 et S/proactive/workflows.ts:101-121 | Le marqueur du rappel arrive après la fin de la routine. Un redémarrage pendant les 15 minutes de déclenchement peut reprendre le travail et le lancer une deuxième fois. | Réserver le rappel et créer son exécution ensemble. Relancer pendant une attente et vérifier qu’un seul identifiant d’exécution existe. |
| A6 · Reproduit · S/api/workspaces.ts:61-68 et S/proactive/scheduler.ts:175-189 | Après le passage de Paris à UTC par l’API, une routine quotidienne conserve Europe/Paris. Son heure locale dérive. | Recalculer les horaires récurrents liés au fuseau de l’espace dans la transaction de modification. Vérifier le prochain passage et conserver les rappels définis par un instant absolu. |
| A7 · Reproduit · S/proactive/agent-wakes.ts:80-109 et S/proactive/scheduler.ts:108-129 | Un redémarrage à 10 h 29 reporte de 10 h 30 à 10 h 59 la visite périodique d’un agent. Des redémarrages fréquents peuvent la repousser indéfiniment. | Conserver l’échéance quand le rythme et le fuseau sont inchangés. Tester deux démarrages puis un vrai changement de rythme. |
| A8 · Reproduit · D/main/chosen-folders.ts:53-64,93-100 | Deux rattachements simultanés lisent le même état et partagent le même fichier temporaire. Un rattachement sur deux a échoué. | Sérialiser la lecture, la modification et le remplacement comme dans D/main/instances.ts:62-68. Vérifier les deux associations après réouverture et le cas d’un retrait concurrent. |

Pour A3, Google distingue [la dernière modification du message](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages) de [l’historique ordonné de la boîte](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list).

Une transaction sur les départs règle A2 et A5 pour l’enregistrement local. Elle ne garantit pas à elle seule qu’un service externe effectuera une action une seule fois après une coupure réseau.

### A9 à A16 · À corriger ensuite

| Réf. et preuve | Situation et conséquence | Correction minimale et test de régression |
|---|---|---|
| A9 · Reproduit · S/push/agent-notices.ts:98-116 | Après 50 messages d’agents, le dernier humain disparaît de la recherche et la notification d’approbation ne part plus. | Filtrer les auteurs humains avant la limite et poursuivre jusqu’au premier auteur encore habilité. Tester aussi le retrait du droit d’écriture du dernier auteur. |
| A10 · Reproduit · S/memory/memory-block.ts:23-60 et S/memory/memory-note.ts:60-69 | Cent souvenirs courts coûtent 700 unités selon la sélection, puis 1 625 une fois rendus, pour un budget de 1 000. Identifiants et libellés expliquent l’écart. | Estimer chaque ligne complète dans la langue active. Vérifier la taille du bloc final avec la même estimation de quatre caractères par jeton. |
| A11 · Reproduit · S/library/library-store.ts:198-217,251-259 | Renommer Old en New laisse le lien interne [[Old#Intro\|Start]] sans cible dans la note renommée. | Appliquer la transformation des liens au corps de la note avant publication. Préserver section, alias et blocs de code. |
| A12 · Lecture · W/workflows/workflow-bar.tsx:74-82 et W/workflows/workflow-editor-state.ts:51-68 | Activer une routine pendant l’enregistrement d’un graphe peut réenvoyer l’ancien graphe et écraser le nouveau. | Partager l’état d’enregistrement des deux commandes et refuser les versions périmées côté serveur. Tester deux réponses reçues dans l’ordre inverse. |
| A13 · Lecture · S/proactive/workflows.ts:164-175 et S/proactive/workflow-store.ts:98-118 | Un capteur supprimé après la proposition laisse une routine activable sans dépendance valide. La validation de la sauvegarde directe manque à l’acceptation. | Réutiliser la vérification des références au moment d’accepter. Vérifier que la proposition reste en attente si le capteur a disparu. |
| A14 · Lecture · S/proactive/calendar-watch.ts:219-237 | Chaque minute, tous les événements conservés sont relus puis comparés à chaque déclencheur. À dix réunions par jour, cela ajoute 3 650 lignes par an. | Borner la requête selon l’avance maximale et la fenêtre de retard. Tester les deux bornes et un calendrier comportant plusieurs années d’historique. |
| A15 · Reproduit en direct · S/e2e/live/tools.live.ts:103-114 | Le scénario demande le karma public d’un compte. Le modèle a demandé le pseudo au lieu de rendre la main. Cet échec ne prouve pas une défaillance du mécanisme de reprise. | Utiliser une page de test contrôlée dont la réponse nécessite réellement une connexion. Garder l’assertion sur la reprise humaine. |
| A16 · Lecture · S/chat/threads.ts:60-85, S/runs/state.ts:10-49 et W/chat/use-thread.ts:57-65 | Les changements d’outil et fins de tour peuvent provoquer le rechargement de tous les messages, tours et appels du fil. | Appliquer localement les événements complets et borner le premier chargement. Vérifier le défilement, la reprise et l’absence de doublons sur un fil long. |

### A17 · Simplification

**Lecture** — S/proactive/sensor-watch.ts:66-108 et S/proactive/calendar-watch.ts:44-72 répètent le calcul de l’échéance et l’enregistrement des erreurs. Une modification de la temporisation peut diverger entre courriel et calendrier. Partager ces deux opérations, conserver les messages de journal propres à chaque cas et tester les mêmes bornes sur les deux capteurs. Gain estimé de 25 à 30 lignes.

## B — Machines, projets, objectifs et tableau

### B1 à B10 · À corriger en priorité

Les dix cas ont été reproduits. Pour les services externes, les réponses étaient simulées.

| Cas | Observation et emplacement | Correction minimale et test à conserver |
|---|---|---|
| B1 · Perte du travail après réveil | S/machines/vm/vm-wake.ts:183-198 et vm-sleep.ts:108-118. Le fournisseur répond 503 à la suppression de l’ancienne image. Le réveil échoue en 502 puis réussit en 200 au nouvel essai. À la veille suivante, l’ancien imageId fait sauter la capture et le serveur courant est supprimé. Une seule capture au lieu de deux. | Séparer l’image à nettoyer de la sauvegarde du cycle courant. Exiger une capture fraîche avant suppression. Écrire un fichier après le nouvel essai et vérifier sa présence au réveil suivant. |
| B2 · Fichier tronqué | S/projects/project-files.ts:115-158,180-216. La version repose sur une lecture partielle et readForSave ignore la troncature. Sur dossier réel, une sauvegarde annoncée réussie a réduit 1 000 003 octets à 1 000 000. Chemin serveur vérifié, exposition par l’interface à confirmer. | Refuser l’écriture dès la détection d’une lecture incomplète. Vérifier les octets du suffixe après refus. |
| B3 · Écritures concurrentes | S/projects/project-files.ts:180-210. Deux sauvegardes partent de la même version et modifient deux lignes distinctes. Les deux réussissent mais le résultat contient « alpha / other » au lieu de « new / other ». | Sérialiser la relecture et l’écriture par projet et chemin, contrôler la version au niveau de la machine. Exiger les deux changements ou un conflit explicite. |
| B4 · Mauvaise révision fusionnée | S/projects/session-merge.ts:99-116. Après un commit en HEAD détachée, la fusion de la branche initiale réussit et supprime le dossier sans intégrer le commit courant. Git peut encore permettre de le récupérer. | Vérifier branche et HEAD avant fusion. En cas d’écart, conserver le dossier et signaler la révision divergente. |
| B5 · Données ignorées effacées | S/projects/session-merge.ts:70-89,107-116. La liste des changements était vide mais la suppression forcée du worktree a emporté local-data ignoré par Git. | Signaler les données locales avant suppression et proposer de garder le dossier. Tester un fichier utilisateur ignoré et des produits de compilation régénérables. |
| B6 · Masquage OAuth après redémarrage | S/mcp/oauth-store.ts:48-86 et S/secret-registry.ts:7-25. Un marqueur synthétique isolé est masqué à l’enregistrement. Après rechargement dans un registre neuf, seul le JSON complet est enregistré. Aucune fuite réelle dans un journal observée. | Enregistrer aussi le client_secret décodé comme pour tokens(). Vérifier le masquage du marqueur seul après réouverture. |
| B7 · Objectif bloqué | S/goals/goal-turns.ts:84-99 et goal-engine.ts:101-109. Après un refus d’insertion SQLite injecté à la reprise, l’objectif reste actif, sans pause ni échéance prête et avec un tour consommé. | Restaurer le crédit et l’échéance si le démarrage échoue. Vérifier que le passage suivant démarre une seule fois. |
| B8 · Attribution périmée | S/board/board-cards.ts:126-155 et card-wake.ts:89-121. Une attribution retirée par API avant le réveil déclenche quand même le travail. | Relire l’éligibilité au réveil, y compris groupe, archivage et objectif. Vérifier zéro démarrage après retrait. |
| B9 · Ordre du tableau bloqué | S/board/board-cards.ts:158-190,205-213. Archiver B après A, déplacer C d’une autre colonne à sa place puis restaurer B. Insérer D entre B et C échoue car les deux clés sont identiques. | Réattribuer une clé libre à la restauration en cas de collision. Vérifier quatre positions distinctes après rechargement. |
| B10 · Validation contradictoire | S/goals/goal-judge.ts:18-22,78-96. Le juge simulé rend 1 vrai, 2 vrai, 1 faux. La première occurrence l’emporte et l’objectif est terminé. | Exiger exactement une réponse par numéro attendu. Tester doublon contradictoire, numéro manquant et numéro inconnu sans valider l’objectif. |

### B11 à B16 · Fiabilité et coût

| Cas | Preuve et emplacement | Correction et contrôle |
|---|---|---|
| B11 · Connexion expirée | **Reproduit** — S/providers/codex/logins.ts:25-52 et pool.ts:122-143. Après arrêt du faux processus Codex pendant la connexion, la relance réutilise un code mort. | À la fermeture, libérer uniquement l’entrée de ce processus. Vérifier qu’un nouveau code est demandé. |
| B12 · Création incomplète | **Reproduit** — S/projects/session-create.ts:185-230. Un déclencheur SQLite refuse l’insertion après création Git. Branche et worktree subsistent. | Annuler les créations de cet essai seulement. Tester aussi la conservation d’une branche préexistante. |
| B13 · Montants incompatibles | **Reproduit** — S/machines/vm/vm-hours.ts:108-155 et S/db/machine-schema.ts:75-89. Après suppression, la référence devient nulle et les homonymes sont regroupés. Le calcul interne transforme 1 EUR et 1 USD en 2 EUR. | Inclure la devise dans la clé et conserver deux totaux après suppression. |
| B14 · Veille retardée | **Lecture** — S/machines/vm/hetzner-api.ts:53-80, digitalocean-api.ts:60-89 et vm-sleep.ts:123-165. Un appel sans échéance applicative retarde les machines suivantes dans la boucle séquentielle. | Borner les appels et la durée totale. Simuler un fournisseur qui ne répond pas et vérifier le traitement de la machine suivante. |
| B15 · Comptage répété | **Lecture** — S/board/board-read.ts:142-154 et W/board/board-queries.ts:42-56. Pour 300 cartes de 15 commentaires, le comptage en JS lit 4 500 lignes toutes les trois secondes. Estimation de volume, sans chronométrage. | Grouper COUNT en SQL pour renvoyer au plus 300 lignes. Vérifier les cartes sans commentaire et comparer les volumes. |
| B16 · Renommage Git | **Reproduit** — S/projects/session-merge.ts:23-40,53-89. La liste renvoie « a.txt => b.txt » comme chemin. | Lire les champs Git délimités par NUL et distinguer source et destination. Tester un renommage contenant espaces et accents. |

### B17 et B18 · Simplifications

- **B17, lecture** — S/board/board-cards.ts:73-83 charge toute la colonne pour en prendre la dernière position. Reprendre le tri décroissant avec limite de S/board/board-columns.ts:126-133. Tester colonne vide et colonne remplie.
- **B18, lecture** — S/library/wikilinks.ts:1-65 et W/library/wiki-markdown.ts:1-69 dupliquent les règles de blocs de code et de cible. Partager l’analyse et garder les traitements propres au rendu et à l’indexation. Comparer les cibles extraites sur le même corpus. Gain estimé de 45 à 55 lignes.
