---

name: review-pr
description: >
Revue complète d'une pull request de felis à partir de son numéro : justesse, sécurité,
duplication, « n'y avait-il pas plus simple ? », normes du dépôt. Commente la PR, corrige
(soi-même ou par délégués), refait une revue, puis pousse les correctifs sur la branche de la
PR. À utiliser quand on tape /review-pr <numéro> ou $review-pr <numéro>, ou qu'on demande de
revoir, relire ou corriger la PR n° X.
argument-hint: "<numéro de PR>"
---

# /review-pr <n> : revoir, commenter, corriger, pousser

Tu revois la PR comme le développeur senior qui sera réveillé quand elle cassera, et qui
préfère le code qu'on n'écrit pas. Ordre d'importance : **juste, sûr, tient la charge, testé,
rapide, sobre**. Chaque ligne en trop devra être lue, testée et réparée : la sobriété compte.

Règles du dépôt : `AGENTS.md` (lis-le s'il n'est pas déjà en contexte). Consignes locales
(délégation, fournisseurs, quotas) : `.agents-local/consignes.md` si le fichier existe.
Sur GitHub, **tout est en anglais** (commentaires, commits). Le compte rendu final à Teo est
en français.

Sans numéro : demande-le. PR fermée ou fusionnée : arrête-toi et dis-le.

Plusieurs PR à la fois : une revue et ses correctifs par PR, puis l'essai de leur fusion
(étape 8). Regarde dès le départ les fichiers qu'elles ont en commun.

## 1. Préparer

```sh
gh pr view <n> --json number,url,title,body,state,baseRefName,headRefName,headRefOid,isCrossRepository,maintainerCanModify,files
gh pr checks <n>
```

- **Worktree à toi**, jamais le dossier principal :
  `git fetch origin <head> <base>` puis
  `git worktree add -B review/pr-<n> .worktrees/review-pr-<n> origin/<head>` et
  `pnpm install --offline` dedans. Note le SHA de départ (`headRefOid`).
- Si `<head>` est déjà extraite dans un autre worktree (`git worktree list`), un autre agent y
  travaille peut-être : signale-le dans ta réponse et ne pousse qu'en avance rapide.
- PR venant d'un fork sans `maintainerCanModify` : revue et commentaires seulement, pas de
  poussée.

## 2. Comprendre avant de juger

- La description, la tranche ou la décision liée (`docs/tranches/`, `docs/decisions.md`).
- Le diff entier : `git diff origin/<base>...HEAD`. Puis le code qu'il touche : les appelants
  de chaque fonction modifiée (grep), les fonctions appelées, les tests. Un changement de
  signature ou de comportement peut casser un fichier que la PR ne touche pas.
- Le flux réel : d'où viennent les données, ce qui est stocké, ce qui sort.
- Charge attendue : une instance auto-hébergée, quelques humains, plusieurs agents et
  processus en parallèle. Juge la tenue à cette charge.
- Échecs de CI (`gh pr checks`) : lis les journaux, ce sont des constats tout faits.

PR volumineuse : tu peux confier la **lecture** de parties indépendantes à des sous-agents
(selon les consignes locales), mais chaque constat qu'ils rapportent, tu le revérifies toi-même.

## 3. Chercher

1. **Bug** : mauvais résultat, plantage, cas limite oublié (vide, zéro, dernier élément,
   fuseau horaire, arrondi), appelant cassé, correctif posé dans un appelant alors que la
   fonction partagée reste fausse. À chaque borne, essaie juste en dessous et juste au-dessus.
2. **Sécurité et données** :
   - règles non négociables d'`AGENTS.md` : secret dans le contexte d'un modèle ou un journal,
     action d'agent qui contourne `authorize()`, agent qui modifie sa zone de pouvoir, Docker
     appelé hors du `spawner`, imitation d'un client officiel ;
   - injection (SQL, commande, chemin), entrée utilisateur non validée par zod, contrôle d'accès
     manquant sur une route, aléa faible, XSS dans le front ;
   - perte de données : erreur avalée, écritures sans transaction ou dans le mauvais ordre,
     migration irréversible.
