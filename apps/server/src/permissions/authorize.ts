import type {
  AgentHeader,
  IdleReviewMode,
  SessionMode,
  ToolPermission,
} from "@felis/shared";
import type { Standing } from "../roles/agent-powers.ts";
import type { AgentAction } from "./actions.ts";
import { goalVerdict } from "./goal-verdict.ts";
import { type Requester, roleVerdict } from "./requester.ts";

export type { AgentAction } from "./actions.ts";

export type Verdict = "allow" | "deny" | "ask";

export type PermissionRequest = {
  actorMemberId: string;
  action: string;
  /** The member the action is about. */
  targetMemberId: string;
  /** The power zone of the acting agent, as its file says. */
  powers?:
    | Pick<
        AgentHeader,
        "computer" | "access" | "mcp" | "delegates" | "launchGoals"
      >
    | undefined;
  /** The server's tool an `mcp.call` is about. */
  mcp?: { server: string; tool: string; readOnly: boolean } | undefined;
  /** The provider a `task.delegate` hands the task to. */
  delegate?: string | undefined;
  /** For `goal.set`: the members the target answers to, from its boss upward. */
  chain?: string[] | undefined;
  /** For `agent.create`, `update` and `retire`: what the roles say (D-244). */
  standing?: Standing | undefined;
  /** For `role.give`: the roles allow it, rank and rights included (D-244). */
  mayGiveRole?: boolean | undefined;
  /** A human asked for a plan first: nothing may change yet (D-050). */
  planning?: boolean | undefined;
  /**
   * A human spoke last in the conversation, and not a workflow, a heartbeat or
   * another agent: what only a human's word may start (D-086).
   */
  humanAsked?: boolean | undefined;
  /**
   * For `agent.message`: whom the agent may reach by the org chart, or null
   * when it has no place there and is free (D-131).
   */
  reach?: readonly string[] | null | undefined;
  /** For `project.*`: what a human gave the agent on that project (D-141). */
  projectRight?: "none" | "read" | "edit" | undefined;
  /**
   * For `project.*` in a session: what its human let it do without asking,
   * instead of the agent's own access (D-176). Only a human sets it.
   */
  mode?: SessionMode | undefined;
  /**
   * For `goal.*`: the goal it is a part of was already launched, or the target
   * leads a group, so anyone may suggest it a goal.
   */
  goal?: { launched?: boolean; leads?: boolean } | undefined;
  /** For `session.resume`: active idle-review mode inside a hidden review thread. */
  idleReview?: { mode: IdleReviewMode; inReview: boolean } | undefined;
  /** For `owner.represent`: what its owner lets it do in that workspace (D-427). */
  represents?: "report" | "prepare" | "answer" | undefined;
  /** For `owner.accept`: the action it would say yes to, if its owner lets it. */
  accepts?: string | undefined;
  /** Who the agent works for; left out, the requester of the running turn. */
  requester?: Requester | undefined;
};

/** Actions that change nothing: always allowed on oneself. */
const harmless: readonly string[] = [
  "choices.ask",
  "profile.propose",
  "idle_review.propose",
  "agent.propose",
  "mcp.propose",
  "gateway.propose",
  "local_network.propose",
  "health.read",
  "project.propose",
  "ui.show",
  "place.show",
  "workspace.propose",
  "user.ask",
  "skill.read",
  "computer.read",
  "workflow.read",
  "workflow.propose",
  "event.read",
  "memory.read",
  "library.read",
  "card.read",
  "board.read",
  "owner.report",
  "room.read",
  "session.read",
  "artifact.read",
  "message.post",
  // Names, uses and sites of the logins, never a value (D-096).
  "secret.list",
  // Public pages only: private addresses are refused by the fetch (D-275).
  "web.search",
  "web.fetch",
] satisfies AgentAction[];

/** Actions that change the agent's computer. */
const changing: readonly string[] = [
  "computer.send",
  "computer.write",
  "computer.exec",
] satisfies AgentAction[];

