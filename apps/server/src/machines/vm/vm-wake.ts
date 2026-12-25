import { z } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../../db/database.ts";
import { machine, vmAccount } from "../../db/schema.ts";
import { AppError } from "../../errors.ts";
import { formatVaultRef } from "../../vault/refs.ts";
import { installOnMachine } from "../install-on-machine.ts";
import { refreshMachine } from "../local-machine.ts";
import type { MachineLinks } from "../machine-links.ts";
import { sshPrivateKey } from "../ssh-key.ts";
import { providerOf } from "./accounts.ts";
import { waitForLink } from "./boat-boot.ts";
import { cloudInit, vmUsername } from "./cloud-init.ts";
import { hostKeySecret, hostnameOf, publicLineOf } from "./create-machine.ts";
import { removeOrphan } from "./orphans.ts";
import type { VmProvider, VmServer } from "./provider.ts";
import { removeStaleImage, staleImageOf } from "./stale-image.ts";
import { BootFailure, waitForBoot } from "./vm-boot.ts";
import { closeRun, openRun } from "./vm-hours.ts";
import type { SleepDeps } from "./vm-sleep.ts";

export type WakeDeps = SleepDeps & { links: Pick<MachineLinks, "of"> };

type Asleep = {
  machine: typeof machine.$inferSelect & { imageId: string };
  account: typeof vmAccount.$inferSelect;
};

const hostKeySchema = z.object({ private: z.string(), public: z.string() });

/** Two clicks on the same asleep machine share one wake. */
const waking = new Map<string, Promise<void>>();

/** The machine if it is a provider's server asleep, else undefined. */
export function asleepMachineOf(
  db: Database,
  machineId: string,
): Asleep | undefined {
  const found = db
    .select()
    .from(machine)
    .innerJoin(vmAccount, eq(machine.vmAccountId, vmAccount.id))
    .where(and(eq(machine.id, machineId), eq(machine.state, "asleep")))
    .get();
  const imageId = found?.machine.imageId;
  if (!found || !imageId) return undefined;
  return {
    machine: { ...found.machine, imageId },
    account: found.vm_account,
  };
}

function update(
  db: Database,
  machineId: string,
  set: Partial<typeof machine.$inferSelect>,
): void {
  db.update(machine)
    .set({ ...set, updatedAt: new Date() })
    .where(eq(machine.id, machineId))
    .run();
}

/** Creates the server again from its image, with the same host key and cloud-init. */
async function recreate(
  deps: WakeDeps,
  provider: VmProvider,
  asleep: Asleep,
  privateKey: string,
  name: string,
): Promise<VmServer> {
  const row = asleep.machine;
  const hostKey = hostKeySchema.parse(
    JSON.parse(
      deps.vault.resolve(
        asleep.account.workspaceId,
        formatVaultRef(hostKeySecret(row.id)),
      ),
    ),
  );
  const sshPublicKey = publicLineOf(privateKey);
  return provider.createFromImage({
    name,
    size: row.size ?? asleep.account.size ?? "",
    region: row.region ?? undefined,
    sshPublicKey,
    hostKey: hostKey.public,
    userData: cloudInit({ sshPublicKey, hostKey }),
    imageId: row.imageId,
  });
}

/** Boots the recreated server, trusting only its known host key, then felis-node. */
async function bootAgain(
  deps: WakeDeps,
  input: { asleep: Asleep; provider: VmProvider; externalId: string },
  privateKey: string,
  userId: string,
): Promise<void> {
  const row = input.asleep.machine;
  const options = deps.install.vm ?? {};
  const wait = {
    pollMs: options.pollMs ?? 5_000,
    deadline: Date.now() + (options.bootTimeoutMs ?? 15 * 60_000),
  };
  await waitForBoot(deps.db, row.id, {
    ...wait,
    provider: input.provider,
    externalId: input.externalId,
    target: {
      port: deps.install.vm?.sshPort ?? 22,
      username: vmUsername,
      privateKey,
    },
    fingerprint: row.hostKeyFingerprint ?? "",
    logger: deps.logger,
  });
  await deps.install.tunnels?.forget?.(row.id);
  const { steps } = await installOnMachine({
    ...deps,
    machineId: row.id,
    userId,
  });
  const failed = steps.find((step) => step.state === "failed");
  if (failed) throw new BootFailure(failed.detail ?? failed.key);
  const link = deps.links.of(row.id);
  await waitForLink(link, wait);
  await refreshMachine(deps.db, link, row.id, deps.logger);
}

