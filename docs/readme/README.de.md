<div align="center">

<img src="../assets/logo.svg" alt="Die Pixel-Katze von felis" width="120" height="120">

# felis

**Ein Team proaktiver KI-Agenten, bei Ihnen zu Hause.**

Agenten mit Namen, Rolle, Gedächtnis und eigenem Computer, die nicht darauf warten, angesprochen zu werden. Selbst gehostet, mit Ihren eigenen Schlüsseln oder Abos.

[🇬🇧 English](../../README.md) · [🇫🇷 Français](README.fr.md) · [🇪🇸 Español](README.es.md) · [🇩🇪 Deutsch](README.de.md) · [🇯🇵 日本語](README.ja.md) · [🇨🇳 中文](README.zh.md)

[Loslegen](#loslegen) · [Funktionen](#funktionen) · [Instanz freigeben](../exposer.md) · [Entwickeln](#entwickeln)

</div>

---

## Warum felis

Die meisten Assistenten warten auf eine Nachricht, antworten und vergessen. felis geht vom Gegenteil aus: Ihre Agenten sind **Kollegen**. Sie leben in einem Chat-Raum à la Discord, wachen von selbst auf (eingehende Mail, Zeitplan, Ereignis), arbeiten auf ihrem eigenen Computer, erinnern sich und holen Ihre Freigabe ein, bevor es ernst wird. Alles bleibt bei Ihnen: ein Container, eine SQLite-Datei, im Ruhezustand verschlüsselte Geheimnisse.

## Funktionen

- **Chat im Discord-Stil**: Workspaces, Kanäle, Threads, Direktnachrichten, `@Erwähnungen`, `#Artefakte`, gestreamte Antworten, die nach einem Netzabbruch fortgesetzt werden.
- **Agenten sind Dateien**: Jeder Agent ist eine `.md` (YAML-Kopf + Anweisungen), les-, versionier- und bearbeitbar. Ein leitender Agent kann Untergebene anlegen und verwalten, im Rahmen seiner eigenen Befugnisse.
- **Modell nach Wahl**: per API-Schlüssel (OpenCode Go, DeepSeek, OpenAI, Anthropic, OpenRouter, Inception) oder per Abo (Claude über das Claude Agent SDK, Codex über `codex app-server`). Denkaufwand pro Agent einstellbar.
- **Ein Computer pro Agent**: ein echter Linux-Desktop im Container (Shell, Dateien, Chromium), Live-Bildschirm im Browser und **Übernahme**: Sie klicken, der Agent macht weiter. Geteilte Computer mit Warteschlange und Übergabe an Menschen (Login, Captcha).
- **Proaktiv**: Trigger, Heartbeat, Workflows; Sensoren (IMAP-Postfächer in Quarantäne, Google Kalender per OAuth); Push-Benachrichtigungen.
- **Gedächtnis und Bibliothek**: getyptes Gedächtnis (dauerhaft, erwähnt, erschlossen, temporär), das Sie einsehen, korrigieren und löschen können; Markdown-Bibliothek mit `[[Wikilinks]]`, kompatibel mit **Obsidian**; wiederverwendbare Skills.
- **Werkzeuge**: vollständiger MCP-Client (stdio, HTTP, OAuth), Playwright-Browser, Language Server, Subagenten, ⌘K, generierte Oberflächen (A2UI) und Dateien im Gespräch.
- **Artefakte und Designs**: Ein Agent erstellt eine **Web-App** oder ein **Design**, versioniert und **per Link ohne Konto veröffentlichbar**.
- **Sicherheit zuerst**: ein einziger Kontrollpunkt, `authorize()`, für jede Agentenaktion; Freigabekarten; **Tresor** mit AES-256-GCM (Agenten kennen nur Referenzen `{{vault:name}}`, nie den Wert); ein Agent ändert nie seine eigenen Rechte, sein Modell oder sein Budget; Anmeldung per Passwort, optional mit **Passkey** oder TOTP als zweitem Faktor.
- **Durchdacht**: Oberfläche auf Französisch und Englisch, helles und dunkles Theme, installierbare App (PWA).

## Loslegen

### Auf dem Mac, ohne Server

App herunterladen: [Apple-Silicon-Mac](https://github.com/thx-42/felis/releases/latest/download/felis-mac-arm64.dmg) oder [Intel-Mac](https://github.com/thx-42/felis/releases/latest/download/felis-mac-x64.dmg). felis in „Programme“ ziehen; beim ersten Start unter Systemeinstellungen › Datenschutz & Sicherheit › „Trotzdem öffnen“ bestätigen. Dann „felis auf diesem Mac verwenden“. Die App kann sich auch mit einer anderswo gehosteten Instanz verbinden.

### Auf einem Server

Voraussetzung: Docker mit Compose. Die veröffentlichten Images auf `ghcr.io` (`felis` und `felis-computer`, amd64 und arm64) werden bei jedem Update von `main` und jedem Release gebaut. Jedes Release veröffentlicht außerdem `felis-node` (macOS und Linux) unter [Releases](https://github.com/thx-42/felis/releases): `./felis-node pair <Code> --server <URL>`.

```sh
curl -fsSLO https://raw.githubusercontent.com/thx-42/felis/main/compose.yaml
docker compose up -d
```

Öffnen Sie <http://localhost:8787>: Der Einrichtungsbildschirm legt Ihr Konto mit einem Passwort an. Fügen Sie später unter Einstellungen › Sicherheit einen Passkey als zweiten Faktor hinzu.

| Variable | Zweck | Standard |
| --- | --- | --- |
| `FELIS_ORIGIN` | Öffentliche URL ohne Pfad (Passkey-Kennung) | `http://localhost:8787` |
| `FELIS_TRUST_PROXY` | `none`, `cloudflare` oder `x-forwarded-for:<n>` | `none` |
| `FELIS_TAG` | `latest` oder eine Version (`0.4.0`), um sie festzulegen | `latest` |
| `FELIS_OWNER` | GitHub-Konto, das die Images veröffentlicht | `thx-42` |

**Nightly-Builds** aus `dev` (Docker-Images und Mac-App, mit dem Risiko von Fehlern): `docker compose -f compose.nightly.yaml up -d`, oder den Kanal unter Einstellungen › Updates wählen.

Aktualisieren: in der App, sobald unten in der Seitenleiste **Update** erscheint, oder nachts von selbst (Einstellungen › Updates). Von Hand: `docker compose pull && docker compose up -d`. Ein festgelegter `FELIS_TAG` schaltet Updates ab.

#### Selbst bauen

```sh
git clone https://github.com/thx-42/felis.git && cd felis
docker compose -f compose.build.yaml up --build
```

### Die Instanz nutzen

- **Von unterwegs**: felis liefert weder Tunnel noch Proxy mit; Passkeys erfordern HTTPS. Beispiele mit Cloudflare Tunnel und Caddy: [docs/exposer.md](../exposer.md) (auf Französisch).
- **Passkey verloren**: `docker compose exec felis pnpm admin:recovery-link`.
- **Backup**: Der gesamte Zustand liegt im Volume `felis-data`.
- Der Server lauscht standardmäßig nur auf `127.0.0.1`. Der `spawner`-Container bindet den Docker-Socket ein: Deshalb erzeugt nur er die Computer.

## Architektur

```
apps/server      Hono: API, auth, runs
apps/web         React, Vite, TanStack Router / Query, Tailwind
apps/spawner     der einzige Prozess, der mit Docker spricht
packages/shared  zod
docker/computer  das Desktop-Image der Agenten
data/            felis.db, agents/, vault.key
```

Überall TypeScript (Node 26 führt `.ts` direkt aus), SQLite mit Drizzle, Better Auth, Vercel AI SDK, zod an jeder Grenze. Die Grundsatzentscheidungen stehen in [docs/charpente.md](../charpente.md) und [docs/decisions.md](../decisions.md) (auf Französisch).

## Entwickeln

Voraussetzungen: Node ≥ 26, pnpm.

```sh
pnpm install
pnpm dev          # Server und Frontend
pnpm check        # Format, Lint, Typen, Dateigrößen, Tests
pnpm test:browser # kompletter Durchlauf in Chromium
```

Die Regeln des Repositorys stehen in [AGENTS.md](../../AGENTS.md).

## Lizenz

Felis ist freie Software unter der [GNU AGPL, Version 3](../../LICENSE): Nutze es, auch bei der Arbeit,
lies es, ändere es. Wenn du anderen eine geänderte Version anbietest, auch über ein Netzwerk, teilst du
ihren Quellcode unter derselben Lizenz. Eine [zusätzliche Erlaubnis](../../LICENSE-EXCEPTION.md) gilt für
das Claude Agent SDK, das seine eigene Lizenz behält.
