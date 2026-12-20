import type { Locale } from "@felis/shared";
import type { gatewayChat } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import type { GatewayDispatchDeps } from "./dispatch.ts";
import { sendToChat } from "./send.ts";
import type { GatewayAdapter } from "./types.ts";

type ChatRow = typeof gatewayChat.$inferSelect;

/** Decides an ask from a chat, and says there what came of it. */
export async function decideAndReply(
  deps: GatewayDispatchDeps,
  adapter: GatewayAdapter,
  chat: ChatRow,
  userId: string,
  toolCallId: string,
  allow: boolean,
  locale: Locale,
): Promise<void> {
  let counted: { yes: number; of: number } | undefined;
  try {
    counted = await deps.runs.decide({
      userId,
      toolCallId,
      decision: { decision: allow ? "allow" : "deny" },
    });
  } catch (error) {
    // Not theirs to decide (a role's ask, D-298): say why.
    if (!(error instanceof AppError)) throw error;
    await sendToChat(adapter, chat, error.messageIn(locale));
    return;
  }
  const body = counted
    ? translate(locale, "gateway:approval.counted", counted)
    : translate(
        locale,
        allow
          ? "gateway:approval.decidedAllow"
          : "gateway:approval.decidedDeny",
      );
  await sendToChat(adapter, chat, body);
}
