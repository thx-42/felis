import type { Locale } from "@felis/shared";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  agent,
  channel,
  gatewayChat,
  member,
  run,
  thread,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import type { GatewayConnectionRow, GatewayRuns } from "./types.ts";

export type GatewayCommand =
  | { kind: "new" }
  | { kind: "stop" }
  | { kind: "agent"; handle: string }
  | { kind: "status" }
  | { kind: "help" }
  | { kind: "unknown" };

export type GatewayCommandDeps = {
  db: Database;
  runs: GatewayRuns;
  origin: string;
};

export type GatewayCommandInput = {
  connection: GatewayConnectionRow;
  chat: typeof gatewayChat.$inferSelect;
  locale: Locale;
  memberId: string;
  userId: string;
  command: GatewayCommand;
};

const allowWords = new Set([
  "oui",
  "yes",
  "ok",
  "accept",
  "autoriser",
  "ja",
  "sí",
  "si",
  "はい",
  "是",
  "允许",
  "同意",
]);
const denyWords = new Set([
  "non",
  "no",
  "refuse",
  "refuser",
  "deny",
  "nein",
  "いいえ",
  "否",
  "拒绝",
]);

/** Text answers a human may send instead of a native button. */
export function parseApprovalReply(text: string): boolean | undefined {
  const word = text
    .trim()
    .toLowerCase()
    .replace(/[.!?…]+$/u, "");
  if (allowWords.has(word)) return true;
  if (denyWords.has(word)) return false;
  return undefined;
}

/** Reads a slash command, ignoring a bot handle after the command name. */
export function parseCommand(text: string): GatewayCommand | undefined {
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return undefined;
  const token = (trimmed.split(/\s+/)[0] ?? "").replace(/@.*$/, "");
  const rest = trimmed.slice((trimmed.split(/\s+/)[0] ?? "").length).trim();
  switch (token.toLowerCase()) {
    case "/new":
      return { kind: "new" };
    case "/stop":
      return { kind: "stop" };
    case "/status":
      return { kind: "status" };
    case "/help":
      return { kind: "help" };
    case "/agent":
      return {
        kind: "agent",
        handle: (rest.split(/\s+/)[0] ?? "").replace(/^@/, "").toLowerCase(),
      };
    default:
      return { kind: "unknown" };
  }
}

function handleOfMember(db: Database, memberId: string): string {
  return (
    db
      .select({ handle: agent.handle })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(eq(member.id, memberId))
      .get()?.handle ?? ""
  );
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
): void {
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

function switchAgent(
  db: Database,
  input: {
    connection: GatewayConnectionRow;
    chat: typeof gatewayChat.$inferSelect;
  },
  handle: string,
  locale: Locale,
): string {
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
  return translate(locale, "gateway:commands.agentSwitched", { handle });
}

function statusReply(
  deps: GatewayCommandDeps,
  input: GatewayCommandInput,
): string {
  const { db } = deps;
  const { chat, connection, locale } = input;
  const answering = chat.overrideAgentMemberId ?? connection.agentMemberId;
  const handle = answering ? handleOfMember(db, answering) : "";
  const current = db
    .select({ status: run.status })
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
    agent: handle,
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
    case "new":
      newConversation(db, input.chat, input.memberId, locale);
      return translate(locale, "gateway:commands.newCreated");
    case "stop":
      return stopReply(deps, input.chat, locale);
    case "agent":
      return switchAgent(db, input, command.handle, locale);
    case "status":
      return statusReply(deps, input);
    case "help":
      return translate(
        locale,
        input.connection.network === "slack"
          ? "gateway:commands.helpSlack"
          : "gateway:commands.help",
      );
    default:
      return translate(locale, "gateway:commands.unknownCommand");
  }
}
