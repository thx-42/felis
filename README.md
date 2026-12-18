<div align="center">

<img src="docs/assets/logo.svg" alt="The felis pixel cat" width="120" height="120">

# felis

**A team of proactive AI agents, at home.**

Agents with a name, a role, a memory and a computer of their own, who don't wait to be spoken
to before they work. Self-hosted, on your own keys or subscriptions.

[🇬🇧 English](README.md) · [🇫🇷 Français](docs/readme/README.fr.md) · [🇪🇸 Español](docs/readme/README.es.md) · [🇩🇪 Deutsch](docs/readme/README.de.md) · [🇯🇵 日本語](docs/readme/README.ja.md) · [🇨🇳 中文](docs/readme/README.zh.md)

[Get started](#get-started) · [Features](#features) · [Expose your instance](docs/exposer.md) · [Develop](#develop)

</div>

---

## Why felis

Most assistants wait for a message, answer, then forget. felis starts from the opposite idea:
your agents are **colleagues**. They live in a Discord-like chat space, wake up on their own
(incoming mail, a schedule, an event), work on their own computer, remember things, and ask for
your approval before anything that matters.

Everything stays with you: one container, one SQLite file, secrets encrypted at rest.

## Features

### Talk to your agents

- **A Discord-style chat**: workspaces, channels, threads, direct messages, `@mentions`,
  `#artifacts`, streamed replies that resume after a network drop, activity indicator and mute.
- **Agents are files**: each agent is a `.md` (YAML front matter + instructions). You read it,
  version it, edit it. Born in a conversation, dressed up in the studio (name, avatar,
  personality, model).
- **An org chart**: a lead agent can create and manage its subordinates, within the limits of
  its own power.

### Pick your model

- **By API key**: OpenCode Go, DeepSeek, OpenAI, Anthropic, OpenRouter, Inception.
- **By subscription**: Claude (Claude Agent SDK) and Codex (`codex app-server`), launched by the
  server with their own login. Quotas are visible.
- Thinking effort adjustable per agent.

### A computer for each agent

- A **real Linux desktop** in a container (shell, files, Chromium) that the agent drives.
- **The live screen** in your browser, with **take-over**: you click, the agent resumes.
- **Shared** computers with a queue, and hand-over to a human (login, captcha).
- Only the `spawner` talks to Docker; the computer is a tool, never the brain.

### Proactive

- **Triggers**, **heartbeat** and **workflows**: an agent acts without being asked.
- **Sensors**: IMAP mailboxes read in quarantine, **Google Calendar** over OAuth, built-in
  calendar.
- **Push notifications** when an agent is done or needs you.

### Memory and library

- Typed **memory** (permanent, mentioned, inferred with confidence, temporary), global or
  per agent, injected into the prompt within a budget. You can see, fix and erase everything.
- **Library**: a Markdown second brain with `[[wikilinks]]`, in the format of an **Obsidian**
  vault, full-text indexed. Agents query it through tools.
- Reusable **skills**, `/` commands, `@ # $` mentions.

### Tools

- **MCP**: full client (stdio, HTTP, OAuth) and a Playwright browser in the computer.
- Code tools (language servers), **sub-agents**, ⌘K.
- **Generated interfaces** (A2UI, sandboxed HTML) and **files** in the conversation.

### Artifacts and designs

- An agent builds a **web app** or a **design** on a canvas: versioned, opened next to the
  chat, **publishable by link** without an account.

### Security first

- **A single checkpoint**: every agent action goes through `authorize()` (allow, deny, ask).
  Your rules decide everything, including "accept all".
- **Approval cards** in the conversation for anything that needs your consent.
- **AES-256-GCM vault**: agents handle `{{vault:name}}` references, never the value. A secret
  enters neither a model's context nor the logs.
- **Power zone**: an agent never changes its own permissions, model or budget. Only a human can.
- Password sign-in, with a **passkey** or an authenticator app (TOTP) as second factor if you want one; one-time recovery link.

### Polished

- Interface in **French and English**, light and dark themes, installable app (PWA).
- A distinct identity: warm paper, ink, russet accent, pixel touches.

## Get started

### On Linux x64, with or without a server

Download `felis-linux-x64.AppImage` from the [release assets](https://github.com/thx-42/felis/releases).
Run `chmod +x felis-linux-x64.AppImage`, then `./felis-linux-x64.AppImage`.
Choose “Use Felis on this computer” with an unlocked desktop keyring (GNOME Keyring or KWallet).
The app includes the server and keeps your data in your user profile. Closing the window
keeps agents running. Use Quit to stop them. You can also enter an existing instance address
and approve the connection in your browser.
For signed releases, open Settings → Updates to check for a new version, choose stable
or nightly and install. Keep the AppImage in a writable folder. For unsigned test builds,
quit Felis and replace the file manually.

### On a Mac, no server

Download the app: [Apple silicon Mac](https://github.com/thx-42/felis/releases/latest/download/felis-mac-arm64.dmg)
or [Intel Mac](https://github.com/thx-42/felis/releases/latest/download/felis-mac-x64.dmg).
Drag felis into Applications; on first launch, confirm in System Settings › Privacy &
Security › Open Anyway. Then "Use felis on this Mac": the app downloads felis and runs it
itself. It can also connect to an instance hosted elsewhere.

### On a server

**Fresh Linux server** · Docker Engine + Compose, Python 3.9+, curl and sha256sum.
Give this line to a trusted agent with local Docker access. It installs stable in `~/felis`
on loopback only. Replace `--apply` with `--check` for preflight, or `stable` with `nightly`
for development builds. Docker access gives control of the host.

```sh
(f=$(mktemp) && trap 'rm -f "$f"' EXIT && curl -qfsS --max-time 60 https://raw.githubusercontent.com/thx-42/felis/da19c7f6a51a8f327794ecbda64538d859ac1da0/install.py -o "$f" && echo "3ced498ea003c9e2c5f10fcb2bc00926d7dc4eeb3d84a821c6fb4a52ade74941  $f" | sha256sum --check --status && python3 -I "$f" --channel stable --apply)
```

[Server sizing, SSH, HTTPS and recovery (French)](docs/installation.md).
When you see `owner_setup_required`, use a private terminal on the server to run
`cd ~/felis && docker compose logs --no-log-prefix felis | grep 'Setup link' | tail -1`.
Keep the link out of agent chats. For remote access run
`ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 user@server` on your computer, then open
the single-use link within 24 hours and create your administrator account.

#### With the published images (recommended)

Images are built by GitHub on every update of `main` and every release (`v0.4.0`, also
published as `0.4.0` and `0.4`), on `ghcr.io` (`felis` and `felis-computer`, for amd64
and arm64).

Each release also publishes `felis-node` in its [releases](https://github.com/thx-42/felis/releases)
for macOS (Apple and Intel) and Linux (amd64 and arm64): an archive bundling its own Node;
unpack it, then run `./felis-node pair <code> --server <url>`.

```sh
curl -fsSLO https://raw.githubusercontent.com/thx-42/felis/main/compose.yaml
docker compose up -d
```

Use the private setup link described above to create your account. Add a passkey as a second factor later, in Settings › Security.

| Variable            | Purpose                                       | Default                 |
| ------------------- | --------------------------------------------- | ----------------------- |
| `FELIS_ORIGIN`      | Public URL, no path (passkey identifier)      | `http://localhost:8787` |
| `FELIS_TRUST_PROXY` | `none`, `cloudflare` or `x-forwarded-for:<n>` | `none`                  |
| `FELIS_TAG`         | `latest`, or a version (`0.4.0`) to pin it    | `latest`                |
| `FELIS_OWNER`       | GitHub account that publishes the images      | `thx-42`                |

**Nightly builds** of `dev` (Docker images and Mac app, with a risk of bugs): `docker compose -f compose.nightly.yaml up -d`, or choose the channel in Settings › Updates.

Update: from the app, when **Update** shows at the bottom of the sidebar, or by itself at night (Settings › Updates). By hand: `docker compose pull && docker compose up -d`. A pinned `FELIS_TAG` turns updates off.

#### Build it yourself

```sh
git clone https://github.com/thx-42/felis.git && cd felis
docker compose -f compose.build.yaml up --build
```

### Using your instance

- **Away from home**: felis ships no tunnel or proxy; passkeys require HTTPS. Cloudflare
  Tunnel and Caddy examples: [docs/exposer.md](docs/exposer.md) (in French).
- **Lost password or second factor**: `docker compose exec felis pnpm admin:recovery-link`.
- **Backup**: all state lives in the `felis-data` volume (see [docs/exposer.md](docs/exposer.md)).
- The server listens on `127.0.0.1` only by default. The `spawner` container mounts the Docker
  socket: that is what lets it create the computers, and why it alone does so.

## Architecture

```
apps/server      Hono: API, auth, runs, also serves the built front end
apps/web         React, Vite, TanStack Router and Query, Tailwind
apps/spawner     the only process that talks to Docker
packages/shared  shared zod schemas and types
docker/computer  the agents' desktop image
data/            volume: felis.db, agents/, vault.key (never committed)
```

TypeScript everywhere (Node 26 runs `.ts` directly), SQLite via Drizzle, Better Auth,
Vercel AI SDK, zod at every boundary. The core decisions are in
[docs/charpente.md](docs/charpente.md), their reasons in [docs/decisions.md](docs/decisions.md),
progress in [docs/feuille-de-route.md](docs/feuille-de-route.md) (these docs are in French).

## Develop

Prerequisites: Node ≥ 26, pnpm.

```sh
pnpm install
pnpm dev          # server and front end
pnpm check        # format, lint, types, file sizes, tests
pnpm test:browser # full walkthrough in Chromium
```

Repository rules (reuse before writing, file sizes, tests on real behavior, conventional
commits in English) are in [AGENTS.md](AGENTS.md).

## License

Felis is free software under the [GNU AGPL, version 3](LICENSE): use it, at work too, read it, change it.
If you offer a modified version to others, even over a network, you share its source code under the
same license. One [additional permission](LICENSE-EXCEPTION.md) covers the Claude Agent SDK, which
keeps its own license.
