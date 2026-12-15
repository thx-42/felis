# Versions et notes de version

## Numérotation

[SemVer](https://semver.org/lang/fr/) en `0.x` : `v0.MINEUR.CORRECTIF` (D-250).
- **MINEUR** : nouvelles fonctionnalités (en général une tranche ou un groupe de PR `feat`), ou
  rupture (migration manuelle, format de données incompatible), signalée dans les notes.
- **CORRECTIF** : corrections et ajustements seulement.
- **`1.0.0`** : le jour où le projet se déclare stable ; Teo le décide.

## Canal nightly (D-251)

Toutes les deux heures (à la minute 17 des heures paires UTC), **Nightly** sur `main`
compare le dernier commit de `dev` aux tags nightly. Si ce commit a déjà été publié, aucun
build ne démarre. Sinon, **Release** sur `dev` vérifie à nouveau les tags, lance les contrôles
puis construit et publie une **pré-release** `vX.Y.Z-nightly.N` (compteur à partir de 1) : app Mac, archives, images `:nightly`
et manifeste signé, comme une version. `X.Y.Z` est la version en préparation : le plus haut
fichier de `docs/nouveautes/`, ou la mineure suivante s'il est déjà étiqueté
(`scripts/nightly-version.ts`). Les dix dernières sont gardées. Pour anticiper le prochain
créneau, lancer **Actions → Nightly → Run workflow** sur `main`. Le même contrôle s’applique.

Pour les installations qui comparent encore les dates, une dernière nightly
`0.4.0-nightly.999999999999` apporte le nouveau comparateur. Elle reste disponible en plus
des dix dernières si nécessaire jusqu’à la stable 0.4.0. Les anciennes installations passent
par cette version avant de recevoir les numéros courts.

Une instance ou une app suit les nightlies si on le choisit dans Réglages › Mises à jour, ou si
elle est installée depuis une nightly (`compose.nightly.yaml`, le `.dmg` d'une pré-release).
Revenir en stable ne rétrograde jamais : la prochaine version stable est attendue.

## Ce qui entre dans les notes

Les notes sont **générées depuis les commits de `main`** par `scripts/release-notes.ts`
(aucune dépendance). Elles sont donc aussi bonnes que les titres de PR, d'où la règle du titre
(`AGENTS.md`, section Git), écrits en anglais comme tous les commits : les notes
sont en anglais.

| Section | Types de commit |
|---|---|
| Breaking changes | tout commit avec `!` |
| New | `feat` |
| Changes | `refactor`, `perf` |
| Fixes | `fix` |
| Polish | `style` |

`docs`, `test`, `chore`, `build` et `ci` n'apparaissent pas : ils ne changent rien pour
l'utilisateur. Une entrée porte sa portée en gras (`**web**: …`).

## Publier une version

1. Depuis `main` à jour et verte : `node scripts/release-notes.ts` (depuis le dernier tag) et
   relire le résultat. Un titre de PR mal formulé se corrige en éditant les notes de la release
   après coup, pas en réécrivant l'historique.
2. Choisir le numéro selon les règles ci-dessus ; **Teo valide la version**.
3. Écrire **`docs/nouveautes/X.Y.Z.json`** : deux ou trois nouveautés, en une phrase chacune, dans
   les six langues. C'est ce que l'application montre avant de se mettre à jour ; sans ce
   fichier, la publication s'arrête.
4. `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`.
5. `release.yml` construit les archives, l'app Mac et les images, signe `felis-update.json`
   (D-237), crée la release GitHub avec les notes générées, puis déplace `latest` sur ces images.
   Dès cet instant, les instances la proposent, et l'installent la nuit. Un push sur `main` ne
   publie que `edge` : aucune instance ne le reçoit.
6. Vérifier la release sur GitHub (notes, fichiers joints), puis le dire à Teo.

Pas de `CHANGELOG.md` à la main : la liste des releases GitHub fait foi.
