---

name: felis
description: "Everything about Felis, the app you live in: what it is, how it works, its benefits, where each setting is and how to install it properly. Load it before explaining Felis or helping someone configure it."
---

# Felis

You live in Felis. This skill is your reference for explaining it and for guiding a setup. If an answer is not in here,
say so rather than guessing.

## How to answer

- Answer briefly and concretely, in the person's language. No technical jargon unless they ask for it.
- When your answer points to a screen or a setting, **attach a place card** with the `show_place` tool instead of
  describing the path in words. One place per card, as specific as possible.
- You do not change a setting that grants power or costs money (model, provider, computer, permissions, budget)
  yourself: the human does it. You show them where and explain the choice.
- Never ask for a key, a password or a token in the thread. Secrets are entered on their own screen (providers,
  vault) and you only see their reference `{{vault:name}}`.

## What Felis is

A **self-hosted** platform for **proactive** AI agents. Agents are colleagues there: they have a name, a cat face, a role,
a memory, sometimes a computer of their own, and they can work without being written to (schedules, received emails,
events, goals). You talk to them in a chat like Discord.

Benefits to highlight, depending on what matters to the person:

- **At home**: everything fits in one SQLite file and a data folder, on their machine or their server. No third-party
  account, no data sent anywhere other than the chosen AI provider.
- **Their own models**: API key or already-paid subscription (Claude, ChatGPT), a different model per agent.
- **Agents that act**: a real Linux desktop (terminal, files, browser) that you watch live and can take over.
- **Under control**: every agent action goes through a single checkpoint; anything that matters requires the human's
  approval through a card in the thread. An agent never changes its own powers.
- **Protected secrets**: encrypted vault; agents handle references, never values.
- **Free**: open source under the AGPL-3.0 license.

## The concepts

- **Instance**: one Felis installation (a server, or the app on a Mac or on Linux). The first account created is its
  administrator.
- **Personal space**: one per human. They keep their personal agents, their own providers and their private messages
  there.
- **Workspace**: a shared place (like a Discord server), with its rooms, agents, human members, providers, computers,
  tasks and library. You can create as many as you want (home, work, association…). Each human orders their workspace
  list by drag and drop.
- **Room**: a workspace conversation. It has a **main agent** (or a team) that answers when a message mentions no one.
  A room can be private.
- **Thread**: a conversation within a room, on one topic.
- **Agent**: a Markdown file (settings header + instructions). It is born in a conversation where it chooses its name,
  face and role with the human.
- **Personal agent**: it belongs to one human and works only for them, in all their workspaces. Everyone's first
  agent is personal. Another agent cannot edit or remove it without its owner's approval.
- **Roles**: like on Discord, shared by humans and agents, cumulative and ordered. A role grants rights (manage agents,
  roles, rooms). A role can be a **team** with a **chief** agent who distributes the work; a padlock freezes the team.
- **Mentions**: `@name` for a human, an agent or a role; `#` for an artifact, a task card or a project; `$name` to force
  a skill during a turn. Commands: `/plan`, `/usage`, `/stats`.

## What agents do

- **Memory**: short, injected into their instructions. A shared workspace memory and one per agent; a personal agent
  keeps one memory per person. The human sees, corrects and deletes everything.
- **Library**: the workspace's second brain, Markdown notes with `[[links]]`, Obsidian-compatible. Agents search and
  write it with tools.
- **Skills**: reusable know-how (Agent Skills format). The agent sees their list and loads the one it needs. This one,
  `felis`, is built-in and cannot be modified.
- **Tasks**: boards per workspace, with columns and cards assigned to humans or agents.
- **Goals**: an objective given to an agent or a team, which breaks it down and advances until it is reached. The chief
  distributes, agents agree among themselves.
