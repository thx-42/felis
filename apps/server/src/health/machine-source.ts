import { defaultLocale, type HealthItem } from "@felis/shared";
import { asc } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { machine } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";

type Row = {
  id: string;
  name: string;
  kind: string;
  state: "online" | "offline" | "asleep";
  updatedAt: Date;
};

/** felis starts before its own Docker is linked again: no alarm meanwhile. */
const LINK_MS = 60_000;

function settled(row: Row, now: number): Row {
  const linking =
    row.kind === "local" &&
    row.state === "offline" &&
    now - row.updatedAt.getTime() < LINK_MS;
  return linking ? { ...row, state: "online" } : row;
}

function machineItem(row: Row): HealthItem {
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
}

/** The Mac the app runs felis on, with its Docker: one line, « Ce Mac » (D-289). */
function hostItem(mac: Row, docker: Row): HealthItem {
  const item = {
    ...machineItem(mac),
    name: translate(defaultLocale, "machines:host.name"),
  };
  if (item.status !== "ok" || docker.state !== "offline") return item;
  return {
    ...item,
    status: "warn",
    code: "DOCKER_OFFLINE",
    since: docker.updatedAt.getTime(),
  };
}

/** Every machine; on the Mac app, « Ce serveur » joins the Mac it runs on. */
export function machineHealth(
  db: Database,
  hostDeviceId: string | null,
  now: number,
): HealthItem[] {
  const rows: Row[] = db
    .select({
      id: machine.id,
      name: machine.name,
      kind: machine.kind,
      state: machine.state,
      updatedAt: machine.updatedAt,
    })
    .from(machine)
    .orderBy(asc(machine.name), asc(machine.id))
    .all()
    .map((row) => settled(row, now));
  const docker = rows.find((row) => row.kind === "local");
  const mac = rows.find(
    (row) => row.id === hostDeviceId && row.kind === "device",
  );
  if (docker === undefined || mac === undefined) return rows.map(machineItem);
  return rows
    .filter((row) => row !== docker)
    .map((row) => (row === mac ? hostItem(mac, docker) : machineItem(row)));
}
