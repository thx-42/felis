import { applyGatewayCardSchema, gatewayCardSchema } from "@felis/shared";
import { Hono } from "hono";
import {
  acceptGatewayCard,
  type GatewayCardDeps,
} from "../gateway/card-flow.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** The messaging apps agents offer to answer from, as a human accepts them. */
export function gatewayCardRoutes(deps: GatewayCardDeps) {
  return new Hono<SessionEnv>().post(
    "/messages/:id/gateway-card",
    jsonBody(applyGatewayCardSchema),
    async (context) => {
      const card = await acceptGatewayCard(deps, {
        userId: context.var.userId,
        messageId: context.req.param("id"),
        ...context.req.valid("json"),
      });
      return context.json(gatewayCardSchema.parse(card), 201);
    },
  );
}
