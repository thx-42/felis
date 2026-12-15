import type { VapidKeys } from "@block65/webcrypto-web-push";
import {
  type PushSubscriptionInput,
  pushKeySchema,
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { pushSubscription } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { assertEgressAllowed, EgressError } from "../net/egress.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type PushContext = Context<SessionEnv>;

async function checkedEndpoint(endpoint: string): Promise<void> {
  try {
    await assertEgressAllowed(endpoint, { protocols: ["https:"] });
  } catch (error) {
    if (error instanceof EgressError) {
      throw new AppError(
        "PUSH_ENDPOINT_REFUSED",
        "common:errors.pushEndpointRefused",
        { cause: error },
      );
    }
    throw error;
  }
}

async function subscribe(
  db: Database,
  context: PushContext,
  input: PushSubscriptionInput,
) {
  await checkedEndpoint(input.endpoint);
  const userId = context.var.userId;
  db.insert(pushSubscription)
    .values({
      id: newId(),
      userId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      createdAt: new Date(),
    })
    .onConflictDoUpdate({
      target: pushSubscription.endpoint,
      set: {
        userId,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
      },
    })
    .run();
  return context.body(null, 204);
}

function unsubscribe(db: Database, context: PushContext, endpoint: string) {
  db.delete(pushSubscription)
    .where(
      and(
        eq(pushSubscription.userId, context.var.userId),
        eq(pushSubscription.endpoint, endpoint),
      ),
    )
    .run();
  return context.body(null, 204);
}

/** The browser's Web Push handshake: the key, then its subscriptions. */
export function pushRoutes(db: Database, vapid: VapidKeys) {
  return new Hono<SessionEnv>()
    .get("/push/key", (context) => {
      if (!vapid.publicKey) {
        throw new AppError("VAPID_KEY_MISSING", "common:errors.vapidKeyFailed");
      }
      return context.json(pushKeySchema.parse({ publicKey: vapid.publicKey }));
    })
    .post("/push/subscriptions", jsonBody(pushSubscriptionSchema), (context) =>
      subscribe(db, context, context.req.valid("json")),
    )
    .delete("/push/subscriptions", jsonBody(pushUnsubscribeSchema), (context) =>
      unsubscribe(db, context, context.req.valid("json").endpoint),
    );
}
