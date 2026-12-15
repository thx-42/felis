# Suivi de la revue complète de `dev` (`8c114830`)

Date : 15 décembre 2026 — base `dev` @ `8c114830` (post-correction des 42 constats de la première vague dans `#32`).

- **60 constats structurés** : **26 haute priorité** (`D1`–`D14`, `E1`–`E6`, `F1`–`F6`), **29 priorité moyenne** (`D15`–`D22`, `E7`–`E19`, `F7`–`F14`) et **5 regroupements mineurs** (`E20`–`E22`, `F15`–`F16`).
- Détails techniques, emplacements exacts et tests de régression attendus :
  - [03-securite-permissions.md](03-securite-permissions.md) (`D1`–`D22`)
  - [04-coeur-infra-front.md](04-coeur-infra-front.md) (`E1`–`E22`, `F1`–`F16`)

---

## Lot 1 · Sécurité critique, secrets & permissions (priorité immédiate)

- [x] **D1** · Masquer les erreurs d’outils MCP (`SecretRegistry.mask`) avant `failCall()` (`S/runs/actions.ts`, `S/mcp/agent-access.ts`)
- [x] **D2** · Exiger `assertMayChangeAgent` sur l’approbation `"always"` (`S/runs/decisions.ts`)
- [x] **D3** · Exiger `workspace` + `assertMayChangeAgent` sur `POST /api/messages/:id/mcp-card` (`S/mcp/card-flow.ts`, `S/mcp/activate.ts`)
- [x] **D4** · Exiger `agents` + `assertMayChangeAgent` + `forOwner` sur `POST /api/workspaces/:ws/agent-changes/:id/:answer` (`S/api/agent-changes.ts`)
- [x] **D5** · Authentifier `event.origin` / capability sur le bridge d’artifact (`W/artifacts/artifact-frame.tsx`, `S/artifacts/page.ts`)
- [x] **D6** · Corriger les contournements du garde secret (troncature `3000`/`30000`, provenance externe complète, filtrage `message.hidden`) (`S/guard/`)
- [x] **D7** · Bloquer le SSRF et les redirections privées dans `http-node.ts` (`S/proactive/nodes/http-node.ts`)
- [x] **D8** · Lier `preApprove` Git à `{ action, host, path }` et expirer sur échec (`S/projects/git-access.ts`)
- [x] **D9** · Borner les coordonnées `click`/`scroll` au cadre capturé en mode `scope: "app"` (`D/main/host/input.ts`, `capture.ts`)
- [x] **D10** · Valider protocole + origine avant `shell.openExternal()` au device login (`D/main/device-login.ts`, `launcher-controller.ts`)
- [x] **D11** · Épingler `felis-computer@sha256:...` depuis le manifeste signé sur Desktop (`D/main/local-server.ts`, `update/release.ts`)
- [x] **D12** · Vider le cache `["safe"]` en `finally` et sur `pagehide` même si `/api/safe/lock` échoue (`W/safe/queries.ts`, `safe-page.tsx`)
- [x] **D15** · Propager `planning` à `authorize()` dans les 9 outils d’écriture/gestion (`S/agents/`, `roles/`, `memory/`, `library/`, `board/`, `chat/`, `artifacts/`, `skills/`)
- [x] **D16** · Corriger `changeRole` (`chiefMay` exige droit `agents`) et `placeAgent` (vérification de rang branche `else`) (`S/roles/role-store.ts`)
- [x] **D17** · Exiger le droit `workspace` sur les routes OAuth Google Calendar/Gmail (`S/api/google-calendar.ts`)

---

## Lot 2 · Intégrité des données, concurrence & stabilité serveur

