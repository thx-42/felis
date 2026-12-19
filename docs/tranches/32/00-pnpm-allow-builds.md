# Chantier B : `pnpm install --offline` échoue sur `dev`

## Problème

`pnpm install --offline` sort en erreur : « Ignored build scripts: @jitsi/robotjs,
electron-winstaller ». `pnpm-workspace.yaml` (section `allowBuilds`) contient pour ces deux paquets
la valeur d’exemple `set this to true or false` au lieu d’un booléen. Les modules sont bien liés,
mais la commande échoue, ce qui gêne la préparation des worktrees (consignes locales). Sur
`tranche-28` s’ajoute `@whiskeysockets/baileys`.

## À faire

- Décider pour chacun : `@jitsi/robotjs` a un module natif (contrôle clavier et souris de l’app
  Mac) : vérifier s’il est préconstruit (`prebuilds/`) ; sinon `true`. `electron-winstaller` : ne
  sert qu’au paquet Windows : `false`. `@whiskeysockets/baileys` : son script ne vérifie que la
  version de Node : `false`.
- Remplacer les valeurs dans `pnpm-workspace.yaml`, vérifier `pnpm install --offline` sans erreur
  et que l’app Mac garde le contrôle (test de `apps/desktop` sur robotjs s’il existe).

## Démarrer

Branche `fix/pnpm-allow-builds` depuis `dev`, worktree `.worktrees/pnpm-allow-builds`. PR vers
`dev`, type `build(tooling)`.
