import type { VapidKeys } from "@block65/webcrypto-web-push";
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import type { Logger } from "pino";
import type { Auth } from "../auth/auth.ts";
import type { Computers } from "../computers/service.ts";
import type { Database } from "../db/database.ts";
import type { LiveHub } from "../devtools/live.ts";
import { startDocumentReading } from "../documents/reading-agent.ts";
import type { GatewayService } from "../gateway/types.ts";
import type { InstanceReset } from "../instance/reset.ts";
import type { DevicePairing } from "../machines/device-pairing.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import type { McpAccess } from "../mcp/agent-access.ts";
import { createPresence } from "../presence/presence.ts";
import type { Preview } from "../preview/preview.ts";
import type { WorkflowService } from "../proactive/workflows.ts";
import type { GitAccess } from "../projects/git-access.ts";
import type { ProjectAgents } from "../projects/project-agents.ts";
import { type ClaudeAccess, claudeAccess } from "../providers/claude/access.ts";
import type { CodexPool } from "../providers/codex/pool.ts";
import type { Pricing } from "../providers/pricing.ts";
import type { ModelFactory } from "../runs/model.ts";
import type { RunService } from "../runs/service.ts";
import type { Unlocks } from "../safe/unlocks.ts";
import type { Updates } from "../updates/service.ts";
import type { createVault } from "../vault/vault.ts";
import { activityRoutes } from "./activity.ts";
import { agendaRoutes } from "./agenda.ts";
import { agentBannerRoutes } from "./agent-banner.ts";
import { agentChangeRoutes } from "./agent-changes.ts";
import { agentTalkRoutes } from "./agent-talks.ts";
import { agentRoutes } from "./agents.ts";
import {
  artifactCommentRoutes,
  artifactProblemRoutes,
} from "./artifact-comments.ts";
import { artifactEditRoutes } from "./artifact-edits.ts";
import { artifactRoutes } from "./artifacts.ts";
import { boardRoutes } from "./board.ts";
import { branchRoutes } from "./branches.ts";
import { chatRoutes, questionRoutes, threadProjectRoutes } from "./chat.ts";
import { chatgptRoutes } from "./chatgpt.ts";
import { computerRoutes } from "./computer.ts";
import { computerRightRoutes } from "./computer-rights.ts";
import { devtoolsRoutes } from "./devtools.ts";
import { eventRoutes } from "./events.ts";
import { fileRoutes } from "./files.ts";
import { followUpRoutes } from "./follow-ups.ts";
import { gatewayRoutes } from "./gateway.ts";
import { gatewayCardRoutes } from "./gateway-card.ts";
import { goalRoutes } from "./goals.ts";
import { googleCalendarRoutes } from "./google-calendar.ts";
import { healthRoutes } from "./health.ts";
import { hierarchyRoutes } from "./hierarchy.ts";
import { identityRoutes } from "./identity.ts";
import { instanceResetRoutes } from "./instance-reset.ts";
import { libraryRoutes } from "./library.ts";
import { libraryDocumentRoutes } from "./library-documents.ts";
import { libraryIngestionRoutes } from "./library-ingestion.ts";
import { limitRoutes } from "./limits.ts";
import { machinePairingRoutes } from "./machine-pairing-routes.ts";
import { type MachineInstallDeps, machineRoutes } from "./machines.ts";
import { mcpRoutes } from "./mcp.ts";
import { mcpCardRoutes } from "./mcp-card.ts";
import { memoryRoutes } from "./memory.ts";
import { muteRoutes } from "./mute.ts";
import { networkCardRoutes } from "./network-card.ts";
import { orgRoutes } from "./org.ts";
import { panelRoutes } from "./panel.ts";
import { peopleMemberRoutes } from "./people.ts";
import { peopleCardRoutes } from "./people-cards.ts";
import { presenceRoutes } from "./presence.ts";
import { profileRoutes } from "./profile.ts";
import { projectRoutes } from "./projects.ts";
import { providerRoutes } from "./providers.ts";
import { pushRoutes } from "./push.ts";
import { roleRoutes } from "./roles.ts";
import { roomRoutes } from "./rooms.ts";
import { runRoutes } from "./runs.ts";
import { safeRoutes } from "./safe.ts";
import { sensorRoutes } from "./sensors.ts";
import { requireUser, type SessionEnv } from "./session.ts";
import { sessionRoutes } from "./sessions.ts";
import { skillRoutes } from "./skills.ts";
import { statsRoutes } from "./stats.ts";
import { subscriptionRoutes } from "./subscriptions.ts";
import { uiActionRoutes } from "./ui-action.ts";
import { updateRoutes } from "./updates.ts";
import { usagePricing } from "./usage-pricing.ts";
import {
  vmAccountRoutes,
  vmMachineRoutes,
  vmUsageRoutes,
} from "./vm-accounts.ts";
import { voiceRoutes } from "./voice.ts";
import { type WebSearchKeyCheck, webSearchRoutes } from "./web-search.ts";
import { workflowRoutes } from "./workflows.ts";
import { workspaceCardRoutes } from "./workspace-card.ts";
import { workspaceComputerRoutes } from "./workspace-computers.ts";
import { workspaceRoutes } from "./workspaces.ts";

