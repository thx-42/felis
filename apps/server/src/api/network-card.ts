import {
  applyLocalNetworkCardSchema,
  localNetworkCardSchema,
} from "@felis/shared";
import { Hono } from "hono";
import {
  acceptNetworkCard,
  type NetworkCardDeps,
} from "../computers/network-card.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** The local network an agent asks for, as a human allows it (D-396). */
export function networkCardRoutes(deps: NetworkCardDeps) {
  return new Hono<SessionEnv>().post(
    "/messages/:id/network-card",
    jsonBody(applyLocalNetworkCardSchema),
    async (context) => {
      const card = await acceptNetworkCard(deps, {
        userId: context.var.userId,
        messageId: context.req.param("id"),
        ...context.req.valid("json"),
      });
      return context.json(localNetworkCardSchema.parse(card), 201);
    },
  );
}
