---
name: respawn
description: Reprend la construction de felis là où elle s'était arrêtée, dans une session neuve. À lancer au début de chaque nouvelle session (après /clear) quand Teo tape /respawn, ou quand il demande de continuer, reprendre ou poursuivre le projet.
---

# /respawn : reprendre le travail sur felis

Tu reprends un projet en cours **sans rien savoir de la session précédente**. Tout ce qu'il
faut est dans le dépôt. Ne refais rien qui est marqué fait. Va vite : une session courte coûte
moins cher qu'une longue. Puis **enchaîne sans t'arrêter** jusqu'à la limite de quota.

## 1. Retrouver l'état (lecture seule, en parallèle)

1. `docs/feuille-de-route.md` : la tranche marquée 🟨 est la tranche en cours. **S'il n'y en a
   aucune** (la précédente vient d'être validée), ouvre la première ⬜ : passe-la en 🟨, crée
   `tranche-<n>` depuis `main` et pousse-la, écris `docs/tranches/<n>.md` avec sa section « État »
   (prochaine action : maquette et parcours à soumettre à Teo, choix techniques décidés et notés), commite et pousse.
2. `docs/tranches/<n>.md` de cette tranche, **en entier**, et surtout sa section **« État »**
   (fait, en cours, prochaine action, points d'attente).
3. `git status`, `git branch --show-current`, `git log --oneline -10`, `git worktree list`.
4. `docs/charpente.md` et `docs/decisions.md` seulement si la prochaine action touche à
   l'architecture ou à une dépendance.

`CLAUDE.md` et `AGENTS.md` sont déjà chargés : applique-les (tu orchestres et tu codes aussi ;
le volume va à OpenCode, Codex avec parcimonie ; tâches de 300 s max).

## 2. Vérifier la cohérence

- Branches et worktrees suivent `AGENTS.md` (section Git) : `tranche-<n>`, `tache-<n>/<tâche>`,
  `.worktrees/<tâche>`.
- Un worktree `.worktrees/*` existe encore : une délégation a été interrompue. Regarde son
  `git status` et son dernier commit, puis décide : intégrer, reprendre ou supprimer.
- Des modifications non commitées sur la branche courante : relis-les avant tout ; ne les
  écrase jamais.
- L'« État » contredit git (tâche marquée faite sans commit, ou l'inverse) : git fait foi ;
  corrige l'« État ».

## 3. Rendre compte en 5 lignes maximum

À Teo, en français : tranche en cours, ce qui est fait, ce que tu vas faire maintenant.
Si l'« État » indique **« attente de Teo »** (retour sur une maquette, essai, accord pour
fusionner), pose la question en suspens, puis avance sur tout ce qui n'en dépend pas (le
travail technique). Teo ne tranche que l'UX et l'UI : ne lui soumets jamais un choix technique,
décide-le et note-le dans `docs/decisions.md` (voir `CLAUDE.md`, « Qui décide quoi »).

## 4. Avancer

Exécute **la prochaine action** de l'« État », puis enchaîne les tâches suivantes de la tranche
dans l'ordre du tableau des tâches (dépendances respectées, deux délégations parallèles max).

Après **chaque** tâche terminée (relue, commitée : le hook de commit a passé) :
1. Mets à jour la section « État » de `docs/tranches/<n>.md` : coche ce qui est fait, écris la
   prochaine action précise (assez pour qu'une session neuve la lance sans réfléchir), note les
   décisions prises en route (et ajoute-les à `docs/decisions.md` si elles sont importantes).
2. Commite cette mise à jour avec la tâche (Conventional Commits, en anglais), puis
   **pousse `tranche-<n>`** (`git push`) : le travail ne reste jamais seulement sur la machine.
3. Nettoie : worktree et branche de tâche supprimés, rien de temporaire laissé (section Disque
   d'`AGENTS.md`).

## 5. Ne pas s'arrêter, garder le contexte petit

- **N'arrête jamais la boucle** pour proposer `/new`, `/clear` ou `/respawn`, et ne demande pas
  la permission de continuer : enchaîne les tâches jusqu'à la limite de quota. Le contexte est
  résumé automatiquement ; l'« État » à jour suffit à reprendre après une coupure.
- Seule une vraie « attente de Teo » (UX ou UI, essai, accord pour fusionner) arrête la boucle,
  et seulement pour ce qui en dépend.
- Ne lis pas de gros fichiers en entier sans besoin ; délègue les lectures volumineuses à OpenCode.
- Ne recopie pas les sorties des délégués dans ta réponse : résume.

## 6. Fin de tranche

Quand toutes les tâches sont faites : écris la procédure de test pour Teo dans la tranche,
passe la ligne de la feuille de route en « à valider », pousse `tranche-<n>`, et attends son
retour. Ne fusionne pas dans `main` sans son accord explicite ; après fusion, pousse `main`.