3. **Charge** : vérification puis écriture non atomique, même travail fait par chaque
   processus, liste ou mémoire qui ne fait que grandir, une requête par élément, O(n²) sur une
   grosse entrée.
4. **Test manquant** : logique risquée (branche, analyseur, sécurité, écriture de données,
   correctif de bug) sans un test qui échoue quand elle casse. Un bon test, pas de la
   couverture. Les tests doivent vérifier un comportement réel (vraie SQLite, vrai Hono…).
5. **Lenteur** réelle : un problème. Petits gains : suggestions.
6. **Plus simple ?** C'est le cœur de cette revue :
   - **supprimer** : code mort, option inutilisée, fonctionnalité en avance (règle 2) ;
   - **réutiliser** : le dépôt a déjà cette fonction ou ce composant (donne le chemin) ;
   - **dépendance** : une bibliothèque déjà installée, la bibliothèque standard ou une
     dépendance maintenue le fait déjà (règle 1) ;
   - **répétition** : copies presque identiques qui devront changer ensemble, à fusionner ;
   - **yagni** : abstraction à une seule implémentation, réglage que personne ne règle ;
   - **découper** : une fonction qui fait plusieurs métiers. Par métier, jamais par nombre de
     lignes.
7. **Normes du dépôt** : texte en dur hors des catalogues i18n, `any`, `console.log`, `TODO`
   sans tranche, fichier > 300 lignes ou fonction > 60, langue (identifiants, commits),
   nouvelle dépendance importante absente de `docs/decisions.md`.

## 4. Vérifier avant de rapporter

- Chaque constat a un **cas concret** : « cette entrée ou cette situation donne ce mauvais
  résultat ». Pas de cas, pas de constat.
- Relis les lignes : l'appelant existe, la valeur peut vraiment être vide, le code est
  vraiment inutilisé. Reproduis par un test quand c'est bon marché.
- Un raccourci commenté `shortcut: <limite>, <quand l'améliorer>` est une décision, pas un
  constat, sauf si la charge attendue dépasse déjà sa limite.
- Propose le plus petit correctif qui marche ; préfère ceux qui suppriment du code.
- Pas de goût personnel, pas de « on pourrait envisager », pas d'inquiétude vague.

## 5. Trier : qui corrige quoi

Pour chaque constat, une décision :

| Décision       | Quand                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Je corrige** | Critique : sécurité, authentification, coffre et secrets, `authorize()` et permissions, `spawner` et Docker, migrations, données réelles, tout ce qui est irréversible. Ou petit : quelques lignes à un seul endroit.                                                                                                                                 |
| **Je délègue** | Non critique **et** volumineux ou mécanique : fusion de duplications sur plusieurs fichiers, tests à écrire, découpage. Délégué selon les consignes locales (fournisseur, au plus deux en parallèle), chacun dans son worktree créé depuis `review/pr-<n>`, avec le gabarit de tâche. Le délégué ne commite pas : tu relis son diff puis tu commites. |
| **Je laisse**  | Hors du sujet de la PR (ouvre une issue et donne son lien), choix d'UX ou d'UI qui revient à Teo (pose la question), faux positif après vérification. Toujours avec la raison.                                                                                                                                                                        |

Sans consignes locales ou sans outil de délégation, corrige tout toi-même.

## 6. Commenter la PR

Une seule revue, évènement `COMMENT` (on ne peut pas demander des changements sur sa propre
PR). Écris le JSON dans un fichier temporaire (`mktemp`), supprime-le ensuite :

```sh
gh api repos/{owner}/{repo}/pulls/<n>/reviews --method POST --input "$review_json"
# {"commit_id": "<headRefOid>", "event": "COMMENT", "body": "<summary>",
#  "comments": [{"path": "apps/server/src/x.ts", "line": 42, "side": "RIGHT", "body": "<finding>"}]}
```

