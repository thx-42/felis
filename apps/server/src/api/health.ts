import { healthReportSchema } from "@felis/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { healthReport } from "../health/report.ts";
import { hostDeviceId } from "../machines/host-device.ts";
import type { SessionEnv } from "./session.ts";

const workspaceParamsSchema = z.object({ workspaceId: z.uuid() });

/** The instance and workspace health, for those who can repair it (D-288). */
export function healthRoutes(db: Database, hostLinkFile?: string) {
  return new Hono<SessionEnv>().get(
    "/workspaces/:workspaceId/health",
    async (context) => {
      const params = workspaceParamsSchema.safeParse(context.req.param());
      if (!params.success) {
        throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
      }
      const report = healthReport(
        db,
        params.data.workspaceId,
        context.var.userId,
        Date.now(),
        await hostDeviceId(hostLinkFile),
      );
      return context.json(healthReportSchema.parse(report));
    },
  );
}
