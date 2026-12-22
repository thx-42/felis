import { readFileSync } from "node:fs";
import type { HealthItem } from "@felis/shared";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { parseAgentFile } from "../agents/agent-file.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  gatewayConnection,
  gatewayLink,
  gatewayOutbox,
  member,
} from "../db/schema.ts";

const DAY_MS = 86_400_000;
const GATEWAY_CODE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;

type ConnectionRow = typeof gatewayConnection.$inferSelect;

function maskAccount(value: string): string {
  const chars = [...value];
  if (chars.length <= 2) return value;
  return "•".repeat(chars.length - 2) + chars.slice(-2).join("");
}

function accountOf(row: ConnectionRow): string {
  const config = row.configJson;
  return (
    row.accountLabel.trim() ||
    config.botUsername?.trim() ||
    config.phoneNumber?.trim() ||
    config.matrixUserId?.trim() ||
    config.phoneNumberId?.trim() ||
    config.photonProjectId?.trim() ||
    config.slackAppName?.trim() ||
    config.appId?.trim() ||
    ""
  );
}

function agentNameOf(db: Database, agentMemberId: string | null): string {
  if (!agentMemberId) return "";
  const row = db
    .select({ filePath: agent.filePath, handle: agent.handle })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, agentMemberId))
    .get();
  if (!row) return "";
  try {
    return parseAgentFile(readFileSync(row.filePath, "utf8")).header.name;
  } catch {
    // A missing or unreadable file still leaves the handle to show.
    return row.handle;
  }
}

function linkCount(db: Database, connectionId: string): number {
  return (
    db
      .select({ total: count() })
      .from(gatewayLink)
      .where(eq(gatewayLink.connectionId, connectionId))
      .get()?.total ?? 0
  );
}

function failedOutbox(db: Database, connectionId: string) {
  return db
    .select({ id: gatewayOutbox.id, createdAt: gatewayOutbox.createdAt })
    .from(gatewayOutbox)
    .where(
      and(
        eq(gatewayOutbox.connectionId, connectionId),
        eq(gatewayOutbox.status, "failed"),
      ),
    )
    .orderBy(desc(gatewayOutbox.createdAt), desc(gatewayOutbox.id))
    .limit(5)
    .all();
}

function gatewayCode(lastError: string | null): string {
  if (
    lastError !== null &&
    lastError.length <= 64 &&
    GATEWAY_CODE.test(lastError)
  ) {
    return lastError;
  }
  return "GATEWAY_ERROR";
}

function stateOf(
  row: ConnectionRow,
  failedRecent: boolean,
): Pick<HealthItem, "status" | "code"> {
  if (row.paused) return { status: "off", code: null };
  if (row.status === "error")
    return { status: "err", code: gatewayCode(row.lastError) };
  // Waits for Meta: nothing to repair, but nothing works either.
  if (row.status === "beta_pending")
    return { status: "off", code: "BETA_PENDING" };
  if (row.status === "disconnected")
    return { status: "warn", code: "GATEWAY_NOT_STARTED" };
  if (failedRecent) return { status: "warn", code: "GATEWAY_SEND_FAILED" };
  return { status: "ok", code: null };
}

function gatewayHealth(
  db: Database,
  row: ConnectionRow,
  now: number,
): HealthItem {
  const failures = failedOutbox(db, row.id);
  const failedRecent = failures.some(
    (one) => one.createdAt.getTime() >= now - DAY_MS,
  );
  const { status, code } = stateOf(row, failedRecent);
  return {
    id: `gateway:${row.id}`,
    group: "gateway",
    kind: row.network,
    name: row.name,
    status,
    code,
    since: status === "err" ? row.updatedAt.getTime() : null,
    facts: [
      { key: "network", value: row.network },
      { key: "account", value: maskAccount(accountOf(row)) },
      { key: "agent", value: agentNameOf(db, row.agentMemberId) },
      { key: "linked", value: String(linkCount(db, row.id)) },
    ],
    recent: failures.map((one) => ({
      at: one.createdAt.getTime(),
      code: "GATEWAY_SEND_FAILED",
    })),
  };
}

export function gatewayItems(
  db: Database,
  workspaceId: string,
  now: number,
): HealthItem[] {
  const rows = db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.workspaceId, workspaceId))
    .orderBy(asc(gatewayConnection.createdAt), asc(gatewayConnection.id))
    .all();
  return rows.map((row) => gatewayHealth(db, row, now));
}