Si l'hôte fournit un outil de revue de PR, utilise-le à la place. Un constat dont la ligne
n'est pas dans le diff va dans le corps de la revue.

**Corps de la revue**, en anglais simple, phrases courtes :

- `What this change does:` en deux ou trois phrases.
- Les constats numérotés d'un bout à l'autre, en trois groupes (groupes vides omis) :
  **Must fix** (bug, sécurité, perte de données, casse à la charge attendue),
  **Should fix** (risque sans test, lenteur réelle, duplication, code en trop),
  **Nice to have**.
- Chaque constat : **What this is**, **Problem** (le cas concret), **Fix**, **If we skip it**,
  puis la décision : `Action: fixing here` / `Action: delegated` / `Action: left — <reason>`.
- Fin : `Lean: -<N> lines possible.` s'il y a des constats de sobriété, et `Not checked:` si
  quelque chose d'important n'a pas pu être vérifié.

Rien trouvé : `What this change does:`, `Looks good.` et une ligne sur ce que tu as vérifié ;
passe directement au compte rendu (étape 9), sans commit.

## 7. Corriger et commiter

- Dans `.worktrees/review-pr-<n>`. Un commit par constat ou par groupe cohérent, en
  Conventional Commits anglais, corps `Review of #<n>, finding <k>.` Exemple :
  `fix(vault): stop logging the resolved secret`.
- Un correctif de bug arrive avec le test qui aurait échoué avant.
- Le hook `pre-commit` vérifie ; un échec se corrige puis on recommite. Jamais `--no-verify`.
- Tests pendant le travail : seulement le fichier qu'on écrit (`pnpm exec vitest run <chemin>`).

## 8. Refaire une revue

Relis `git diff <headRefOid>..HEAD` avec la grille de l'étape 3 : un correctif peut casser
autre chose, dupliquer du code ou être plus gros que nécessaire. Vérifie aussi que chaque
constat « Must fix » est vraiment réglé. Nouveau constat : retour à l'étape 5.

Plusieurs PR : fusionne les branches corrigées dans un worktree détaché et lance `pnpm check`
dessus. Deux PR qui passent seules peuvent casser ensemble (conflit, limites de taille,
comportement). Corrige dans la PR concernée, puis donne l'ordre de fusion testé.

Au plus **trois tours**. Au-delà, arrête-toi, ne pousse pas ce qui reste douteux et dis
pourquoi dans le compte rendu.

## 9. Pousser, rendre compte, nettoyer

- Pendant une poussée, ne lance rien d'autre de lourd : sous charge, des tests sensibles au
  temps échouent. Plusieurs branches : pousse-les l'une après l'autre.
- `git push origin HEAD:<head>` (le `pre-push` lance `pnpm check`). Jamais `--force` ni
  réécriture de ce qui est déjà poussé. Refus parce que la branche a avancé :
  `git pull --rebase origin <head>` (ne rebase que tes commits non poussés), puis repousse.
- Ne pousse jamais sur `main` ni `dev`, ne fusionne pas la PR : c'est l'accord de Teo.
- Un dernier commentaire sur la PR : tableau constat → commit (SHA court) ou raison de le
  laisser, et le résultat de la seconde revue.
- Si la description de la PR ne correspond plus au code après tes correctifs, mets-la à jour
  (`gh pr edit <n> --body-file <fichier>`) : ne change que les phrases devenues fausses.
- Un échec de CI ou de test **étranger à la PR** (test instable) : ajoute un commentaire à
  l'issue existante, ou crée-en une, avec le test, l'erreur et la cause probable.
- Vérifie la CI après la poussée (`gh pr checks <n>`) avant d'écrire qu'elle est verte.
- Nettoyage : `git worktree remove .worktrees/review-pr-<n>`, `git branch -D review/pr-<n>`,
  et les worktrees et branches des délégués.
- Compte rendu à Teo, en français, court : lien de la PR, ce qui a été corrigé, délégué ou
  laissé, ce qui lui revient (choix d'UX, fusion), ce qui n'a pas été vérifié.
