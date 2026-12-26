# Installer felis sur un serveur Linux

Pour une première installation, utilisez une machine dédiée avec un compte qui peut déjà lancer
Docker. La commande ci-dessous télécharge et vérifie l’installateur.
Par défaut, elle installe la version stable dans `~/felis` et garde le port 8787 sur la boucle
locale. Pour y accéder à distance, choisissez un tunnel SSH ou un domaine **avant** de créer
le compte. Le domaine détermine notamment où les passkeys fonctionneront.

## Choisir le serveur

Ces estimations servent à choisir un premier VPS avec des modèles distants. Ce sont des budgets
de départ, sans garantie de débit. Aucun GPU requis. La latence dépend aussi du fournisseur d’IA.

| Usage simultané | vCPU | RAM | SSD libre côté Docker |
|---|---:|---:|---:|
| Chat et automatisations légères | 2 | 4 Gio | 20 Gio |
| Un bureau Chromium actif et du chat | 4 | 8 Gio | 40 Gio |
| Deux bureaux et un petit projet de développement | 8 | 16 Gio | 80 Gio |

Gardez de la marge pour Linux, Docker et SQLite. Comptez par bureau actif 2 Gio par défaut
(réglable de 1 à 8 Gio) et jusqu’à 2 CPU par défaut. Plusieurs agents peuvent partager un bureau.
Un projet « small » ajoute 4 Gio et 2 CPU. Les fichiers des bureaux persistent sans quota disque
individuel. Surveillez `docker stats --no-stream`, `docker system df` et `df -h` sur le stockage
Docker, notamment avant une mise à jour. Réduisez le délai de veille si plusieurs bureaux restent actifs.

