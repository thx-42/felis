# Image `felis-computer`

L'ordinateur que se partagent des agents : un conteneur Debian minimal où chacun a ses
fichiers, son bureau X11 visible à distance par VNC, et son navigateur. L'image ne contient aucun code de felis.

## Contenu

- un Xvfb par agent, 1280×800×24, lancé au premier besoin (`felis-desktop`) ;
- openbox avec le thème `felis`, un menu clic droit et le dock `tint2` :
  Terminal, Fichiers, Navigateur ;
- `xdotool` et `scrot`, derrière les outils `screen_*` de l’agent (voir et
  piloter son écran) ;
- lxterminal (couleurs de felis, police Geist Mono), pcmanfm et Chromium
  (`felis-browser` : sans sandbox, profil dans le home, page d'accueil et
  réglages imposés par `/etc/chromium/policies/managed/felis.json`) ;
- x11vnc sur un socket Unix dans le dossier de l'agent, aucun port réseau ;
- les polices DejaVu, Liberation et Noto Emoji, plus bash, curl, git, python3,
  procps, less, unzip et tini.
- Node (`npx`) et `uv` (`uvx`) pour les serveurs MCP locaux, et Playwright MCP
  (`felis-browser-mcp`, sur le Chromium de l'image et l'écran de l'agent) ;
- les serveurs de langage TypeScript et Python (pyright), interrogés par
  `felis-lsp` (`lsp/`) pour l'outil `lsp` de l'agent .

## Habillage (`theme/`)

Fond d'écran, icônes du dock et page d'accueil du navigateur reprennent le chat et
les couleurs du thème sombre de felis (gris quasi noir, accent bleu, dégradé en
dithering) ; les polices Geist et Geist Mono sont copiées depuis `@fontsource-variable`.
`wallpaper.png` et les icônes sont rendus par Chromium (1280×800 pour le fond, 32×32 pour
les icônes) à partir du chat de l'application (`drawCat`, teinte 245) et des masques
`apps/web/src/theme/dither` ; pour les refaire, rendre un HTML équivalent dans Chromium.

## Places (`felis-seat`)

Chaque agent a une **place** numérotée, créée par le spawner à sa première action :

|                            | Utilisateur      | Dossier (0700)    |
| -------------------------- | ---------------- | ----------------- |
| Fichiers, terminal, bureau | uid `20000 + 2n` | `/seats/<n>/home` |
| Serveurs MCP et navigateur | uid `20001 + 2n` | `/seats/<n>/mcp`  |

- L'agent ne lit ni les secrets de ses serveurs MCP, ni le profil du navigateur, ni rien des autres places.
- L'écran demande un cookie (`xauth`) et le socket VNC est dans `/run/felis/<n>` : une autre place ne les joint pas.
- `/shared` (`~/shared`) est lu et écrit par toutes les places.
- `felis-seat sleep <n>` arrête tout ce qui tourne à cette place ; ses fichiers restent.
- Limite : les places ont le même noyau et le même `127.0.0.1`.

Le premier processus (`felis-computer`) est root et ne fait qu'attendre. Pas de sudo.

## Construction

Le contexte de build est ce dossier :
`docker build -t felis-computer docker/computer`.