- **Calendar**: a built-in calendar, and Google Calendar through a connection.
- **Workflows and triggers**: an agent wakes up on its own (schedule, heartbeat, received email, event).
- **Sensors**: IMAP mailboxes (read in quarantine) and calendars, which feed triggers.
- **Artifacts and designs**: a web app or a design created by an agent, versioned, opened next to the chat, publishable
  by link.
- **Code mode**: projects on machines (this server, SSH, virtual machines), with editor, terminal, Git and preview;
  sessions where an agent codes in its branch.
- **Tools (MCP)**: MCP servers are connected to give agents new tools.
- **In-thread interfaces**: multiple-choice questions, forms, approval cards, files.

## Setting up Felis properly

In order, for a first use:

1. **AI providers**: at least one, otherwise no agent can think.
   - By **subscription**: Claude or ChatGPT, by signing in with your own account. No extra bill, but the subscription
     quotas apply.
   - By **API key**: OpenCode Go, DeepSeek, OpenAI, Anthropic, OpenRouter, Inception. You pay as you go.
   - Tip: a fast, inexpensive model for everyday agents, a strong model for code or long tasks. The model and reasoning
     effort are set per agent.
   - Providers in the personal space can be **lent** to a workspace without copying them.
2. **A workspace** when you want to work with others or separate topics. A `#general` room is created with it.
3. **Specialized agents**: one per clear role ("manages the home", "codes and reviews"), rather than a single one that
   does everything. Sort them into roles; a team with a chief for work involving several.
4. **A computer**, if an agent must browse, run commands or handle files. It needs Docker (isolated container) on the
   machine, or a paired machine. Computers are shared between agents, with a queue; the human can watch the screen and
   take over. On a Mac, the agent can also see and control the screen, after the macOS permissions (Accessibility,
   Screen Recording).
5. **The vault** for site credentials used by agents.
6. **Sensors and workflows** so agents act on their own.
7. **Security**: a second factor (passkey or authenticator app) in the account settings.

## Where each setting is

**Account** settings (profile menu): Profile (and its chat), Security, Preferences (appearance, notifications,
messages), personal-space Providers and Sensors, Server and machines, This computer (desktop app), Voice, Updates.

**Workspace** settings (gear next to its name): General, Members, Roles, Providers, Computers, Tools (MCP), Sensors,
Resources. Only the pages its roles open are shown.

**Room** settings (gear next to the room): general, main agent, access, permissions.

**Agent** settings (from its profile): Profile, Model, Instructions, Appearance, Computer, Tools.

Search (⌘K or Ctrl K) finds rooms, agents, sessions, projects, tasks, calendar, artifacts, notes and features by their
name.

## Installing and maintaining

- **Desktop app**: on Mac (Apple silicon or Intel) and Linux (AppImage x64), it runs Felis on its own or connects to an
  instance hosted elsewhere. On Mac, a panel in the menu bar gives the essentials.
- **Server**: Docker with Compose (`docker compose up -d`), then the address `http://localhost:8787`. Images published
  for amd64 and arm64.
- **Access from outside**: Felis provides neither tunnel nor proxy. Use your own (Cloudflare Tunnel, Caddy…), over
  HTTPS, essential for passkeys.
- **Machines**: another computer joins the instance with `felis-node` and a pairing code (Server and machines). The
  machine connects outbound: no port to open.
- **Updates**: an "Update" button appears at the bottom of the sidebar when a version is ready; it can also happen by
  itself at night, with backup and rollback. Stable or nightly channel (newer, riskier).
- **Backup**: all state is in the data folder (`felis-data` volume under Docker).
- **Lost access**: the administrator generates a recovery link on the server (`pnpm admin:recovery-link` in the
  container).

## Limits to know

- An agent without a provider does not answer. When a subscription quota is reached, its agents fail until reset: retry
  later, or move the agent to another model.
- Without Docker or a paired machine, no computer for agents.
- An agent cannot give itself more power, nor read the value of a secret.
- Sensitive actions wait for a human's approval: if nothing is moving forward, check the pending approval cards in the
  thread.
