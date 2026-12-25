import type { RunServiceDeps } from "../runs/job.ts";
import type { RunService } from "../runs/service.ts";
import { runAgentNode } from "./nodes/agent-node.ts";
import { runCalendarEventNode } from "./nodes/calendar-event-node.ts";
import { runBashNode, runReadFileNode } from "./nodes/computer-nodes.ts";
import { runHttpNode } from "./nodes/http-node.ts";
import { runIf } from "./nodes/if-node.ts";
import { runMessageNode } from "./nodes/message-node.ts";
import { runQuarantineNode } from "./nodes/quarantine-node.ts";
import { runWaitNode } from "./nodes/wait-node.ts";
import type { NodeHandlers } from "./workflow-run.ts";

export type HandlerDeps = Pick<
  RunServiceDeps,
  | "db"
  | "vault"
  | "registry"
  | "modelFactory"
  | "dataDir"
  | "codex"
  | "computers"
> & {
  runs: Pick<RunService, "work" | "cancel" | "signals">;
  /** An agent posted where a human reads it: a notification may follow. */
  onPosted?: ((threadId: string, agentMemberId: string) => void) | undefined;
  /** Test seams of the HTTP node; never set in production. */
  http?: { fetch?: typeof fetch; allowPrivateHosts?: boolean } | undefined;
};

/** What runs each kind of node; triggers have none, they fired already. */
export function workflowHandlers(deps: HandlerDeps): NodeHandlers {
  const { db, runs, http } = deps;
  const httpDeps = {
    resolveSecret: deps.vault.resolve,
    mask: deps.registry.mask,
    ...(http?.fetch === undefined ? {} : { fetch: http.fetch }),
    ...(http?.allowPrivateHosts === undefined
      ? {}
      : { allowPrivateHosts: http.allowPrivateHosts }),
  };
  return {
    bash: (run) => runBashNode(deps, run),
    read_file: (run) => runReadFileNode(deps, run),
    http: (run) => runHttpNode(httpDeps, run),
    if: (run) => runIf(deps, run),
    wait: (run) => runWaitNode({ db }, run),
    agent: (run) => runAgentNode({ db, runs }, run),
    quarantine: (run) => runQuarantineNode(deps, run),
    calendar_event: (run) => runCalendarEventNode(deps, run),
    message: (run) =>
      runMessageNode(
        { db, notify: runs.signals.notify, onPosted: deps.onPosted },
        run,
      ),
  };
}
