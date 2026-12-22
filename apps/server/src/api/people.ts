import {
  addPersonSchema,
  connectCardSchema,
  memberClaimedSchema,
  memberClaimPreviewSchema,
  memberClaimSchema,
  personCodeSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { connectCard } from "../people/card-connect.ts";
import { claimMember, previewClaim } from "../people/claim.ts";
import { addPerson, newPersonCode } from "../people/members.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

function param(context: Context<SessionEnv>, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

/**
 * People without a felis account (D-296): added with a code they send from a
 * messaging app, and made an account later with a code the agent gives them.
 */
export function peopleMemberRoutes(db: Database) {
  const asker = (context: Context<SessionEnv>) => ({
    db,
    userId: context.var.userId,
    workspaceId: param(context, "ws"),
  });
  return new Hono<SessionEnv>()
    .post("/workspaces/:ws/people", jsonBody(addPersonSchema), (context) =>
      context.json(
        personCodeSchema.parse(
          addPerson(asker(context), context.req.valid("json")),
        ),
        201,
      ),
    )
    .post("/workspaces/:ws/people/:memberId/code", (context) =>
      context.json(
        personCodeSchema.parse(
          newPersonCode(asker(context), param(context, "memberId")),
        ),
      ),
    )
    .post(
      "/workspaces/:ws/people-cards/:cardId/connect",
      jsonBody(connectCardSchema),
      (context) =>
        context.json(
          personCodeSchema.parse(
            connectCard(
              asker(context),
              param(context, "cardId"),
              context.req.valid("json").roleId,
            ),
          ),
        ),
    )
    .post("/member-claims/preview", jsonBody(memberClaimSchema), (context) =>
      context.json(
        memberClaimPreviewSchema.parse(
          previewClaim(db, context.var.userId, context.req.valid("json").code),
        ),
      ),
    )
    .post("/member-claims", jsonBody(memberClaimSchema), (context) => {
      const { workspaceId } = claimMember(
        db,
        context.var.userId,
        context.req.valid("json").code,
      );
      return context.json(memberClaimedSchema.parse({ workspaceId }));
    });
}