/** State-changing actions refused while planning. */
const planningBlocked: readonly string[] = [
  "memory.write",
  "library.write",
  "library.delete",
  "card.write",
  "board.write",
  "room.write",
  "artifact.write",
  "skill.write",
  "self.edit",
  "event.create",
  "event.delete",
  "wakeup.schedule",
  "workflow.draft",
] satisfies AgentAction[];

/**
 * A tool of a server a human gave to the agent. The human's word on the tool
 * wins; otherwise a tool its server marks read-only runs, and the others follow
 * the agent's access. A plan only lets read-only tools run (D-050).
 */
/**
 * Tools no agent gets, whoever ticks them: running code inside the server's
 * process would read what it guards (the browser's sessions, other servers'
 * secrets), out of the agent's reach otherwise.
 */
const neverAllowedTools: readonly string[] = ["browser_run_code_unsafe"];

function mcpVerdict({ powers, mcp, planning }: PermissionRequest): Verdict {
  const grant = powers?.mcp?.find((entry) => entry.server === mcp?.server);
  if (!grant || !mcp) return "deny";
  if (neverAllowedTools.includes(mcp.tool)) return "deny";
  const chosen: ToolPermission | undefined = Object.hasOwn(
    grant.tools ?? {},
    mcp.tool,
  )
    ? grant.tools?.[mcp.tool]
    : undefined;
  if (chosen === "deny") return "deny";
  if (planning === true && !mcp.readOnly) return "deny";
  if (chosen) return chosen;
  if (mcp.readOnly) return "allow";
  return powers?.access === "ask" ? "ask" : "allow";
}

/**
 * Handing a task to a provider a human ticked, from the agent's computer. What
 * the sub-agent then does is authorized call by call, with the same powers.
 */
function delegateVerdict({
  powers,
  delegate,
  planning,
}: PermissionRequest): Verdict {
  if (powers?.computer !== true || planning === true) return "deny";
  const ticked = powers.delegates?.some((entry) => entry.provider === delegate);
  return ticked ? "allow" : "deny";
}

/** What each mode does with the three kinds of change; reading is always open. */
const modeVerdicts = {
  supervised: {
    "project.write": "ask",
    "project.exec": "ask",
    "project.push": "ask",
  },
  edits: {
    "project.write": "allow",
    "project.exec": "ask",
    "project.push": "ask",
  },
  auto: {
    "project.write": "allow",
    "project.exec": "allow",
    "project.push": "ask",
  },
  full: {
    "project.write": "allow",
    "project.exec": "allow",
    "project.push": "allow",
  },
} as const satisfies Record<SessionMode, Record<string, Verdict>>;

const changes = ["project.write", "project.exec", "project.push"] as const;

/**
 * A project a human opened to the agent: reading needs `read`, any change
 * (writing, a command, a branch, a push) needs `edit` and waits for a human
 * when the agent is set to "ask", or as the session's mode says. A plan only
 * reads, whatever the mode.
 */
function projectVerdict({
  action,
  projectRight,
  powers,
  planning,
  mode,
}: PermissionRequest): Verdict {
  if (projectRight !== "read" && projectRight !== "edit") return "deny";
  if (action === "project.read") return "allow";
  const change = changes.find((known) => known === action);
  if (change === undefined) return "deny";
  if (projectRight !== "edit" || planning === true) return "deny";
  if (mode !== undefined) return modeVerdicts[mode][change];
  return powers?.access === "ask" ? "ask" : "allow";
}

const acceptable = ["computer.write", "project.write"] as const;

const managing = ["agent.create", "agent.update", "agent.retire"];

/**
 * One agent changes another only as a role lets it (D-244): its team's chief,
 * as a human set; or whoever manages agents, on those below. Never itself, and
 * nobody once the team is locked.
 */
