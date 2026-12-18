import type { HealthItem } from "@felis/shared";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { machine, mcpServer, provider, run, sensor } from "../db/schema.ts";

const DAY_MS = 86_400_000;

function instanceHealth(db: Database): HealthItem[] {
  return [
    {
      id: "instance:server",
      group: "instance",
      kind: "server",
      name: "felis",
      status: "ok",
      code: null,
      since: null,
      facts: [],
      recent: [],
    },
    databaseHealth(db),
    ...machineHealth(db),
  ];
}

function databaseHealth(db: Database): HealthItem {
  let status: HealthItem["status"] = "ok";
  let code: string | null = null;
  try {
    db.get(sql`SELECT 1`);
  } catch {
    // The report's purpose is to say so, not to fail the request.
    status = "err";
    code = "DATABASE_UNREACHABLE";
  }
  return {
    id: "instance:database",
    group: "instance",
    kind: "database",
    name: "database",
    status,
    code,
    since: null,
    facts: [],
    recent: [],
  };
}

function machineHealth(db: Database): HealthItem[] {
  const rows = db
    .select({
      id: machine.id,
      name: machine.name,
      state: machine.state,
      updatedAt: machine.updatedAt,
    })
    .from(machine)
    .orderBy(asc(machine.name), asc(machine.id))
    .all();
  return rows.map((row): HealthItem => {
    const status =
      row.state === "online" ? "ok" : row.state === "asleep" ? "off" : "warn";
    return {
      id: `machine:${row.id}`,
      group: "instance",
      kind: "machine",
      name: row.name,
      status,
      code: row.state === "offline" ? "MACHINE_OFFLINE" : null,
      since: row.updatedAt.getTime(),
      facts: [],
      recent: [],
    };
  });
}

function latestRun(db: Database, providerId: string) {
  return db
    .select({
      status: run.status,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
    })
    .from(run)
    .where(eq(run.providerId, providerId))
    .orderBy(desc(run.startedAt), desc(run.id))
    .limit(1)
    .get();
}

function providerHealth(db: Database, workspaceId: string, now: number) {
  const rows = db
    .select({ id: provider.id, name: provider.name })
    .from(provider)
    .where(eq(provider.workspaceId, workspaceId))
    .orderBy(asc(provider.name), asc(provider.id))
    .all();
  return rows.map((row): HealthItem => {
    const latest = latestRun(db, row.id);
    const failedAt = latest
      ? (latest.endedAt ?? latest.startedAt).getTime()
      : null;
    const failed =
      latest?.status === "error" &&
      failedAt !== null &&
      now - failedAt < DAY_MS;
    return {
      id: `provider:${row.id}`,
      group: "providers",
      kind: "provider",
      name: row.name,
      status: failed ? "warn" : "ok",
      code: failed ? "PROVIDER_RUN_FAILED" : null,
      since: failed ? failedAt : null,
      facts: [],
      recent: [],
    };
  });
}

function sensorHealth(db: Database, workspaceId: string): HealthItem[] {
  const rows = db
    .select()
    .from(sensor)
    .where(eq(sensor.workspaceId, workspaceId))
    .orderBy(asc(sensor.createdAt), asc(sensor.id))
    .all();
  return rows.map(
    (row): HealthItem => ({
      id: `sensor:${row.id}`,
      group: "sensors",
      kind: row.config.kind,
      name: row.name,
      status: row.error !== null ? "err" : "ok",
      code: row.error,
      since: row.checkedAt ? row.checkedAt.getTime() : null,
      facts: [],
      recent: [],
    }),
  );
}

function toolHealth(db: Database, workspaceId: string): HealthItem[] {
  const rows = db
    .select()
    .from(mcpServer)
    .where(eq(mcpServer.workspaceId, workspaceId))
    .orderBy(asc(mcpServer.name))
    .all();
  return rows.map(
    (row): HealthItem => ({
      id: `mcp:${row.id}`,
      group: "tools",
      kind: "mcp",
      name: row.title,
      status: row.error !== null ? "warn" : "ok",
      code: row.error,
      since: row.checkedAt ? row.checkedAt.getTime() : null,
      facts: [],
      recent: [],
    }),
  );
}

export function instanceItems(db: Database): HealthItem[] {
  return instanceHealth(db);
}

export function providerItems(
  db: Database,
  workspaceId: string,
  now: number,
): HealthItem[] {
  return providerHealth(db, workspaceId, now);
}

export function sensorItems(db: Database, workspaceId: string): HealthItem[] {
  return sensorHealth(db, workspaceId);
}

export function toolItems(db: Database, workspaceId: string): HealthItem[] {
  return toolHealth(db, workspaceId);
}

export { gatewayItems } from "./gateway-source.ts";
