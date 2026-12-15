import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../../db/database.ts";
import { machine, project, vmAccount } from "../../db/schema.ts";
import type { createVault } from "../../vault/vault.ts";
import { instanceAdminId } from "../admin.ts";
import type { MachineInstallDeps } from "../install-on-machine.ts";
import { providerOf } from "./accounts.ts";
import type { VmProvider } from "./provider.ts";
import { removeStaleImage } from "./stale-image.ts";
import { closeRun, runningSince } from "./vm-hours.ts";

export type SleepDeps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  logger?: Logger | undefined;
  install: MachineInstallDeps;
};

type MachineRow = typeof machine.$inferSelect;

const hourMs = 3_600_000;
const minuteMs = 60_000;

/** The rented servers (Hetzner, DigitalOcean) that exist now, with their delay. */
function awakeServers(db: Database) {
  return db
    .select()
    .from(machine)
    .innerJoin(vmAccount, eq(machine.vmAccountId, vmAccount.id))
    .where(
      and(
        inArray(vmAccount.kind, ["hetzner", "digitalocean"]),
        isNotNull(machine.externalId),
      ),
    )
    .all();
}

/**
 * Since when nothing runs on the machine: the last change of one of its
 * projects, or its own start; undefined while a project is started.
 */
function idleSince(db: Database, row: MachineRow): Date | undefined {
  const projects = db
    .select({ state: project.state, updatedAt: project.updatedAt })
    .from(project)
    .where(eq(project.machineId, row.id))
    .all();
  const live = ["running", "starting", "stopping"];
  if (projects.some((entry) => live.includes(entry.state))) return undefined;
  const since = runningSince(db, row.id) ?? row.createdAt;
  const latest = Math.max(
    since.getTime(),
    ...projects.map((entry) => entry.updatedAt.getTime()),
  );
  return new Date(latest);
}

/** Waits for a graceful shutdown; a server that does not stop is imaged running. */
async function waitStopped(
  deps: SleepDeps,
  provider: VmProvider,
  row: MachineRow & { externalId: string },
): Promise<void> {
  const options = deps.install.vm ?? {};
  const deadline = Date.now() + (options.bootTimeoutMs ?? 5 * minuteMs);
  while ((await provider.status(row.externalId)).state !== "stopped") {
    if (Date.now() >= deadline) {
      deps.logger?.warn(
        { machineId: row.id },
        "A server did not shut down in time: imaging it running",
      );
      return;
    }
    await sleep(options.pollMs ?? 5_000);
  }
}

function update(db: Database, machineId: string, set: Partial<MachineRow>) {
  db.update(machine)
    .set({ ...set, updatedAt: new Date() })
    .where(eq(machine.id, machineId))
    .run();
}

/**
 * Puts a rented server to sleep (D-149): offline at once (no tunnel, no
 * start), clean shutdown, disk image, then the server is deleted. A sleep
 * cut short resumes from the image already made.
 */
export async function sleepMachine(
  deps: SleepDeps,
  machineId: string,
  userId: string,
): Promise<void> {
  const found = awakeServers(deps.db).find(
    (entry) => entry.machine.id === machineId,
  );
  const row = found?.machine;
  if (!found || !row?.externalId) return;
  const server = { ...row, externalId: row.externalId };
  const provider = providerOf(
    { ...deps, options: deps.install.vm },
    found.vm_account,
    userId,
  );
  await deps.install.tunnels?.forget?.(machineId);
  update(deps.db, machineId, { state: "offline", spawnerTokenHash: null });
  if (row.imageId === null) {
    await provider.stop(server.externalId);
    await waitStopped(deps, provider, server);
    const { imageId } = await provider.snapshot(server.externalId);
    update(deps.db, machineId, { imageId });
  }
  await provider.remove(server.externalId);
  update(deps.db, machineId, { state: "asleep", externalId: null, host: null });
  // A fresh image exists: an older one left behind can go.
  await removeStaleImage(deps, provider, machineId);
  closeRun(deps.db, machineId, new Date());
  deps.logger?.info({ machineId }, "Machine put to sleep");
}

/** Sleeps every rented server with no started project for its account's delay. */
export async function sleepIdleMachines(
  deps: SleepDeps,
  now: Date,
): Promise<string[]> {
  const slept: string[] = [];
  for (const { machine: row, vm_account: account } of awakeServers(deps.db)) {
    const since = idleSince(deps.db, row);
    if (!since) continue;
    if (now.getTime() - since.getTime() < account.sleepAfterHours * hourMs) {
      continue;
    }
    try {
      // No one clicks: the account's key opens as the administrator (D-155).
      await sleepMachine(deps, row.id, instanceAdminId(deps.db) ?? "");
      slept.push(row.id);
    } catch (error) {
      deps.logger?.error(
        { err: error, machineId: row.id },
        "A machine could not be put to sleep: it still bills, retrying later",
      );
    }
  }
  return slept;
}

/** Looks every five minutes; the timer does not keep the process alive. */
export function watchSleepingMachines(deps: SleepDeps): () => void {
  let busy = false;
  const tick = () => {
    if (busy) return;
    busy = true;
    sleepIdleMachines(deps, new Date())
      .catch((error: unknown) => {
        deps.logger?.warn({ err: error }, "Machine sleep check failed");
      })
      .finally(() => {
        busy = false;
      });
  };
  const timer = setInterval(tick, 5 * minuteMs);
  timer.unref();
  return () => clearInterval(timer);
}