function managerVerdict(request: PermissionRequest): Verdict {
  const { standing, actorMemberId, targetMemberId, planning } = request;
  if (!standing || standing.locked || planning === true) return "deny";
  const itself = targetMemberId === actorMemberId;
  if (itself && request.action !== "agent.create") return "deny";
  if (standing.manages || standing.asChief === "alone") return "allow";
  return standing.asChief === "ask" ? "ask" : "deny";
}

const strictness = { allow: 0, ask: 1, deny: 2 } as const;

/**
 * The single permission check: every action of an agent goes through here.
 * What the agent may do, crossed with what the roles of whoever it works for
 * let it do for them: the stricter wins (D-297).
 */
export function authorize(request: PermissionRequest): Verdict {
  const agent = agentVerdict(request);
  const role = roleVerdict(request);
  return strictness[role] > strictness[agent] ? role : agent;
}

/**
 * What the agent itself may do. An agent acts only on itself. Its computer, if it has one, is open to it in
 * full access, or asks a human first when the agent is set to "ask". All the
 * rest is refused.
 */
function agentVerdict(request: PermissionRequest): Verdict {
  if (managing.includes(request.action)) return managerVerdict(request);
  if (request.action === "role.give") {
    const allowed = request.mayGiveRole === true && request.planning !== true;
    return allowed ? "allow" : "deny";
  }
  if (request.action.startsWith("goal.")) return goalVerdict(request);
  // Exchanges follow the org chart: its chief, its reports, its group (D-131).
  if (request.action === "agent.message") {
    const { reach, targetMemberId, actorMemberId, planning } = request;
    if (planning === true || targetMemberId === actorMemberId) return "deny";
    return !reach || reach.includes(targetMemberId) ? "allow" : "deny";
  }
  // Assigning a card to an agent follows the same reach; oneself is always open.
  if (request.action === "board.assign") {
    const { reach, targetMemberId, actorMemberId } = request;
    if (targetMemberId === actorMemberId) return "allow";
    return !reach || reach.includes(targetMemberId) ? "allow" : "deny";
  }
  if (request.actorMemberId !== request.targetMemberId) return "deny";
  // Only the agent's own message, on a human's word (D-086).
  if (request.action === "workflow.move") {
    return request.humanAsked === true && request.planning !== true
      ? "allow"
      : "deny";
  }
  const { action, powers } = request;
  // Proposing a project needs no right on one: it is harmless, below.
  if (action.startsWith("project.") && action !== "project.propose") {
    return projectVerdict(request);
  }
  const computerAction = action.startsWith("computer.");
  if (computerAction && powers?.computer !== true) return "deny";
  // Never granted by a mode: the person says yes at the Mac itself (D-198).
  if (action === "computer.host") {
    return request.planning === true ? "deny" : "allow";
  }
  if (action === "mcp.call") return mcpVerdict(request);
  // Resuming a thread alone: only from a review thread, in active mode (D-294).
  if (action === "session.resume") {
    const allowed =
      request.idleReview?.inReview === true &&
      request.idleReview.mode === "active" &&
      request.planning !== true;
    return allowed ? "allow" : "deny";
  }
  // Remembering, writing notes, the board or skills changes what agents read: not while planning.
  if (planningBlocked.includes(action)) {
    return request.planning === true ? "deny" : "allow";
  }
  // Speaking for its owner: alone, or once they read it, as they set (D-427).
  if (action === "owner.represent") {
    if (request.represents === "answer") return "allow";
    return request.represents === "prepare" ? "ask" : "deny";
  }
  // Only a file written: never a command, a push, a payment or a right (D-429).
  if (action === "owner.accept") {
    const small = acceptable.some((one) => one === request.accepts);
    return request.represents === "answer" && small ? "allow" : "deny";
  }
  if (action === "task.delegate") return delegateVerdict(request);
  // A mail leaves felis for good: someone reads it and says yes (D-303).
  if (action === "mail.send") return request.planning === true ? "deny" : "ask";
  if (harmless.includes(action)) return "allow";
  if (!changing.includes(action)) return "deny";
  if (request.planning === true) return "deny";
  return powers?.access === "ask" ? "ask" : "allow";
}
