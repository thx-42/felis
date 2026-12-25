import {
  type CodeSettings,
  codeSettingsSchema,
  type SessionResponder,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { provider, workspaceCode } from "../db/schema.ts";
import { AppError } from "../errors.ts";

/** What a space decided for its code conversations; today's behavior until it did. */
export function codeSettingsOf(
  db: Database,
  workspaceId: string,
): CodeSettings {
  const row = db
    .select({ settings: workspaceCode.settings })
    .from(workspaceCode)
    .where(eq(workspaceCode.workspaceId, workspaceId))
    .get();
  return codeSettingsSchema.parse(row?.settings ?? {});
}

export function saveCodeSettings(
  db: Database,
  workspaceId: string,
  settings: CodeSettings,
): void {
  db.insert(workspaceCode)
    .values({ workspaceId, settings })
    .onConflictDoUpdate({
      target: workspaceCode.workspaceId,
      set: { settings },
    })
    .run();
}

/** A bare model must be one of the space's connected providers. */
export function requireDefaultResponder(
  db: Database,
  workspaceId: string,
  responder: SessionResponder | null,
): void {
  if (responder?.kind !== "model") return;
  const found = db
    .select({ id: provider.id })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        eq(provider.name, responder.provider),
      ),
    )
    .get();
  if (found === undefined) {
    throw new AppError(
      "SESSION_PROVIDER_UNKNOWN",
      "projects:errors.sessionProviderUnknown",
      { params: { name: responder.provider } },
    );
  }
}

/** The saved default model, while its provider still exists; else the agent. */
export function availableDefaultResponder(
  db: Database,
  workspaceId: string,
  responder: SessionResponder | null,
): SessionResponder | undefined {
  if (responder?.kind !== "model") return undefined;
  const found = db
    .select({ id: provider.id })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        eq(provider.name, responder.provider),
      ),
    )
    .get();
  return found === undefined ? undefined : responder;
}