/**
 * A wake that failed: the new server is deleted, the image kept, so it no
 * longer bills and the next click tries again. If the deletion fails too,
 * the sleep watch deletes it later.
 */
async function backToSleep(
  deps: WakeDeps,
  provider: VmProvider,
  input: { machineId: string; externalId: string },
): Promise<void> {
  try {
    await deps.install.tunnels?.forget?.(input.machineId);
    await provider.remove(input.externalId);
    update(deps.db, input.machineId, {
      state: "asleep",
      externalId: null,
      host: null,
      spawnerTokenHash: null,
    });
    closeRun(deps.db, input.machineId, new Date());
  } catch (error) {
    deps.logger?.error(
      { err: error, machineId: input.machineId },
      "A server that failed to wake could not be deleted: it still bills",
    );
  }
}

async function wake(
  deps: WakeDeps,
  asleep: Asleep,
  userId: string,
): Promise<void> {
  const row = asleep.machine;
  if (!row.keyRef || !row.workspaceId) {
    throw new AppError("MACHINE_OFFLINE", "projects:errors.machineOffline");
  }
  const provider = providerOf(
    { ...deps, options: deps.install.vm },
    asleep.account,
    userId,
  );
  const privateKey = sshPrivateKey(deps, {
    workspaceId: row.workspaceId,
    keyRef: row.keyRef,
    userId,
  });
  const name = hostnameOf(row.name);
  let created: VmServer | undefined;
  try {
    created = await recreate(deps, provider, asleep, privateKey, name);
    update(deps.db, row.id, {
      state: "offline",
      externalId: created.externalId,
      host: created.host,
      port: deps.install.vm?.sshPort ?? 22,
    });
    openRun(deps.db, row.id, new Date());
    await bootAgain(
      deps,
      { asleep, provider, externalId: created.externalId },
      privateKey,
      userId,
    );
  } catch (error) {
    if (created !== undefined) {
      await backToSleep(deps, provider, {
        machineId: row.id,
        externalId: created.externalId,
      });
    } else {
      // The provider may have made the server before the reply was lost.
      await removeOrphan(provider, {
        name,
        machineId: row.id,
        logger: deps.logger,
      });
    }
    if (error instanceof BootFailure) {
      throw new AppError("VM_BOOT_FAILED", "machines:errors.vmBootFailed", {
        params: { detail: error.message },
        cause: error,
      });
    }
    throw error;
  }
  // Awake, the server holds the work now: its next sleep must capture it
  // afresh, even if the old image cannot be deleted yet.
  // One left by an earlier sleep goes first: only one can be noted.
  await removeStaleImage(deps, provider, row.id);
  const left = staleImageOf(deps.db, row.id);
  if (left !== null) {
    deps.logger?.error(
      { machineId: row.id, imageId: left },
      "An old machine image must be deleted at the provider: felis lets go of it",
    );
  }
  update(deps.db, row.id, { imageId: null, staleImageId: row.imageId });
  deps.logger?.info({ machineId: row.id }, "Machine woken from its image");
  await removeStaleImage(deps, provider, row.id);
}

/**
 * Wakes the project's machine if it is asleep (D-149), as the person who
 * clicked; nothing for any other machine.
 */
export async function wakeMachine(
  deps: WakeDeps,
  machineId: string,
  userId: string,
): Promise<void> {
  const pending = waking.get(machineId);
  if (pending) return pending;
  const asleep = asleepMachineOf(deps.db, machineId);
  if (!asleep) return;
  const run = wake(deps, asleep, userId).finally(() => {
    waking.delete(machineId);
  });
  waking.set(machineId, run);
  return run;
}
