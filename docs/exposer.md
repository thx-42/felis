# Exposer felis

felis écoute en HTTP sur `127.0.0.1:8787` et ne fournit ni tunnel ni proxy : c'est à vous de
le rendre accessible de l'extérieur. Trois variables suffisent.

| Variable | Rôle |
|---|---|
| `FELIS_ORIGIN` | URL publique, sans chemin : identifiant des passkeys, contrôle d'origine, liens générés. Par défaut `http://localhost:8787`. |
| `FELIS_LISTEN` | Adresse d'écoute, `127.0.0.1:8787` par défaut. L'image Docker utilise `0.0.0.0:8787` pour être joignable depuis le proxy. |
| `FELIS_TRUST_PROXY` | `none` (défaut), `cloudflare` (lit `CF-Connecting-IP`) ou `x-forwarded-for:<n>` (nombre de proxys de confiance) : d'où vient l'IP réelle. |

Les passkeys exigent **HTTPS**, sauf sur `localhost`. Sans tunnel ni proxy, l'iPhone ne peut pas
se connecter. L'écran d'installation affiche une alerte si l'adresse publique est en HTTP.

## L'app téléphone n'a besoin de rien de tout cela

Quand `FELIS_ORIGIN` est en HTTP (un Mac, `localhost`), felis ouvre une connexion **sortante** vers
un relais, et l'app téléphone le rejoint par là, chiffrée de bout en bout : le relais ne peut pas
lire (D-417). Rien à régler. Avec une adresse HTTPS, l'app y va directement.

- **Un autre relais, ou aucun** : Réglages › Sécurité › Téléphones. Héberger le sien : [guide de
  `felis-relay`](https://github.com/thx-42/felis-relay/blob/main/SELF-HOSTING.fr.md). Changer de relais oblige à relier à nouveau les téléphones.
  Avant de l'utiliser, `docker run --rm ghcr.io/thx-42/felis-relay check wss://relay.example.com` le
  valide : il joue un Felis et un téléphone, et nomme ce qui bloque.
- `FELIS_RELAY_URL` change celui proposé par défaut (`wss://relay.sputnk.net`) ; vide, aucun.
- Le relais ne sert que l'app : un navigateur a toujours besoin d'une des solutions ci-dessous. Les
  aperçus de projets n'y passent pas non plus.

## Cloudflare Tunnel (exemple)

```sh
cloudflared tunnel --url http://localhost:8787
```

Avec un tunnel nommé, dans `~/.cloudflared/config.yml` :

```yaml
tunnel: felis
credentials-file: /home/moi/.cloudflared/felis.json
ingress:
  - hostname: felis.exemple.fr
    service: http://localhost:8787
  - service: http_status:404
```

Définissez alors `FELIS_ORIGIN=https://felis.exemple.fr` et
`FELIS_TRUST_PROXY=cloudflare`. Pour une seconde barrière avant l'instance, activez
**Cloudflare Access** sur ce nom d'hôte.

## Caddy (exemple)

```caddyfile
felis.exemple.fr {
    reverse_proxy 127.0.0.1:8787
}
```

Caddy obtient et renouvelle le certificat tout seul. Définissez
`FELIS_ORIGIN=https://felis.exemple.fr` et `FELIS_TRUST_PROXY=x-forwarded-for:1`.

## Aperçu des projets (mode code)

Le navigateur d'un projet affiche la page servie par son serveur de développement sur une
**autre adresse** que felis (`p-<étiquette>.<domaine>`), pour que le code du projet ne puisse
jamais agir avec votre session (D-170).

- **En local** (`FELIS_ORIGIN` sur `localhost` ou `127.0.0.1`) : rien à régler, le navigateur
  résout tout seul `*.localhost`.
- **Derrière un domaine** : déclarez un domaine joker qui mène à la même instance, avec son
  certificat, puis `FELIS_PREVIEW_DOMAIN=apercu.exemple.fr`. Avec Caddy (le certificat joker
  demande un fournisseur DNS, voir la documentation de Caddy) :

  ```caddyfile
  *.apercu.exemple.fr {
      tls { dns <votre-fournisseur> }
      reverse_proxy 127.0.0.1:8787
  }
  ```

  Avec Cloudflare Tunnel, ajoutez une règle `hostname: "*.apercu.exemple.fr"` vers le même
  service et un enregistrement DNS joker vers le tunnel.

Sans ce réglage, l'aperçu reste indisponible hors de la machine locale et l'interface le dit.
`FELIS_PREVIEW_PORT` ne sert qu'en développement, quand felis est servi par Vite.

## Récupération et sauvegarde

Mot de passe ou second facteur perdu : `docker compose exec felis pnpm admin:recovery-link` imprime un lien à usage
unique pour en enregistrer une nouvelle. Aucune autre voie de récupération n'existe.

Felis se sauvegarde chaque nuit dans son propre volume. Pour une copie hors de la machine, ouvrez
**État › Exporter toutes mes données** : le fichier est chiffré par une phrase secrète. Pour le
remettre sur une instance neuve, felis arrêté et son volume vide :

```sh
docker compose run --rm -v "$PWD/felis-2026-01-01.felis:/export.felis:ro" \
  felis pnpm admin:restore /export.felis
```

Tout l'état (base SQLite et clés) vit dans le volume `felis-data`. Pour le sauvegarder, arrêtez
le conteneur (`docker compose stop`), puis :

```sh
docker run --rm -v felis_felis-data:/data -v "$PWD":/backup \
  alpine tar czf /backup/felis-data.tgz -C /data .
```

Adaptez le nom du volume (`docker volume ls`). Pour restaurer, décompressez dans un volume vide
avant de redémarrer : `docker compose up -d`.
