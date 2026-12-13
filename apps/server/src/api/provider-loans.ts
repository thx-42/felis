import {
  lendProviderSchema,
  type Provider,
  providerSchema,
  updateLentProviderSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Database } from "../db/database.ts";
import { provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { ownerOf, type ProviderRow, sourceOf } from "../providers/account.ts";
import { lendAccount } from "../providers/lend.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** A provider as the app sees it; a lent one says whose it is. */
export function publicProvider(
  db: Database,
  readerId: string,
  row: ProviderRow,
): Provider {
  const owner = row.lentFromId ? ownerOf(db, sourceOf(db, row)) : undefined;
  return providerSchema.parse({
    id: row.id,
    preset: row.preset,
    name: row.name,
    baseUrl: row.baseUrl,
    apiKeyRef: row.apiKeyRef,
    ...(owner && {
      lent: {
        sourceId: row.lentFromId,
        ownerName: owner.name,
        mine: owner.id === readerId,
        ownerOnly: row.ownerOnly,
      },
    }),
  });
}

/** Lending one's own account to a workspace, and who it then serves. */
export function lentRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .post(
      "/workspaces/:ws/providers/lend",
      jsonBody(lendProviderSchema),
      (context) => {
        const workspaceId = context.req.param("ws");
        const { userId } = context.var;
        requireMember(db, userId, workspaceId);
        const input = context.req.valid("json");
        const row = lendAccount(db, userId, workspaceId, input);
        return context.json(publicProvider(db, userId, row), 201);
      },
    )
    .patch(
      "/workspaces/:ws/providers/:id",
      jsonBody(updateLentProviderSchema),
      (context) => {
        const workspaceId = context.req.param("ws");
        const { userId } = context.var;
        requireMember(db, userId, workspaceId);
        const row = db
          .select()
          .from(provider)
          .where(
            and(
              eq(provider.id, context.req.param("id")),
              eq(provider.workspaceId, workspaceId),
            ),
          )
          .get();
        // Only its owner decides who an account serves.
        if (!row?.lentFromId || !publicProvider(db, userId, row).lent?.mine) {
          throw new AppError("NOT_FOUND", "api:errors.providerNotFound");
        }
        const { ownerOnly } = context.req.valid("json");
        db.update(provider)
          .set({ ownerOnly })
          .where(eq(provider.id, row.id))
          .run();
        return context.json(publicProvider(db, userId, { ...row, ownerOnly }));
      },
    );
}