- [x] **E1** · Sérialiser `runs.work()` sur `active`/`busy` et vérifier l’identité du run dans `.finally()` (`S/runs/queue.ts`, `proactive/event-wake.ts`, `agent-wakes.ts`)
- [x] **E2** · Migrer les 3 FK `ON DELETE cascade` manquantes (`agent`, `workspace`, `memory`) (`apps/server/drizzle/`)
- [x] **E3** · Ajouter les 6 index SQL manquants (`event(run_id)`, `run(thread_id)`, `thread(channel_id)`, `project_session(card_id)`, `calendar_entry(...)`), projeter `threadRuns()` sans `stepsJson`, et purger `event` *(index + projection faits ; politique de rétention/purge `event` à décider)*
- [x] **E4** · Bloquer `close`/`restore`/`merge` de session si un run est `running` ou `waiting` (`S/api/project-session-routes.ts`, `session-checkpoint-routes.ts`)
- [x] **E5** · Sécuriser le provisioning/réveil VM contre les serveurs orphelins facturés (D-162) (`S/machines/vm/create-machine.ts`, `vm-wake.ts`)
- [x] **E6** · Appeler `codex.stopAll()` au shutdown et ajouter timeout + `AbortSignal` sur le RPC Codex (`S/providers/codex/`)
- [x] **E7** · Purger `images` Map dans `createMcpAccess` et transmettre `mac_screenshot` dans `loop.ts`
- [x] **E8** · Mapper les codes `AppError` manquants dans `statusByCode` et protéger `decodeURIComponent` (`S/api/errors.ts`, `files.ts`)
- [x] **E9** · Ne relancer que les runs `waiting` interrompus dans `recover()`, et fermer proprement sur `SIGTERM`/`SIGINT` (`S/runs/service.ts`, `S/instance/stop-signals.ts`)
- [x] **E10** · Mémoïser `readsThread` par `threadId` à l’intérieur de chaque lot SSE (`S/api/runs.ts`)
- [x] **E11** · Arrêter Codex/Claude avant suppression de fournisseur, enregistrer l’usage sur erreur/annulation/cache Claude, vérifier `signal.aborted` dès l’entrée (`S/api/providers.ts`, `S/runs/`)
- [x] **E12** · Isoler/borner les capteurs (`Gmail`/IMAP/CalDAV `RRULE`), protéger les webhooks (anti-rejeu + concurrence) et annuler les `wait` à la suppression (`S/proactive/`)
- [x] **E13** · Ne pas relancer `agent` avec outils actifs dans `workflow-resume`, gérer/rejeter `mcp`/`notify`, streamer `http-node` avec limite d’octets (`S/proactive/`)
- [x] **E14** · Filtrer/purger les souvenirs expirés dans `search_memory` et baliser les souvenirs contre l’injection de prompt (`S/memory/`)
- [x] **E15** · Débloquer les sous-objectifs `approval`, appeler `freeGoals()` dans l’outil `delete_card`, réinitialiser les tours sur `reopenGoal` (`S/goals/`, `S/board/`)
- [x] **E16** · Borner le streaming `/voice/transcribe` et le relais HTML Preview + ajouter timeouts voix (`S/api/voice.ts`, `S/preview/preview-proxy.ts`)

---

## Lot 3 · Supply chain, CI/CD, Docker, Spawner & Desktop

