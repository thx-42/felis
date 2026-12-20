import {
  type GatewayAttachment,
  type GatewayConnectionConfig,
  gatewayGroupPolicies,
  gatewayModes,
  gatewayNetworks,
  gatewayStatuses,
} from "@felis/shared";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { channel } from "./room-schema.ts";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, thread, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });
const flag = (name: string) =>
  integer(name, { mode: "boolean" }).notNull().default(false);

/** One messaging connection of a workspace (D-285). */
export const gatewayConnection = sqliteTable(
  "gateway_connection",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    network: text("network", { enum: gatewayNetworks }).notNull(),
    mode: text("mode", { enum: gatewayModes }).notNull().default("default"),
    name: text("name").notNull(),
    accountLabel: text("account_label").notNull().default(""),
    agentMemberId: text("agent_member_id").references(() => member.id, {
      onDelete: "set null",
    }),
    ownerMemberId: text("owner_member_id").references(() => member.id, {
      onDelete: "cascade",
    }),
    groupPolicy: text("group_policy", { enum: gatewayGroupPolicies })
      .notNull()
      .default("mention"),
    paused: flag("paused"),
    status: text("status", { enum: gatewayStatuses })
      .notNull()
      .default("disconnected"),
    lastError: text("last_error"),
    configJson: text("config_json", { mode: "json" })
      .$type<GatewayConnectionConfig>()
      .notNull()
      .default({}),
    secretRefsJson: text("secret_refs_json", { mode: "json" })
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [index("gateway_connection_workspace_index").on(t.workspaceId)],
);

/** An external account a member linked to a connection. */
export const gatewayLink = sqliteTable(
  "gateway_link",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id")
      .notNull()
      .references(() => gatewayConnection.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    externalUserId: text("external_user_id").notNull(),
    externalLabel: text("external_label").notNull().default(""),
    linkedAt: at("linked_at").notNull(),
  },
  (t) => [
    uniqueIndex("gateway_link_connection_external_unique").on(
      t.connectionId,
      t.externalUserId,
    ),
    uniqueIndex("gateway_link_connection_member_unique").on(
      t.connectionId,
      t.memberId,
    ),
  ],
);

/** A hashed one-time pairing code, valid ten minutes. */
export const gatewayPairing = sqliteTable(
  "gateway_pairing",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id")
      .notNull()
      .references(() => gatewayConnection.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    codePrefix: text("code_prefix").notNull(),
    expiresAt: at("expires_at").notNull(),
    consumedAt: at("consumed_at"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    index("gateway_pairing_connection_code_index").on(
      t.connectionId,
      t.codeHash,
    ),
  ],
);

/** An external chat or thread, mapped to its felis conversation. */
export const gatewayChat = sqliteTable(
  "gateway_chat",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id")
      .notNull()
      .references(() => gatewayConnection.id, { onDelete: "cascade" }),
    externalChatId: text("external_chat_id").notNull(),
    externalThreadId: text("external_thread_id").notNull().default(""),
    channelId: text("channel_id")
      .notNull()
      .references(() => channel.id, { onDelete: "cascade" }),
    threadId: text("thread_id")
      .notNull()
      .references(() => thread.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    isGroup: flag("is_group"),
    overrideAgentMemberId: text("override_agent_member_id").references(
      () => member.id,
      { onDelete: "set null" },
    ),
    lastExternalMessageId: text("last_external_message_id"),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("gateway_chat_external_unique").on(
      t.connectionId,
      t.externalChatId,
      t.externalThreadId,
    ),
    index("gateway_chat_thread_index").on(t.threadId),
  ],
);

/** Where a member's agents notify them outside felis. */
export const gatewayPreference = sqliteTable(
  "gateway_preference",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    connectionId: text("connection_id").references(() => gatewayConnection.id, {
      onDelete: "set null",
    }),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.memberId] })],
);

/** A message waiting for its adapter to send it out. */
export const gatewayOutbox = sqliteTable(
  "gateway_outbox",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id")
      .notNull()
      .references(() => gatewayConnection.id, { onDelete: "cascade" }),
    externalChatId: text("external_chat_id").notNull(),
    bodyText: text("body_text").notNull(),
    attachmentsJson: text("attachments_json", { mode: "json" })
      .$type<GatewayAttachment[]>()
      .notNull()
      .default([]),
    status: text("status", { enum: ["pending", "sent", "failed"] })
      .notNull()
      .default("pending"),
    error: text("error"),
    createdAt: at("created_at").notNull(),
    sentAt: at("sent_at"),
  },
  (t) => [
    index("gateway_outbox_connection_status_index").on(
      t.connectionId,
      t.status,
    ),
  ],
);

/** Only sessions explicitly opened in this external conversation can be resumed. */
export const gatewaySession = sqliteTable(
  "gateway_session",
  {
    threadId: text("thread_id")
      .primaryKey()
      .references(() => thread.id, { onDelete: "cascade" }),
    chatId: text("chat_id")
      .notNull()
      .references(() => gatewayChat.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
  },
  (t) => [uniqueIndex("gateway_session_number").on(t.chatId, t.number)],
);

/**
 * A hashed one-time code about a member (D-296): `link` is sent from a
 * messaging app to reach the agent as that person; `claim` is typed in felis
 * by a signed-in human to make that person their account.
 */
export const memberCode = sqliteTable(
  "member_code",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["link", "claim"] }).notNull(),
    codeHash: text("code_hash").notNull(),
    expiresAt: at("expires_at").notNull(),
    consumedAt: at("consumed_at"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("member_code_hash_index").on(t.kind, t.codeHash)],
);
