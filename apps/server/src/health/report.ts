import {
  type HealthItem,
  type HealthReport,
  healthReportSchema,
} from "@felis/shared";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { isWorkspaceManager } from "../gateway/store-overview.ts";
import { isInstanceAdmin } from "../machines/admin.ts";
import {
  gatewayItems,
  instanceItems,
  providerItems,
  sensorItems,
  toolItems,
} from "./sources.ts";

/** The health of the instance and workspace, computed from what is stored now. */
export function healthReport(
  db: Database,
  workspaceId: string,
  userId: string,
  now: number = Date.now(),
  /** On the Mac app, the Mac felis runs on (D-289). */
  hostDeviceId: string | null = null,
): HealthReport {
  const workspaceManager = isWorkspaceManager(db, workspaceId, userId);
  const instanceAdmin = isInstanceAdmin(db, userId);
  if (!workspaceManager && !instanceAdmin) {
    throw new AppError("FORBIDDEN", "api:errors.roleRightMissing");
  }
  const items: HealthItem[] = [];
  if (instanceAdmin) items.push(...instanceItems(db, hostDeviceId, now));
  if (workspaceManager) {
    items.push(
      ...providerItems(db, workspaceId, now),
      ...gatewayItems(db, workspaceId, now),
      ...sensorItems(db, workspaceId),
      ...toolItems(db, workspaceId),
    );
  }
  return healthReportSchema.parse({ checkedAt: now, items });
}