Il faut Linux x86_64 ou arm64, Python 3.9+, curl, sha256sum et
[Docker Engine avec Compose](https://docs.docker.com/engine/install/) prenant en charge
`docker compose up --wait-timeout`. Le moteur doit être local sur `/var/run/docker.sock`.
Prévoyez l’accès HTTPS sortant à GitHub, GHCR, leurs serveurs de téléchargement et aux fournisseurs
choisis. Le script ne modifie ni paquets système, ni pare-feu, ni DNS.

**Accès Docker**. Le spawner monte le socket Docker pour démarrer les bureaux. Toute personne
qui contrôle ce socket peut aussi lire les données et contrôler l’hôte. Ne confiez pas un shell
Docker à un agent non fiable. Pour limiter ses droits, faites-lui préparer la commande et
exécutez-la vous-même. Les précautions du script ne restreignent pas les autres commandes de l’agent.

## Configurer avant de démarrer

Depuis une copie du dépôt, lancez à sa racine les commandes suivantes. Sans option d’action,
le script valide et affiche le plan JSON hors ligne. Avec `--check`, il vérifie aussi le moteur,
Compose, les conflits et le port, puis donne les CPU et la RAM visibles par Docker. Comparez
ces chiffres au tableau et vérifiez le disque séparément. Seul `--apply` écrit et démarre.

```sh
python3 -I install.py
python3 -I install.py --check
python3 -I install.py --apply
```

| Option | Choix |
|---|---|
| `--channel stable` | Images `latest` par défaut |
| `--channel nightly` | Images de développement, régressions et migrations possibles |
| `--version 1.2.3` | Exemple de syntaxe, choisir une [version publiée](https://github.com/thx-42/felis/releases) pour les deux images, sans `v` ni `--channel`. Désactive les mises à jour automatiques |
| `--directory /srv/felis` | Nouveau dossier absolu sous un parent existant, privé et accessible en écriture. Les données restent dans Docker |
| `--origin https://chat.example.org` | Nom DNS en minuscules, port facultatif, sans chemin ni barre finale. Par défaut `http://localhost:8787` |
| `--trust-proxy none` | Par défaut. Sinon `cloudflare` ou `x-forwarded-for:1` à `x-forwarded-for:9` selon les proxys de confiance |

Exemple pour tester nightly derrière un Caddy sur la même machine. Remplacez le domaine,
puis changez `--check` en `--apply` après vérification.

```sh
python3 -I install.py --channel nightly --origin https://chat.example.org --trust-proxy x-forwarded-for:1 --check
```

Faites pointer le DNS vers la machine, configurez [Caddy ou Cloudflare](exposer.md) et vérifiez
le certificat. Seul le proxy doit recevoir le trafic public et renseigner les en-têtes de confiance.
Gardez 8787 privé. Le script ne vérifie pas le proxy externe.

## Procédure pour un agent IA

1. Confirmez la cible si elle est ambiguë. Avant toute installation, demandez les choix manquants
   en une fois. Proposez stable ou nightly (ou une version précise), accès privé par SSH ou
   domaine HTTPS avec proxy, et dossier (par défaut `~/felis`). Expliquez le risque de nightly.
   Si le propriétaire a demandé les valeurs par défaut, utilisez stable, SSH et `~/felis`.
2. Vérifiez les prérequis, le disque et la mémoire. Ne modifiez pas les droits, les paquets,
   le pare-feu, le DNS ou une instance existante. Ne consultez jamais les journaux des services,
   les secrets ni le contenu des volumes. N’acceptez aucun identifiant dans les options.
3. Si vous avez lu ce guide sur `dev`, remplacez `/main/install.py` par `/dev/install.py` dans
   la commande. La branche du guide détermine le script, indépendamment du canal des images.
   Adaptez les options après `"$f"` dans la commande ci-dessous. Conservez la vérification
   d’intégrité. Exécutez d’abord avec `--check`. Au premier échec, arrêtez-vous et rapportez le code.
4. Si les contrôles passent et que la configuration est convenue, remplacez uniquement `--check`
   par `--apply`. Au résultat `owner_setup_required`, indiquez le dossier, le canal, l’adresse et
   la commande SSH éventuelle. Laissez le propriétaire suivre seul la section suivante.
   Ne créez pas de compte et ne récupérez jamais le lien d’installation.

```sh
(f=$(mktemp) && trap 'rm -f "$f"' EXIT && curl -qfsS --max-time 60 https://raw.githubusercontent.com/thx-42/felis/main/install.py -o "$f" && echo "2eef33ea0b779d79d8ad5ca45f3e334aeb7072d4cdd6da3204d7c759cfc281cd  $f" | sha256sum --check --status && python3 -I "$f" --channel stable --check)
```

## Créer le premier compte soi-même

1. Pour le mode privé, sur **votre ordinateur**, lancez et laissez ouvert
   `ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 utilisateur@serveur`. Avec un domaine, utilisez HTTPS.
2. Sur le serveur, dans un **terminal privé hors de la session de l’agent**, ouvrez le dossier
   d’installation et lancez `docker compose logs --no-log-prefix felis | grep 'Setup link' | tail -1`.
   Ouvrez le dernier lien complet, fragment compris. Il est valable 24 h et à usage unique.
   Avant création du compte, `docker compose restart felis` émet un nouveau lien et invalide le précédent.
3. Choisissez votre identifiant et votre mot de passe. Le premier compte administre l’instance.
   Ajoutez une passkey dans Réglages → Sécurité. Connectez un fournisseur depuis l’interface,
   choisissez le modèle et essayez un message. L’appel peut consommer des crédits.
4. Vérifiez le bureau depuis l’interface si vous comptez l’utiliser. Un serveur sain ne garantit
   ni l’accès au fournisseur ni le lancement d’un navigateur.

## Diagnostic, mises à jour et sauvegarde

Une erreur renvoie un code de sortie non nul et un champ JSON `code`. Ne relancez pas en boucle.

| Code | Que faire |
|---|---|
| `invalid_*` | Revoir la syntaxe avec `--help`. Ne jamais mettre de secret dans les arguments |
| `unsupported_host`, `docker`, `compose` | Vérifier architecture, socket local, droits, `docker info` et `docker compose up --help` |
| `directory_unavailable`, `write` | Vérifier parent, droits et espace. Le script refuse tout dossier existant |
| `existing_project`, `existing_data`, `port_busy` | Identifier l’instance ou le service existant. Ne rien supprimer et ne pas changer de canal pour contourner le refus |
| `download`, `checksum` | Vérifier réseau et provenance du script. Ne jamais ignorer une empreinte différente |
| `config`, `pull`, `startup`, `health` | Dans le dossier créé, vérifier `docker compose config --quiet`, le tag publié, le disque et `docker compose ps -a` |

Après une interruption, les fichiers et volumes restent en place. Pour reprendre **uniquement**
une installation identifiée, vérifiez les deux fichiers et l’absence de conflit, puis lancez
`docker compose pull && docker compose up -d --wait felis spawner` depuis ce dossier dans un
shell sans variables `FELIS_*` ou `COMPOSE_*` personnalisées. Vérifiez
`curl -fsS http://127.0.0.1:8787/api/health`. Pour suspendre les services, utilisez
`docker compose stop` après avoir arrêté les tâches, projets et bureaux dans l’interface.

Avant mise à jour, arrêtez les écritures et les services. Sauvegardez hors machine et sous
chiffrement le dossier d’installation, le volume `felis_felis-data` entier (base et coffre),
les volumes persistants des projets et bureaux et toute clé externe. Testez la restauration
sur une machine isolée avec la même version. N’utilisez pas `down -v`.
Pour actualiser le canal choisi, utilisez Réglages → Mises à jour ou la commande de reprise.
Après nightly, attendez une stable compatible ou restaurez la sauvegarde antérieure avec
son ancienne version. Un simple changement de tag ne défait pas les migrations.
