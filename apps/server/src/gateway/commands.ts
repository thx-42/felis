import {
  gatewayCommandNames,
  gatewaySlackCommands,
  type Locale,
} from "@felis/shared";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { readAgentFile } from "../agents/agent-store.ts";
import { ownerOfMember } from "../agents/personal-guard.ts";
import { rightsOf } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { agent, channel, gatewayChat, member, run } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import type { createLimitsReader } from "../panel/limits.ts";
import { limitsReply } from "./limits.ts";
import { writesInChat } from "./may-write.ts";
import { listSessions, newConversation, resumeSession } from "./sessions.ts";
import type { GatewayConnectionRow, GatewayRuns } from "./types.ts";

export type GatewayCommand =
  | { kind: "new" }
  | { kind: "sessions" }
  | { kind: "resume"; number: number }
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
  logger: Logger;
};

export type GatewayCommandInput = {
  connection: GatewayConnectionRow;
  chat: typeof gatewayChat.$inferSelect;
  locale: Locale;
  memberId: string;
  /** None for a person without a felis account (D-296). */
  userId: string | null;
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
  const fallback = {
    agent: row ? row.handle : unavailable,
    model: activeModel || unavailable,
    effort: unavailable,
  };
  if (!row) return fallback;
  try {
    const { header } = await readAgentFile(row.filePath);
    return {
      agent: row.handle,
      model: activeModel || header.model,
      effort: translate(
        locale,
        `gateway:commands.effort.${header.effort ?? "default"}`,
      ),
    };
  } catch {
    deps.logger.warn(
      { memberId },
      "Cannot read agent configuration for Gateway command",
    );
    return fallback;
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
          : name === "resume"
            ? "/resume <id>"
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
  const personalOwner = ownerOfMember(db, found);
  if (personalOwner !== null && personalOwner !== input.userId) {
    return translate(locale, "gateway:commands.agentNotFound", { handle });
  }
  const room = db
    .select()
    .from(channel)
    .where(and(eq(channel.id, input.chat.channelId), eq(channel.kind, "room")))
    .get();
  if (
    room &&
    (!rightsOf(db, room, input.memberId).manage ||
      !rightsOf(db, room, found).write)
  ) {
    return translate(locale, "gateway:commands.unavailable");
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
  });
}

/** What changes the conversation for everyone in it. */
const changes: readonly GatewayCommand["kind"][] = ["new", "resume", "stop"];

/** Executes one parsed command and returns the reply to send back. */
export async function executeCommand(
  deps: GatewayCommandDeps,
  input: GatewayCommandInput,
): Promise<string> {
  const { db } = deps;
  const { locale, command } = input;
  if (
    changes.includes(command.kind) &&
    !writesInChat(db, input.chat, input.memberId)
  ) {
    return translate(locale, "chat:errors.roomReadOnly");
  }
  switch (command.kind) {
    case "sessions":
      return listSessions(db, input);
    case "resume":
      return resumeSession(db, input, command.number);
    case "new": {
      const number = newConversation(db, input);
      return translate(locale, "gateway:commands.newCreated", {
        ...(await responder(
          deps,
          input,
          input.chat.overrideAgentMemberId ?? input.connection.agentMemberId,
        )),
        number,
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
        : input.userId === null
          ? translate(locale, "gateway:commands.unavailable")
          : limitsReply(locale, await deps.limitsOf(input.userId));
    case "help":
      return helpReply(input);
    default:
      return translate(locale, "gateway:commands.unknownCommand");
  }
}
