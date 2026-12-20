import {
  handleApprovalAction as runApprovalAction,
  handleInbound as runInbound,
  notifyMember as runNotifyMember,
  onTurn as runOnTurn,
} from "./dispatch.ts";
import { deliverFile } from "./files.ts";
import { deliverProgress } from "./progress.ts";
import type { GatewayRuntime } from "./runtime.ts";
import { requireConnection } from "./runtime-base.ts";
import type { GatewayService } from "./types.ts";

type DispatchApi = Pick<
  GatewayService,
  | "sendFile"
  | "handleInbound"
  | "handleApprovalAction"
  | "onTurn"
  | "onProgress"
  | "notifyMember"
>;

export function dispatchApi(runtime: GatewayRuntime): DispatchApi {
  const { db } = runtime.dispatchDeps;
  return {
    sendFile(job, file) {
      return deliverFile(runtime.dispatchDeps, job, file);
    },
    async handleInbound(connectionId, message) {
      const connection = requireConnection(db, connectionId);
      const adapter = runtime.adapters.get(connectionId);
      if (!adapter) return;
      await runInbound(runtime.dispatchDeps, connection, adapter, message);
    },
    async handleApprovalAction(connectionId, action) {
      const connection = requireConnection(db, connectionId);
      const adapter = runtime.adapters.get(connectionId);
      if (!adapter) return;
      await runApprovalAction(
        runtime.dispatchDeps,
        connection,
        adapter,
        action,
      );
    },
    onTurn(job, status) {
      return runOnTurn(runtime.dispatchDeps, job, status);
    },
    async onProgress(job, event) {
      try {
        await deliverProgress(runtime.dispatchDeps, job, event);
      } catch (error) {
        runtime.dispatchDeps.logger.warn(
          { err: error, runId: job.runId, threadId: job.threadId },
          "Gateway progress delivery failed",
        );
      }
    },
    notifyMember(workspaceId, userId, notice) {
      return runNotifyMember(runtime.dispatchDeps, workspaceId, userId, notice);
    },
  };
}
