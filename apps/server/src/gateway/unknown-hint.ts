import type { Locale } from "@felis/shared";
import type { Database } from "../db/database.ts";
import { translate } from "../i18n/i18n.ts";
import { connectionAgentName } from "./conversation.ts";
import { sendTo } from "./send.ts";
import type {
  GatewayAdapter,
  GatewayConnectionRow,
  GatewayInboundMessage,
} from "./types.ts";

const hintEveryMs = 60 * 60_000;
const maxRemembered = 1000;
const lastHint = new Map<string, number>();

/**
 * Whether to tell a stranger, in private, how to link their account: at most
 * once an hour each, so a flood of messages gets one answer.
 */
function shouldHintStranger(
  connectionId: string,
  externalUserId: string,
  now: number,
): boolean {
  const key = `${connectionId}\u0000${externalUserId}`;
  const last = lastHint.get(key);
  if (last !== undefined && now - last < hintEveryMs) return false;
  if (lastHint.size >= maxRemembered) {
    for (const [old, at] of lastHint) {
      if (now - at >= hintEveryMs) lastHint.delete(old);
    }
    if (lastHint.size >= maxRemembered) return false;
  }
  lastHint.set(key, now);
  return true;
}

/** Someone not linked yet, in private: how to link, now and then. */
export async function hintStranger(
  db: Database,
  connection: GatewayConnectionRow,
  adapter: GatewayAdapter,
  msg: GatewayInboundMessage,
  locale: Locale,
): Promise<void> {
  if (
    msg.isGroup === true ||
    !shouldHintStranger(connection.id, msg.externalUserId, Date.now())
  ) {
    return;
  }
  const name = connectionAgentName(db, connection);
  await sendTo(
    adapter,
    msg,
    translate(locale, "gateway:pairing.howToLink", { name }),
  );
}
