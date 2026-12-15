import { readFile } from "node:fs/promises";
import type { InstallResult, InstallStep } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { machine } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { createVault } from "../vault/vault.ts";
import type { MachineLinks } from "./machine-links.ts";
import { type MachineTunnels, nodeTunnelPort } from "./machine-tunnels.ts";
import { installFelisNode } from "./ssh-install.ts";
import { sshPrivateKey } from "./ssh-key.ts";
import { openSsh, type SshTarget } from "./ssh-probe.ts";
import type { VmOptions } from "./vm/accounts.ts";

/** What installing felis-node on an SSH machine needs; absent means offline. */
export type MachineInstallDeps = {
  links?: Pick<MachineLinks, "issueToken">;
  tunnels?: Pick<MachineTunnels, "ensure"> &
    Partial<Pick<MachineTunnels, "forget">>;
  /** The felis-node bundle uploaded to the machine. */
  bundlePath?: string;
  /** Where VM providers are called and how long a new server may take. */
  vm?: VmOptions;
};

/** The token was issued but the installation stopped: it must not look recognized. */
function clearSpawnerToken(db: Database, machineId: string): void {
  db.update(machine)
    .set({ spawnerTokenHash: null, updatedAt: new Date() })
    .where(eq(machine.id, machineId))
    .run();
}

/** Reads felis-node's bundle; a missing file tells the operator how to build it. */
async function readBundle(path: string): Promise<Buffer> {
  try {
    return await readFile(path);
  } catch (error) {
    if ((error as { code?: string }).code === "ENOENT") {
      throw new AppError(
        "NODE_BUNDLE_MISSING",
        "machines:errors.bundleMissing",
        { cause: error },
      );
    }
    throw error;
  }
}

/** Uploads felis-node, issues its token, then asks for the reverse tunnel; a failed step ends the report. */
export async function installOnMachine(input: {
  db: Database;
  vault: ReturnType<typeof createVault>;
  logger?: Logger | undefined;
  install: MachineInstallDeps;
  machineId: string;
  /** The administrator who clicked Install: the key is theirs to open. */
  userId: string;
}): Promise<InstallResult> {
  const row = input.db
    .select({
      host: machine.host,
      port: machine.port,
      username: machine.username,
      keyRef: machine.keyRef,
      workspaceId: machine.workspaceId,
      fingerprint: machine.hostKeyFingerprint,
    })
    .from(machine)
    .where(and(eq(machine.id, input.machineId), eq(machine.kind, "ssh")))
    .get();
  if (!row) {
    throw new AppError("MACHINE_NOT_FOUND", "projects:errors.noMachine");
  }
  const { links, tunnels, bundlePath } = input.install;
  if (
    !links ||
    !tunnels ||
    !bundlePath ||
    !row.host ||
    row.port === null ||
    !row.username ||
    !row.keyRef ||
    !row.workspaceId ||
    !row.fingerprint
  ) {
    throw new AppError("MACHINE_OFFLINE", "projects:errors.machineOffline");
  }
  const bundle = await readBundle(bundlePath);
  const target: SshTarget = {
    host: row.host,
    port: row.port,
    username: row.username,
    privateKey: sshPrivateKey(input, {
      workspaceId: row.workspaceId,
      keyRef: row.keyRef,
      userId: input.userId,
    }),
  };
  const { client } = await openSsh(target, {
    expectFingerprint: row.fingerprint,
    ...(input.logger && { logger: input.logger }),
  });
  const steps: InstallStep[] = [];
  try {
    const token = links.issueToken(input.machineId);
    try {
      await installFelisNode(
        client,
        { bundle, token, serverPort: nodeTunnelPort },
        (step) => steps.push(step),
      );
    } catch (error) {
      clearSpawnerToken(input.db, input.machineId);
      throw error;
    }
  } catch (error) {
    // A failed step is part of the report, with its detail (a command to run, say).
    if (!(error instanceof AppError && error.code === "SSH_INSTALL_FAILED")) {
      throw error;
    }
    input.logger?.warn(
      { err: error, machineId: input.machineId },
      "felis-node installation stopped at a step",
    );
    return { steps };
  } finally {
    client.end();
  }
  tunnels.ensure(input.machineId);
  return { steps };
}
