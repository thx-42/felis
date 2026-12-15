import type { MachineDescription, MachineUsage } from "@felis/shared";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { workspace } from "./schema.ts";

const date = (name: string) => integer(name, { mode: "timestamp_ms" });

/** A workspace's account at a VM provider (D-149); the API key stays in the vault. */
export const vmAccount = sqliteTable("vm_account", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["hetzner", "digitalocean", "boat"] }).notNull(),
  name: text("name").notNull(),
  /** A `{{vault:name}}` reference, opened in the clicker's vault (D-155). */
  apiKeyRef: text("api_key_ref").notNull(),
  /** The provider's region and size used when none is chosen. */
  region: text("region"),
  size: text("size"),
  /** A rented server with no started project sleeps after this many hours (D-149). */
  sleepAfterHours: integer("sleep_after_hours").notNull().default(24),
  createdAt: date("created_at").notNull(),
});

/** A place where projects' environments run; "local" is this server. */
export const machine = sqliteTable("machine", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["local", "ssh", "device"] }).notNull(),
  /** "asleep": a rented server deleted after its disk image was kept (D-149). */
  state: text("state", { enum: ["online", "offline", "asleep"] }).notNull(),
  description: text("description", {
    mode: "json",
  }).$type<MachineDescription>(),
  usage: text("usage", { mode: "json" }).$type<MachineUsage>(),
  /** An SSH server's address, port and user; null for "this server" (14d). */
  host: text("host"),
  port: integer("port"),
  username: text("username"),
  /** The private key, as a `{{vault:name}}` reference; never sent to the client. */
  keyRef: text("key_ref"),
  /** OpenSSH's form, such as "SHA256:…"; a changed key refuses the connection. */
  hostKeyFingerprint: text("host_key_fingerprint"),
  /** The workspace whose vault holds `keyRef`. */
  workspaceId: text("workspace_id"),
  /** The SHA-256 of the machine's spawner token; the local machine uses its file (D-152). */
  spawnerTokenHash: text("spawner_token_hash"),
  /** The provider account that created this SSH machine, if any (D-149). */
  vmAccountId: text("vm_account_id").references(() => vmAccount.id, {
    onDelete: "set null",
  }),
  /** The server's identifier at its provider, such as Hetzner's server id. */
  externalId: text("external_id"),
  /** The provider's size and region it was created at, to wake it the same. */
  size: text("size"),
  region: text("region"),
  /** The size's hourly price, read when the server was created (D-138). */
  hourlyPrice: real("hourly_price"),
  currency: text("currency"),
  /** The disk image of an asleep server, deleted once it is awake again. */
  imageId: text("image_id"),
  /**
   * An image from an earlier sleep whose deletion failed: it no longer holds
   * the server's work, and is cleaned once a fresh one exists.
   */
  staleImageId: text("stale_image_id"),
  /** Kept for felis itself, never given to a project (D-138). */
  reservedMemoryBytes: integer("reserved_memory_bytes")
    .notNull()
    .default(2_147_483_648),
  updatedAt: date("updated_at").notNull(),
  createdAt: date("created_at").notNull(),
});

/**
 * One stretch of a provider's machine running, so billed (D-138): from its
 * creation, wake or start to its sleep or stop. Kept when the machine goes.
 */
export const vmRun = sqliteTable("vm_run", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  machineId: text("machine_id").references(() => machine.id, {
    onDelete: "set null",
  }),
  machineName: text("machine_name").notNull(),
  /** The machine's price when the stretch began; null when unknown. */
  hourlyPrice: real("hourly_price"),
  currency: text("currency"),
  startedAt: date("started_at").notNull(),
  endedAt: date("ended_at"),
});