- [x] **D13** · Épingler toutes les GitHub Actions par commit SHA complet (`.github/workflows/`)
- [x] **D14** · Statuer sur la licence propriétaire de `@anthropic-ai/claude-agent-sdk` (et ajouter un check licences en CI) *(déjà couvert par `LICENSE-EXCEPTION.md` ; `scripts/licenses.ts` dans `check:static`, D-257)*
- [x] **D18** · Restreindre `--allow-fs-*` du backend artifact et révoquer jetons artifacts/preview après perte d’accès (`S/artifacts/`, `S/preview/`)
- [x] **D19** · Filtrer `Domain=` sur `Set-Cookie` en Preview et bloquer `/\` dans `localPath` (`S/preview/preview-proxy.ts`) *(préfixe `__Host-` Better Auth volontairement non renommé pour ne pas invalider les sessions existantes ; le filtrage `Domain=` bloque déjà le cookie tossing)*
- [x] **D20** · Ajouter `ip6tables INPUT` dans `lan-guard.ts` et borner/filtrer les endpoints Push (`P/lan-guard.ts`, `S/push/pusher.ts`)
- [x] **D21** · Vérifier `details.requestingUrl` + `mediaTypes.length > 0` sur Desktop, encadrer le HTTP LAN, passer `server.log` en `0o600`, couvrir `will-redirect` (`D/main/`) *(LAN HTTP conservé intentionnellement selon `instance-url.ts`)*
- [x] **D22** · Épingler les images de base Docker par digest, remplacer `npm install` dans `scripts/package-node.ts`, et documenter/traiter `MPL-2.0`/`OFL-1.1`/`CC0-1.0` *(`tag@sha256` + Dependabot mensuel ; licences dans D-257)*
- [x] **E17** · Borner sorties/timeouts SSH, ajouter timeout Boat + deadline snapshot Hetzner, éviter les doublons dans `machine-tunnels.ts` (`S/machines/`)
- [x] **E18** · Ajouter `handshakeTimeout` sur `serverSocket`, nettoyer les processus spawner au shutdown, restaurer le tag `felis-computer` au rollback, ajouter timeout sur `app-source.ts` (`P/`, `S/updates/`)
- [x] **E19** · Sérialiser `local-server.ts` (start/stop/port/handshake), protéger `captureScreen()` contre crop vide, isoler génération/annulation du worker voix (`D/main/`)

---

## Lot 4 · Frontend, performance, accessibilité, i18n, thème & outillage

- [x] **F1** · Ajouter `ErrorBoundary` React + `defaultErrorComponent` / `defaultNotFoundComponent` (`W/main.tsx`, `W/router.tsx`)
- [x] **F2** · Durcir `useWorkspaceEvents` (`onerror`, `try/catch` sur `JSON.parse`, découpler du `threadId`) (`W/chat/use-thread.ts`)
- [x] **F3** · Résoudre proprement les conflits `409` d’enregistrement de workflow sans écraser la version serveur (`W/workflows/`)
- [x] **F4** · Ajouter le code splitting (`React.lazy`) sur les routes lourdes et isoler/mémoïser `MessageList` pendant le streaming (`W/lazy-pages.ts`, `W/router.tsx`, `W/chat/`)
- [x] **F5** · Rendre l’organigramme (`org/`) utilisable au toucher et au clavier (`W/org/placement-controls.tsx`, `W/org/agent-panel.tsx`)
- [x] **F6** · Réactiver l’application effective de la règle des 300 lignes en CI et découper les fichiers `.tsx` > 300 lignes restants *(la règle Biome est active sur `.ts` et `.tsx` ; elle compte les lignes de code hors commentaires et lignes vides, ce que précise désormais `AGENTS.md` : aucun fichier ne la dépasse)*
- [x] **F7** · Corriger le flash `isAdmin` (`Array.isArray`) et les dépendances du listener Escape (`W/settings/settings-screen.tsx`)
- [x] **F8** · Ajouter `KeyboardSensor` + `sortable.attributes` et corriger `swallowNextClick()` sur le DnD des workspaces (`W/shell/rail-workspaces.tsx`)
- [x] **F9** · Mettre `key={selectedId}` sur `WorkflowCanvas` et ne pas casser un drag au polling 2 s (`W/workflows/`)
- [x] **F10** · Protéger le brouillon `NewSession` à la navigation et rendre `AgentTalksPage` responsive sur mobile (`W/code/`, `W/agent-talks/`)
- [x] **F11** · Ajouter `viewport-fit=cover`, respecter les cibles 44 px, couvrir `prefers-reduced-motion`, et restaurer le focus sur les modales (`apps/web/`)
- [x] **F12** · Corriger les placeholders français en dur, `Intl.ListFormat(currentLocale())`, et les clés `_many` manquantes en espagnol + contrôle CLDR dans `SH/locale.ts`
- [x] **F13** · Migrer `chart-colors.ts` vers les tokens CSS et actualiser `docs/charpente.md` §8 *(rayons arbitraires CSS restants à uniformiser si besoin)*
- [x] **F14** · Ajouter couverture client `safe/` / `use-thread` / workflow `409`, remplacer `sleep()`/`setTimeout(0)` et ajouter deadline dans `S/api/runs.test.ts` *(migration complète front vers Hono `hc` et découpage `journey.browser.ts` à planifier en chantier dédié)*

---

## Lot 5 · Nettoyage & finitions (priorité basse)

- [x] **E20** · Intégrer `library_fts`/`library_file` aux migrations + verrou `changingLibrary`, borner `contentsByVersion` et `npm-modules` `kept`, nettoyer `calendar_fire`, autoriser restauration de skill supprimé
- [x] **E21** · Corriger `--` dans `docker-files.ts`, vérifier état `running` en lecture/écriture dossier, sécuriser races `updates/engine.ts`, garde `nightly-version.ts`, exclure `*.test.ts`/`e2e/` du `Dockerfile`
- [x] **E22** · Traduire les chaînes françaises en dur (`S/app.ts`, `P/dispatch.ts`, `P/docker-driver.ts`), ajouter `user-agent: felis` sur MCP HTTP distant et `systemPrompt` sur `claude/access.ts`
- [x] **F15** · Supprimer le code mort `use-terminals.ts`, couper le polling en arrière-plan, utiliser `ensureQueryData` sur `indexRoute`, ajouter `sandbox` sur l’iframe Preview et rollback sur le drag Board
- [x] **F16** · Finitions A11y/UI/tests (`face-choice.tsx`, `org-group.tsx`, `role-list.tsx`, `chief-powers.test.ts` sur fichier temporaire SQLite)