export type ApiDeps = {
  auth: Auth;
  db: Database;
  origin: string;
  dataDir: string;
  vault: ReturnType<typeof createVault>;
  runs: RunService;
  mcp?: McpAccess | undefined;
  computers?: Computers | undefined;
  reviewing?: (() => ReadonlySet<string>) | undefined;
  /** The links of the machines, for a project's power and the Mac bridge. */
  links?:
    | (Pick<MachineLinks, "of"> & Partial<Pick<MachineLinks, "machineOfToken">>)
    | undefined;
  /** Git credentials asked by projects' containers (D-154). */
  gitAccess?: GitAccess | undefined;
  /** Agents at work in projects: their writes, for the IDE (D-141). */
  projectAgents?: ProjectAgents | undefined;
  /** Installing felis-node on an SSH machine: token, tunnel and bundle. */
  machineInstall?: MachineInstallDeps | undefined;
  /** The Mac app's link of the Mac this server runs on (D-289). */
  hostLinkFile?: string | undefined;
  /** A computer pairs itself by exchanging an administrator's code (D-174). */
  pairing?: Pick<DevicePairing, "open"> | undefined;
  claude?: ClaudeAccess | undefined;
  codex?: CodexPool | undefined;
  workflows: WorkflowService;
  vapid: VapidKeys;
  /** Answers an artifact's `felis.ask` (D-124). */
  modelFactory: ModelFactory;
  /** Signs the addresses of artifacts' files (D-120). */
  artifactKey: Buffer;
  /** Tests answer Google's token endpoint themselves. */
  googleFetch?: typeof fetch | undefined;
  /** Tries a web search key before keeping it; tests replace it (D-275). */
  webSearchKeyCheck?: WebSearchKeyCheck | undefined;
  /** A project's pages, on their own origin (D-170). */
  preview?: Preview | undefined;
  /** felis's own updates (D-237). */
  updates?: Updates | undefined;
  /** The messaging connections of a workspace (D-285). */
  gateway?: GatewayService | undefined;
  /** Erasing the whole instance: nightlies only. */
  reset?: InstanceReset | undefined;
  /** A nightly's version: it alone serves the devtools (D-276). */
  devtools?: { version: string; live: LiveHub } | undefined;
  /** Public model prices for the usage report; tests pass one without network. */
  pricing?: Pricing | undefined;
};

/** Providers, ChatGPT, subscriptions and web search keys (D-275). */
function mountProviders(
  routes: Hono<SessionEnv>,
  deps: ApiDeps & { logger?: Logger | undefined },
  claude: ClaudeAccess,
) {
  routes
    .route(
      "/",
      providerRoutes(deps.db, deps.vault, deps.dataDir, claude, deps.codex),
    )
    .route("/", voiceRoutes(deps.db, deps.vault, deps.logger))
    .route("/", chatgptRoutes(deps.db, deps.codex))
    .route("/", subscriptionRoutes(deps.db, deps.vault, deps.dataDir, claude))
    .route("/", webSearchRoutes(deps.db, deps.vault, deps.webSearchKeyCheck));
}

/** The board, and the goals its cards may carry (D-132, D-232). */
const taskRoutes = (deps: ApiDeps) =>
  new Hono<SessionEnv>()
    .route("/", boardRoutes(deps.db, deps.runs))
    .route("/", goalRoutes(deps));

/** Where each agent stands, its teams, everyone's roles and what agents did (D-131, D-244, D-295). */
const peopleRoutes = (deps: ApiDeps & { logger?: Logger | undefined }) => {
  const { db, runs, vault, dataDir } = deps;
  return new Hono<SessionEnv>()
    .route("/", hierarchyRoutes(db))
    .route("/", orgRoutes(db))
    .route("/", roleRoutes(db, runs))
    .route("/", activityRoutes(db, vault))
    .route("/", peopleMemberRoutes(db))
    .route("/", peopleCardRoutes(db, vault, dataDir))
    .route("/", followUpRoutes(deps));
};

/** The workspace health and figures (D-357, D-050). */
const monitoringRoutes = ({ db, hostLinkFile }: ApiDeps) =>
  new Hono<SessionEnv>()
    .route("/", healthRoutes(db, hostLinkFile))
    .route("/", statsRoutes(db));

