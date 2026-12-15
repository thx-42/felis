import { buildPushPayload, type VapidKeys } from "@block65/webcrypto-web-push";
import { and, eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { pushSubscription } from "../db/schema.ts";
import { type AddressLookup, assertEgressAllowed } from "../net/egress.ts";
import { choiceOf } from "../presence/presence.ts";

export type PushNotice = {
  title: string;
  body: string;
  url: string;
  tag?: string;
  /** The call a human must answer, with the labels of the two buttons (D-183). */
  approval?: { toolCallId: string; allow: string; deny: string };
};

type SubscriptionRow = typeof pushSubscription.$inferSelect;

const deliveryTimeoutMs = 15_000;

/** The sanitized topic (base64url, 32 characters at most) for a notice. */
function pushTopic(tag: string | undefined): string | undefined {
  if (!tag) return undefined;
  const topic = tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  return topic.length > 0 ? topic : undefined;
}

/** The endpoint's origin only: its path is a capability secret. */
function endpointOrigin(endpoint: string): string {
  try {
    return new URL(endpoint).origin;
  } catch {
    return "unknown";
  }
}

export function createPusher(deps: {
  db: Database;
  vapid: VapidKeys;
  logger: Pick<Logger, "warn">;
  fetch?: typeof fetch;
  lookup?: AddressLookup;
}) {
  const send = deps.fetch ?? globalThis.fetch;

  async function deliver(row: SubscriptionRow, notice: PushNotice) {
    const origin = endpointOrigin(row.endpoint);
    try {
      await assertEgressAllowed(row.endpoint, {
        protocols: ["https:"],
        ...(deps.lookup === undefined ? {} : { lookup: deps.lookup }),
      });
      const topic = pushTopic(notice.tag);
      const payload = await buildPushPayload(
        {
          data: notice,
          options: {
            ttl: 3600,
            urgency: "normal",
            ...(topic === undefined ? {} : { topic }),
          },
        },
        {
          endpoint: row.endpoint,
          expirationTime: null,
          keys: { p256dh: row.p256dh, auth: row.auth },
        },
        deps.vapid,
      );
      const response = await send(row.endpoint, {
        ...payload,
        signal: AbortSignal.timeout(deliveryTimeoutMs),
      });
      if (response.status === 404 || response.status === 410) {
        deps.db
          .delete(pushSubscription)
          .where(
            and(
              eq(pushSubscription.id, row.id),
              eq(pushSubscription.endpoint, row.endpoint),
            ),
          )
          .run();
        return;
      }
      if (!response.ok) {
        deps.logger.warn(
          { endpoint: origin, status: response.status },
          "Push service rejected a notification",
        );
      }
    } catch (error) {
      deps.logger.warn(
        { endpoint: origin, err: error },
        "Push notification failed",
      );
    }
  }

  return {
    /** Sends to every subscription of the user; a gone one is deleted. */
    async notifyUser(userId: string, notice: PushNotice): Promise<void> {
      // "Do not disturb" silences every notification.
      if (choiceOf(deps.db, userId) === "dnd") return;
      try {
        const rows = deps.db
          .select()
          .from(pushSubscription)
          .where(eq(pushSubscription.userId, userId))
          .all();
        await Promise.all(rows.map((row) => deliver(row, notice)));
      } catch (error) {
        deps.logger.warn(
          { userId, err: error },
          "Push notification batch failed",
        );
      }
    },
  };
}
