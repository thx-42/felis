import { and, asc, desc, eq } from "drizzle-orm";
import { markRead } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { gatewayChat, gatewaySession, message, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import type { GatewayCommandInput } from "./commands.ts";
import { insertThread } from "./conversation.ts";

function sessions(db: Database, { chat }: GatewayCommandInput) {
  // Before session history existed only the current mapping was trustworthy.
  db.insert(gatewaySession)
    .values({ chatId: chat.id, threadId: chat.threadId, number: 1 })
    .onConflictDoNothing()
    .run();
  return db
    .select({
      id: thread.id,
      title: thread.title,
      number: gatewaySession.number,
    })
    .from(gatewaySession)
    .innerJoin(thread, eq(thread.id, gatewaySession.threadId))
    .where(
      and(
        eq(gatewaySession.chatId, chat.id),
        eq(thread.channelId, chat.channelId),
      ),
    )
    .orderBy(asc(gatewaySession.number))
    .all();
}

export function listSessions(db: Database, input: GatewayCommandInput): string {
  const lines = sessions(db, input).map(
    ({ id, number, title }) =>
      `${number} · ${title.replace(/\s+/g, " ")}${id === input.chat.threadId ? " ✅" : ""}`,
  );
  return [
    translate(input.locale, "gateway:commands.sessionList"),
    ...lines,
  ].join("\n");
}

function activate(db: Database, input: GatewayCommandInput, threadId: string) {
  const { chat, connection, userId } = input;
  if (connection.network === "telegram" && !chat.isGroup) {
    const last = db
      .select({ id: message.id })
      .from(message)
      .where(eq(message.threadId, chat.threadId))
      .orderBy(desc(message.id))
      .get();
    if (last && userId !== null) markRead(db, userId, chat.threadId, last.id);
  }
  db.update(gatewayChat)
    .set({ threadId, updatedAt: new Date() })
    .where(eq(gatewayChat.id, chat.id))
    .run();
}

export function newConversation(
  db: Database,
  input: GatewayCommandInput,
): number {
  return db.transaction((tx) => {
    const number = (sessions(tx, input).at(-1)?.number ?? 0) + 1;
    const threadId = insertThread(tx, {
      channelId: input.chat.channelId,
      title: translate(input.locale, "chat:threads.newThreadTitle", { number }),
      isMain: false,
      memberId: input.memberId,
      now: new Date(),
    });
    tx.insert(gatewaySession)
      .values({ chatId: input.chat.id, threadId, number })
      .run();
    activate(tx, input, threadId);
    return number;
  });
}

export function resumeSession(
  db: Database,
  input: GatewayCommandInput,
  number: number,
): string {
  const found = sessions(db, input).find((row) => row.number === number);
  if (!found) return translate(input.locale, "gateway:commands.sessionMissing");
  if (found.id !== input.chat.threadId) activate(db, input, found.id);
  return translate(input.locale, "gateway:commands.resumed", {
    number,
    title: found.title,
  });
}
