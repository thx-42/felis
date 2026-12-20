import type { Locale } from "@felis/shared";
import { and, desc, eq } from "drizzle-orm";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { gatewayChat, toolCall } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { accountRequestReply, isAccountRequest } from "../people/claim.ts";
import { personName } from "../people/members.ts";
import { executeCommand, type GatewayCommandDeps } from "./commands.ts";
import {
  connectionAgentName,
  ensureGatewayChat,
  rememberInbound,
  syncRespondingAgent,
} from "./conversation.ts";
import { configureDiscord, groupAllowed } from "./group-policy.ts";
import { mentionsAsMembers } from "./mentions.ts";
import { resolveLinkedMember, tryConsumePairing } from "./pairing.ts";
import { parseApprovalReply, parseCommand } from "./parse-command.ts";
import type { ProgressState } from "./progress.ts";
import { sendTo, sendToChat } from "./send.ts";
import type {
  GatewayAdapter,
  GatewayApprovalAction,
  GatewayConnectionRow,
  GatewayInboundMessage,
} from "./types.ts";
import { hintStranger } from "./unknown-hint.ts";

export { notifyMember } from "./notify.ts";
export { onTurn } from "./turn.ts";

export type GatewayDispatchDeps = GatewayCommandDeps & {
  origin: string;
  dataDir: string;
  adapterFor(connectionId: string): GatewayAdapter | undefined;
  progress: ProgressState;
};

type ChatRow = typeof gatewayChat.$inferSelect;
type Linked = { memberId: string; userId: string | null };

async function pairingStep(
  deps: GatewayDispatchDeps,
  connection: GatewayConnectionRow,
  adapter: GatewayAdapter,
  msg: GatewayInboundMessage,
  locale: Locale,
): Promise<boolean> {
  if (msg.isGroup === true) return false;
  const result = tryConsumePairing(
    deps.db,
    connection.id,
    msg.externalUserId,
    msg.externalLabel ?? "",
    msg.bodyText,
  );
  if (result.status === "none") return false;
  if (result.status === "expired") {
    await sendTo(
      adapter,
      msg,
      translate(locale, "gateway:errors.pairingExpired"),
    );
    return true;
  }
  ensureGatewayChat(deps.db, connection, result, msg, locale);
  const person = personName(deps.db, result.memberId);
  const name = connectionAgentName(deps.db, connection);
  await sendTo(
    adapter,
    msg,
    person === undefined
      ? translate(locale, "gateway:pairing.confirmed", { name })
      : translate(locale, "gateway:people.welcome", { name: person }),
  );
  return true;
}

function resolveAccess(
  db: Database,
  connection: GatewayConnectionRow,
  msg: GatewayInboundMessage,
): Linked | undefined {
  const linked = resolveLinkedMember(db, connection.id, msg.externalUserId);
  if (!linked) return undefined;
  if (connection.ownerMemberId === null) return linked;
  return linked.memberId === connection.ownerMemberId ? linked : undefined;
}

function pendingAsk(db: Database, threadId: string) {
  return db
    .select()
    .from(toolCall)
    .where(
      and(
        eq(toolCall.threadId, threadId),
        eq(toolCall.status, "pending"),
        eq(toolCall.verdict, "ask"),
      ),
    )
    .orderBy(desc(toolCall.id))
    .get();
}

async function decideAndReply(
  deps: GatewayDispatchDeps,
  adapter: GatewayAdapter,
  chat: ChatRow,
  userId: string,
  toolCallId: string,
  allow: boolean,
  locale: Locale,
): Promise<void> {
  try {
    await deps.runs.decide({
      userId,
      toolCallId,
      decision: { decision: allow ? "allow" : "deny" },
    });
  } catch (error) {
    // Not theirs to decide (a role's yes is the owner's, D-297): say why.
    if (!(error instanceof AppError)) throw error;
    await sendToChat(adapter, chat, error.messageIn(locale));
    return;
  }
  const body = translate(
    locale,
    allow ? "gateway:approval.decidedAllow" : "gateway:approval.decidedDeny",
  );
  await sendToChat(adapter, chat, body);
}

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

