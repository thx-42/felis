import type { Logger } from "pino";
import type { RunProgressEvent, RunProgressJob } from "../runs/progress.ts";
import { registerDefaultAdapters } from "./adapters/index.ts";
import type { RuntimeDeps } from "./runtime-base.ts";
import { createGatewayService } from "./service.ts";

import type {
  GatewayMemberNotice,
  GatewayService,
  GatewayTurnJob,
} from "./types.ts";

export type GatewayStartDeps = RuntimeDeps;

export type StartedGateway = {
  gateway: GatewayService;
  start(): Promise<void>;
  stop(): Promise<void>;
};

export function startGateway(deps: GatewayStartDeps): StartedGateway {
  const gateway = createGatewayService(deps);
  registerDefaultAdapters(gateway, deps.db);
  return {
    gateway,
    start: () => gateway.startAll(),
    stop: () => gateway.stopAll(),
  };
}

export type NoticeSink = {
  onTurn(job: GatewayTurnJob, status: "done" | "waiting"): void;
};

/** Late binding between the notices, the run service and the Gateway. */
export function createGatewayHooks(logger?: Logger) {
  let gateway: GatewayService | undefined;
  return {
    sendFile(...args: Parameters<GatewayService["sendFile"]>) {
      if (!gateway) throw new Error("Gateway not started");
      return gateway.sendFile(...args);
    },
    attach(started: StartedGateway): void {
      gateway = started.gateway;
    },
    onNotice(
      workspaceId: string,
      userId: string,
      notice: GatewayMemberNotice,
    ): void {
      void gateway?.notifyMember(workspaceId, userId, notice).catch((error) => {
        logger?.warn({ err: error, workspaceId }, "Gateway notice failed");
      });
    },
    onTurn(notices: NoticeSink) {
      return (job: GatewayTurnJob, status: "done" | "waiting"): void => {
        notices.onTurn(job, status);
        void gateway?.onTurn(job, status).catch((error) => {
          logger?.warn(
            { err: error, runId: job.runId, threadId: job.threadId },
            "Gateway turn delivery failed",
          );
        });
      };
    },
    onProgress() {
      return (job: RunProgressJob, event: RunProgressEvent): void => {
        void gateway?.onProgress(job, event).catch((error) => {
          logger?.warn(
            { err: error, runId: job.runId, threadId: job.threadId },
            "Gateway progress delivery failed",
          );
        });
      };
    },
  };
}
