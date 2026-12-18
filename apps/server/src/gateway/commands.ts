import {
  gatewayCommandNames,
  gatewaySlackCommands,
  type Locale,
} from "@felis/shared";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { readAgentFile } from "../agents/agent-store.ts";
import { markRead } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  agent,
  channel,
  gatewayChat,
  member,
  message,
  run,
  thread,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import type { createLimitsReader } from "../panel/limits.ts";
import { limitsReply } from "./limits.ts";
import type { GatewayConnectionRow, GatewayRuns } from "./types.ts";

export type GatewayCommand =
  | { kind: "new" }
  | { kind: "stop" }
  | { kind: "agent"; handle: string }
  | { kind: "status" }
  | { kind: "limits" }
  | { kind: "help" }
  | { kind: "unknown" };

export type GatewayCommandDeps = {
  db: Database;
  runs: GatewayRuns;
  limitsOf: ReturnType<typeof createLimitsReader>;
  origin: string;
  logger: Logger;
};

export type GatewayCommandInput = {
  connection: GatewayConnectionRow;
  chat: typeof gatewayChat.$inferSelect;
  locale: Locale;
  memberId: string;
  userId: string;
  command: GatewayCommand;
};

async function responder(
  deps: GatewayCommandDeps,
  input: GatewayCommandInput,
  memberId: string | null,
  activeModel?: string,
) {
  const { locale, connection } = input;
  const unavailable = translate(locale, "gateway:commands.unavailable");
  const row =
    memberId &&
    deps.db
      .select({ handle: agent.handle, filePath: agent.filePath })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(
        and(
          eq(member.id, memberId),
          eq(member.workspaceId, connection.workspaceId),
        ),
      )
      .get();
  if (!row) return { agent: unavailable, model: activeModel || unavailable };
  if (activeModel) return { agent: row.handle, model: activeModel };
  try {
    const { header } = await readAgentFile(row.filePath);
    return { agent: row.handle, model: header.model };
  } catch {
    deps.logger.warn(
      { memberId },
      "Cannot read agent configuration for Gateway command",
    );
    return { agent: row.handle, model: unavailable };
  }
}

function helpReply({ locale, connection }: GatewayCommandInput): string {
  return gatewayCommandNames
    .map((name) => {
      const command =
        connection.network === "slack"
          ? gatewaySlackCommands[name]
          : `/${name}`;
      const usage =
        name === "agent"
          ? translate(locale, "gateway:commands.agentUsage")
          : command;
      return `${usage} — ${translate(locale, `gateway:commands.descriptions.${name}`)}`;
    })
    .join("\n");
}

function agentMemberOf(
  db: Database,
  workspaceId: string,
  handle: string,
): string | undefined {
  if (!handle) return undefined;
  return db
    .select({ id: member.id })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(
        eq(member.workspaceId, workspaceId),
        eq(agent.handle, handle),
        isNull(agent.retiredAt),
      ),
    )
    .get()?.id;
}

function newConversation(
  db: Database,
  chat: typeof gatewayChat.$inferSelect,
  memberId: string,
  locale: Locale,
): string {
  const total = db
    .select({ id: thread.id })
    .from(thread)
    .where(eq(thread.channelId, chat.channelId))
    .all().length;
  const threadId = newId();
  const now = new Date();
  db.transaction((tx) => {
    tx.insert(thread)
      .values({
        id: threadId,
        channelId: chat.channelId,
        title: translate(locale, "chat:threads.newThreadTitle", {
          number: total + 1,
        }),
        isMain: false,
        createdByMemberId: memberId,
        createdAt: now,
      })
      .run();
    tx.update(gatewayChat)
      .set({ threadId, updatedAt: now })
      .where(eq(gatewayChat.id, chat.id))
      .run();
  });
  return threadId;
}

async function stopReply(
  deps: GatewayCommandDeps,
  chat: typeof gatewayChat.$inferSelect,
  locale: Locale,
): Promise<string> {
  const open = deps.db
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.threadId, chat.threadId),
        inArray(run.status, ["running", "waiting"]),
      ),
    )
    .get();
  if (!open) return translate(locale, "gateway:commands.nothingRunning");
  await deps.runs.stopThread(chat.threadId);
  return translate(locale, "gateway:commands.stopped");
}

async function switchAgent(
  deps: GatewayCommandDeps,
  input: GatewayCommandInput,
  handle: string,
): Promise<string> {
  const { db } = deps;
  const { locale } = input;
  if (!handle) return translate(locale, "gateway:commands.agentUsage");
  const found = agentMemberOf(db, input.connection.workspaceId, handle);
  if (!found) {
    return translate(locale, "gateway:commands.agentNotFound", { handle });
  }
  const now = new Date();
  db.transaction((tx) => {
    tx.update(gatewayChat)
      .set({ overrideAgentMemberId: found, updatedAt: now })
      .where(eq(gatewayChat.id, input.chat.id))
      .run();
    tx.update(channel)
      .set({ principalAgentMemberId: found })
      .where(
        and(eq(channel.id, input.chat.channelId), eq(channel.kind, "room")),
      )
      .run();
  });
  return translate(
    locale,
    "gateway:commands.agentSwitched",
    await responder(deps, input, found),
  );
}

async function statusReply(
  deps: GatewayCommandDeps,
  input: GatewayCommandInput,
): Promise<string> {
  const { db } = deps;
  const { chat, connection, locale } = input;
  const answering = chat.overrideAgentMemberId ?? connection.agentMemberId;
  const current = db
    .select({
      status: run.status,
      model: run.model,
      memberId: run.agentMemberId,
    })
    .from(run)
    .where(
      and(
        eq(run.threadId, chat.threadId),
        inArray(run.status, ["running", "waiting"]),
      ),
    )
    .orderBy(desc(run.id))
    .get();
  const url = `${deps.origin}/w/${connection.workspaceId}/t/${chat.threadId}`;
  const state =
    current?.status === "running" || current?.status === "waiting"
      ? current.status
      : "idle";
  return translate(locale, "gateway:commands.status", {
    ...(await responder(
      deps,
      input,
      current?.memberId ?? answering,
      current?.model,
    )),
    state: translate(locale, `gateway:commands.state.${state}`),
    url,
  });
}

/** Executes one parsed command and returns the reply to send back. */
export async function executeCommand(
  deps: GatewayCommandDeps,
  input: GatewayCommandInput,
): Promise<string> {
  const { db } = deps;
  const { locale, command } = input;
  switch (command.kind) {
    case "new": {
      if (input.connection.network === "telegram" && !input.chat.isGroup) {
        const last = db
          .select({ id: message.id })
          .from(message)
          .where(eq(message.threadId, input.chat.threadId))
          .orderBy(desc(message.id))
          .get();
        if (last) markRead(db, input.userId, input.chat.threadId, last.id);
      }
      const threadId = newConversation(db, input.chat, input.memberId, locale);
      return translate(locale, "gateway:commands.newCreated", {
        ...(await responder(
          deps,
          input,
          input.chat.overrideAgentMemberId ?? input.connection.agentMemberId,
        )),
        url: `${deps.origin}/w/${input.connection.workspaceId}/t/${threadId}`,
      });
    }
    case "stop":
      return stopReply(deps, input.chat, locale);
    case "agent":
      return switchAgent(deps, input, command.handle);
    case "status":
      return statusReply(deps, input);
    case "limits":
      return input.chat.isGroup
        ? translate(locale, "gateway:commands.privateLimits")
        : limitsReply(locale, await deps.limitsOf(input.userId));
    case "help":
      return helpReply(input);
    default:
      return translate(locale, "gateway:commands.unknownCommand");
  }
}
