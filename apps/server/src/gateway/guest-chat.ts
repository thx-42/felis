import type { Locale } from "@felis/shared";
import type { ModelMessage } from "ai";
import { translate } from "../i18n/i18n.ts";
import { guestReply } from "./guest-model.ts";
import { acceptGuest, guestOf } from "./guests.ts";
import { isPausedOrGone, type RuntimeDeps } from "./runtime-base.ts";
import { sendTo } from "./send.ts";
import type {
  GatewayAdapter,
  GatewayConnectionRow,
  GatewayInboundMessage,
} from "./types.ts";

type Chat = {
  history: ModelMessage[];
  until: number;
  busy: boolean;
  recent: number[];
};
type Input = {
  connection: GatewayConnectionRow;
  adapter: GatewayAdapter;
  msg: GatewayInboundMessage;
  locale: Locale;
};

export function createGuestChat(deps: RuntimeDeps) {
  const chats = new Map<string, Chat>();
  const hints = new Map<string, number>();
  return async (input: Input) => {
    const { connection, adapter, msg, locale } = input;
    if (
      connection.network !== "telegram" ||
      msg.isGroup !== false ||
      connection.ownerMemberId
    )
      return;
    const { externalUserId, bodyText } = msg;
    const code = bodyText.trim().toUpperCase();
    if (/^G-[A-F0-9]{24}$/.test(code)) {
      return redeem(deps, input, code);
    }
    const now = Date.now();
    const guest = guestOf(deps.db, connection.id, externalUserId);
    if (!guest || guest.agentMemberId !== connection.agentMemberId) {
      const key = JSON.stringify([connection.id, externalUserId]);
      if ((hints.get(key) ?? 0) > now) return;
      if (hints.size >= 1000) hints.clear();
      hints.set(key, now + 60000);
      await sendTo(adapter, msg, translate(locale, "gateway:guest.link"));
      return;
    }
    for (const [id, chat] of chats)
      if (!chat.busy && chat.until < now) chats.delete(id);
    const chat = chats.get(guest.id) ?? {
      history: [],
      until: 0,
      busy: false,
      recent: [],
    };
    chats.set(guest.id, chat);
    chat.until = now + 30 * 60000;
    chat.recent = chat.recent.filter((at) => at > now - 60000);
    if (chat.busy || chat.recent.length >= 6) {
      await sendTo(adapter, msg, translate(locale, "gateway:guest.wait"));
      return;
    }
    if (code === "/NEW") chat.history = [];
    if (code.startsWith("/") || /^[A-Z]{3}-[A-Z2-9]{4}$/.test(code)) {
      await sendTo(adapter, msg, translate(locale, "gateway:guest.welcome"));
      return;
    }
    chat.recent.push(now);
    chat.busy = true;
    try {
      await respond(deps, input, guest, chat);
    } finally {
      chat.busy = false;
    }
  };
}

async function respond(
  deps: RuntimeDeps,
  { connection, adapter, msg, locale }: Input,
  guest: { id: string; agentMemberId: string },
  chat: Chat,
) {
  const active = () =>
    guestOf(deps.db, connection.id, msg.externalUserId)?.id === guest.id &&
    !isPausedOrGone(deps.db, connection.id);
  const messages: ModelMessage[] = [
    ...chat.history,
    { role: "user", content: msg.bodyText.slice(0, 4096) },
  ];
  let answer: string | undefined;
  try {
    answer = await guestReply(
      deps,
      connection,
      guest,
      messages,
      locale,
      active,
    );
  } catch {
    deps.logger.warn(
      { connectionId: connection.id },
      "Guest model request failed",
    );
  }
  if (!active()) return;
  await sendTo(
    adapter,
    msg,
    answer ?? translate(locale, "gateway:guest.failed"),
  );
  if (answer) {
    messages.push({ role: "assistant", content: answer });
    chat.history = messages.slice(-12);
  }
}

async function redeem(
  deps: RuntimeDeps,
  { connection, adapter, msg, locale }: Input,
  code: string,
) {
  const { externalUserId } = msg;
  const accepted =
    connection.agentMemberId &&
    acceptGuest(
      deps.db,
      connection.id,
      connection.agentMemberId,
      externalUserId,
      msg.externalLabel ?? "",
      msg.externalChatId,
      code,
    );
  await sendTo(
    adapter,
    msg,
    translate(
      locale,
      accepted ? "gateway:guest.welcome" : "gateway:guest.invalid",
    ),
  );
}
