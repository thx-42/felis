import type { Locale } from "@felis/shared";
import { noMentions } from "../chat/mentions.ts";
import { postMessage } from "../chat/post-message.ts";
import { translate } from "../i18n/i18n.ts";
import { type GatewayChatRow, syncRespondingAgent } from "./conversation.ts";
import type { GatewayDispatchDeps } from "./dispatch.ts";
import { reportLostFiles, storeInboundFiles } from "./inbound-files.ts";
import { writesInChat } from "./may-write.ts";
import { sendToChat } from "./send.ts";
import type {
  GatewayAdapter,
  GatewayConnectionRow,
  GatewayInboundMessage,
} from "./types.ts";

async function sendTyping(
  deps: GatewayDispatchDeps,
  adapter: GatewayAdapter,
  msg: GatewayInboundMessage,
): Promise<void> {
  try {
    await adapter.sendTyping?.({
      externalChatId: msg.externalChatId,
      externalThreadId: msg.externalThreadId ?? "",
    });
  } catch (error) {
    deps.logger.warn(
      { err: error, chatId: msg.externalChatId },
      "Gateway typing indicator failed",
    );
  }
}

/** Writes the message in felis, then the agent answers it. */
export async function postAndRespond(
  deps: GatewayDispatchDeps,
  adapter: GatewayAdapter,
  connection: GatewayConnectionRow,
  chat: GatewayChatRow,
  linked: { memberId: string; userId: string | null },
  msg: GatewayInboundMessage,
  locale: Locale,
): Promise<void> {
  const answering = chat.overrideAgentMemberId ?? connection.agentMemberId;
  if (!answering) return;
  if (!writesInChat(deps.db, chat, linked.memberId)) {
    const text = translate(locale, "chat:errors.roomReadOnly");
    await sendToChat(adapter, chat, text);
    return;
  }
  syncRespondingAgent(deps.db, chat, answering);
  const { ids: files, lost } = await storeInboundFiles(
    deps,
    {
      memberId: linked.memberId,
      workspaceId: connection.workspaceId,
      threadId: chat.threadId,
    },
    msg.files ?? [],
  );
  await reportLostFiles(deps, adapter, msg, lost, locale);
  if (msg.bodyText.trim() === "" && files.length === 0) return;
  const posted = postMessage(deps.db, {
    threadId: chat.threadId,
    authorMemberId: linked.memberId,
    bodyMd: msg.bodyText,
    mentions: { ...noMentions, files },
  });
  deps.runs.signals.notify(connection.workspaceId);
  await sendTyping(deps, adapter, msg);
  // A person without an account starts a run like anyone; answering a
  // waiting one, or deciding, needs an account until approvals are routed.
  deps.runs.respond(
    chat.threadId,
    linked.userId === null
      ? undefined
      : { messageId: posted.id, bodyMd: posted.bodyMd, userId: linked.userId },
    [answering],
  );
}