/** Pairing, updates, reset, devtools and Gateway: only for a server that can do them (D-174, D-237, D-285). */
function mountOptional(
  routes: Hono<SessionEnv>,
  { db, pairing, updates, reset, devtools, gateway, runs, computers }: ApiDeps,
) {
  if (updates) routes.route("/", updateRoutes(db, updates));
  if (reset) routes.route("/", instanceResetRoutes(db, reset));
  if (devtools) routes.route("/", devtoolsRoutes(db, devtools));
  if (pairing) routes.route("/", machinePairingRoutes(db, pairing));
  routes.route("/", networkCardRoutes({ db, computers, runs }));
  if (gateway) {
    routes.route("/", gatewayRoutes(gateway));
    routes.route("/", gatewayCardRoutes({ db, gateway, runs }));
  }
  return routes;
}

const presenceOf = (deps: ApiDeps) =>
  presenceRoutes(
    deps.db,
    createPresence(deps.db),
    deps.computers,
    deps.reviewing,
  );

/** Notes and files of each library, and the background reader of new files. */
function libraryRoutesOf(deps: ApiDeps & { logger?: Logger | undefined }) {
  startDocumentReading({
    db: deps.db,
    dataDir: deps.dataDir,
    vault: deps.vault,
    modelFactory: deps.modelFactory,
    codex: deps.codex,
    logger: deps.logger,
  });
  return new Hono<SessionEnv>()
    .route("/", libraryRoutes(deps.db, deps.dataDir))
    .route("/", libraryDocumentRoutes(deps.db, deps.dataDir, deps.vault))
    .route("/", libraryIngestionRoutes(deps.db, deps.dataDir));
}

/** Everything under /api that needs a signed-in user. */
export function apiRoutes(
  deps: ApiDeps & { unlocks: Unlocks; logger?: Logger },
) {
  const { auth, db, origin, dataDir, vault, runs } = deps;
  const routes = new Hono<SessionEnv>()
    .use(csrf({ origin }))
    .use(requireUser(auth))
    .route("/", workspaceRoutes(db, dataDir))
    .route("/", workspaceCardRoutes({ db }))
    .route("/", profileRoutes(db, dataDir))
    .route("/", pushRoutes(db, deps.vapid))
    .route("/", presenceOf(deps))
    .route("/", agentRoutes(db, dataDir, runs))
    .route("/", agentBannerRoutes(db, dataDir))
    .route("/", skillRoutes(db, dataDir))
    .route("/", sensorRoutes(db, vault))
    .route(
      "/",
      googleCalendarRoutes({ db, vault, origin, fetch: deps.googleFetch }),
    )
    .route("/", safeRoutes(db, vault, deps.unlocks))
    .route("/", mcpRoutes({ db, vault, runs, mcp: deps.mcp }))
    .route("/", mcpCardRoutes({ db, vault, runs, mcp: deps.mcp }))
    .route("/", identityRoutes(db, dataDir, runs))
    .route("/", machineRoutes(db, vault, deps.logger, deps))
    .route("/", vmMachineRoutes(db, vault, deps.logger, deps.machineInstall))
    .route("/", vmAccountRoutes(db, vault, deps.machineInstall))
    .route("/", vmUsageRoutes(db))
    .route("/", projectRoutes(deps))
    .route("/", chatRoutes(db, runs))
    .route("/", threadProjectRoutes(db))
    .route("/", branchRoutes(db, runs))
    .route("/", sessionRoutes(deps, runs))
    .route("/", roomRoutes(db, runs))
    .route(
      "/",
      muteRoutes(db, (id) => runs.signals.notify(id)),
    )
    .route("/", uiActionRoutes(db, runs))
    .route("/", workflowRoutes(db, deps.workflows))
    .route("/", agentTalkRoutes(db))
    .route("/", peopleRoutes(deps))
    .route("/", taskRoutes(deps))
    .route("/", agendaRoutes(db))
    .route("/", panelRoutes(deps))
    .route("/", eventRoutes(db))
    .route("/", memoryRoutes(db))
    .route("/", libraryRoutesOf(deps))
    .route("/", artifactRoutes(db, deps.artifactKey, dataDir, runs))
    .route("/", artifactCommentRoutes(db, runs))
    .route("/", artifactProblemRoutes(db, runs))
    .route("/", artifactEditRoutes(db))
    .route("/", agentChangeRoutes(db, vault, dataDir))
    .route("/", fileRoutes(db, dataDir))
    .route("/", questionRoutes(runs))
    .route("/", computerRoutes(db, deps.vault, deps.computers))
    .route("/", workspaceComputerRoutes(db, deps.vault, deps.computers))
    .route("/", computerRightRoutes(db, deps.vault, deps.computers))
    .route("/", runRoutes(db, runs))
    .route("/", monitoringRoutes(deps))
    .route("/", limitRoutes(db, usagePricing(deps)));
  mountProviders(routes, deps, deps.claude ?? claudeAccess);
  return mountOptional(routes, deps);
}