async function postAndRespond(
  deps: GatewayDispatchDeps,
  adapter: GatewayAdapter,
  connection: GatewayConnectionRow,
  chat: ChatRow,
  linked: Linked,
  msg: GatewayInboundMessage,
): Promise<void> {
  const answering = chat.overrideAgentMemberId ?? connection.agentMemberId;
  if (!answering) return;
  syncRespondingAgent(deps.db, chat, answering);
  const posted = postMessage(deps.db, {
    threadId: chat.threadId,
    authorMemberId: linked.memberId,
    bodyMd: msg.bodyText,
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

export async function handleInbound(
  deps: GatewayDispatchDeps,
  connection: GatewayConnectionRow,
  adapter: GatewayAdapter,
  raw: GatewayInboundMessage,
): Promise<void> {
  if (connection.paused) return;
  const locale = workspaceLocale(deps.db, connection.workspaceId);
  if (await pairingStep(deps, connection, adapter, raw, locale)) return;
  const linked = resolveAccess(deps.db, connection, raw);
  if (!linked) return hintStranger(deps.db, connection, adapter, raw, locale);
  const msg = {
    ...raw,
    bodyText: mentionsAsMembers(
      deps.db,
      connection,
      { text: raw.bodyText, botExternalId: raw.botExternalId },
      locale,
    ),
  };
  if (msg.isGroup !== true && isAccountRequest(msg.bodyText)) {
    await sendTo(adapter, msg, accountRequestReply(deps.db, linked, locale));
    return;
  }
  const reply = configureDiscord(deps.db, connection, msg, linked, locale);
  if (reply) return sendTo(adapter, msg, reply);
  if (!groupAllowed(connection, msg)) return;
  const chat = ensureGatewayChat(deps.db, connection, linked, msg, locale);
  if (!chat) return;
  rememberInbound(deps.db, chat, msg, new Date());
  const pending = pendingAsk(deps.db, chat.threadId);
  const verdict = parseApprovalReply(msg.bodyText);
  if (pending && verdict !== undefined && linked.userId !== null) {
    await decideAndReply(
      deps,
      adapter,
      chat,
      linked.userId,
      pending.id,
      verdict,
      locale,
    );
    return;
  }
  const command = parseCommand(msg.bodyText);
  if (command) {
    const reply = await executeCommand(deps, {
      connection,
      chat,
      locale,
      memberId: linked.memberId,
      userId: linked.userId,
      command,
    });
    await sendToChat(adapter, chat, reply);
    return;
  }
  await postAndRespond(deps, adapter, connection, chat, linked, msg);
}

export async function handleApprovalAction(
  deps: GatewayDispatchDeps,
  connection: GatewayConnectionRow,
  adapter: GatewayAdapter,
  action: GatewayApprovalAction,
): Promise<void> {
  if (connection.paused) return;
  const linked = resolveLinkedMember(
    deps.db,
    connection.id,
    action.externalUserId,
  );
  if (!linked?.userId) return;
  if (
    connection.ownerMemberId !== null &&
    linked.memberId !== connection.ownerMemberId
  ) {
    return;
  }
  const chat = deps.db
    .select()
    .from(gatewayChat)
    .where(
      and(
        eq(gatewayChat.connectionId, connection.id),
        eq(gatewayChat.externalChatId, action.externalChatId),
        eq(gatewayChat.externalThreadId, action.externalThreadId ?? ""),
      ),
    )
    .get();
  if (!chat) return;
  const pending = deps.db
    .select({ id: toolCall.id })
    .from(toolCall)
    .where(
      and(
        eq(toolCall.id, action.toolCallId),
        eq(toolCall.threadId, chat.threadId),
        eq(toolCall.status, "pending"),
        eq(toolCall.verdict, "ask"),
      ),
    )
    .get();
  if (!pending) return;
  const locale = workspaceLocale(deps.db, connection.workspaceId);
  await decideAndReply(
    deps,
    adapter,
    chat,
    linked.userId,
    pending.id,
    action.allow,
    locale,
  );
}
