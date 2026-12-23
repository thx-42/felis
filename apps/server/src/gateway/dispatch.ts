import type { Locale } from "@felis/shared";
import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { gatewayChat, toolCall } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { accountRequestReply, isAccountRequest } from "../people/claim.ts";
import { personName } from "../people/members.ts";
import { decideAndReply } from "./approval-reply.ts";
import { executeCommand, type GatewayCommandDeps } from "./commands.ts";
import {
  connectionAgentName,
  ensureGatewayChat,
  type GatewayChatRow,
  rememberInbound,
} from "./conversation.ts";
import { configureDiscord, groupAllowed } from "./group-policy.ts";
import { mentionsAsMembers } from "./mentions.ts";
import { resolveLinkedMember, tryConsumePairing } from "./pairing.ts";
import { parseApprovalReply, parseCommand } from "./parse-command.ts";
import { postAndRespond } from "./post-and-respond.ts";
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
  const files = { ...msg, bodyText: "" };
  const sender = { ...linked, userId: null };
  const postFiles = (target: GatewayChatRow): Promise<void> =>
    postAndRespond(deps, adapter, connection, target, sender, files, locale);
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
    if (!msg.files?.length) return;
    await postFiles(chat);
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
    if (msg.files?.length) {
      const current =
        deps.db
          .select()
          .from(gatewayChat)
          .where(eq(gatewayChat.id, chat.id))
          .get() ?? chat;
      await postFiles(current);
    }
    return;
  }
  await postAndRespond(deps, adapter, connection, chat, linked, msg, locale);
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
