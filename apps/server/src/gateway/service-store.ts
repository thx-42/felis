import { inviteGuest, revokeGuest } from "./guests.ts";
import {
  createPairingCode,
  resolveLinkedMember,
  tryConsumePairing,
} from "./pairing.ts";
import type { GatewayRuntime, RuntimeDeps } from "./runtime.ts";
import {
  createConnection,
  deleteConnection,
  getOverview,
  setPreference,
  unlinkMember,
  updateConnection,
} from "./store.ts";
import type { GatewayService } from "./types.ts";

type StoreApi = Pick<
  GatewayService,
  | "getOverview"
  | "createConnection"
  | "updateConnection"
  | "deleteConnection"
  | "unlinkMember"
  | "setPreference"
  | "inviteGuest"
  | "revokeGuest"
  | "createPairingCode"
  | "tryConsumePairing"
  | "resolveLinkedMember"
>;

export function storeApi(deps: RuntimeDeps, runtime: GatewayRuntime): StoreApi {
  const { db, vault } = deps;
  return {
    getOverview(workspaceId, userId, onlineMachines) {
      return getOverview(db, workspaceId, userId, onlineMachines);
    },
    createConnection(workspaceId, userId, input) {
      return createConnection(db, vault, workspaceId, userId, input);
    },
    updateConnection(workspaceId, userId, connectionId, input) {
      const updated = updateConnection(
        db,
        vault,
        workspaceId,
        userId,
        connectionId,
        input,
      );
      if (updated.paused) {
        void runtime.stopConnection(connectionId).catch((error) => {
          deps.logger.warn(
            { err: error, connectionId },
            "Gateway pause stop failed",
          );
        });
      }
      return updated;
    },
    async deleteConnection(workspaceId, userId, connectionId) {
      deleteConnection(db, vault, workspaceId, userId, connectionId);
      await runtime.stopConnection(connectionId);
    },
    unlinkMember(workspaceId, userId, connectionId, targetMemberId) {
      unlinkMember(db, workspaceId, userId, connectionId, targetMemberId);
    },
    setPreference(workspaceId, userId, connectionId) {
      setPreference(db, workspaceId, userId, connectionId);
    },
    inviteGuest: (...args) => inviteGuest(db, ...args),
    revokeGuest: (...args) => revokeGuest(db, ...args),
    createPairingCode(workspaceId, userId, connectionId) {
      return createPairingCode(db, workspaceId, userId, connectionId);
    },
    tryConsumePairing(connectionId, externalUserId, externalLabel, text) {
      return tryConsumePairing(
        db,
        connectionId,
        externalUserId,
        externalLabel,
        text,
      );
    },
    resolveLinkedMember(connectionId, externalUserId) {
      return resolveLinkedMember(db, connectionId, externalUserId);
    },
  };
}
