import { randomBytes } from "node:crypto";
import type { CreateVmMachine, VmMachineStep, VmSize } from "@felis/shared";
import type { Logger } from "pino";
import ssh2 from "ssh2";
import type { Database } from "../../db/database.ts";
import { newId } from "../../db/id.ts";
import { machine } from "../../db/schema.ts";
import { AppError } from "../../errors.ts";
import type { createVault } from "../../vault/vault.ts";
import {
  installOnMachine,
  type MachineInstallDeps,
} from "../install-on-machine.ts";
import { sshPrivateKey } from "../ssh-key.ts";
import { newEd25519Pair } from "../ssh-keys.ts";
import { fingerprintOf } from "../ssh-probe.ts";
import { findVmAccount, providerOf, type VmAccountRow } from "./accounts.ts";
import { cloudInit, vmUsername } from "./cloud-init.ts";
import { removeOrphan } from "./orphans.ts";
import type { VmProvider, VmServer } from "./provider.ts";
import { BootFailure, waitForBoot } from "./vm-boot.ts";
import { openRun } from "./vm-hours.ts";

type Deps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  logger?: Logger | undefined;
  install: MachineInstallDeps;
};

// `utils` is not seen as a named export when Node loads ssh2 (CommonJS).
const { utils } = ssh2;

export type HostKey = {
  private: string;
  public: string;
  fingerprint: string;
};

/** The internal vault's name for a server's host key, kept to wake it with the same one. */
export function hostKeySecret(machineId: string): string {
  return `machine-host-${machineId}`;
}

/** The size's hourly price where the server is made, kept on the machine (D-138). */
export function priceOf(
  sizes: VmSize[],
  size: string,
  region: string | undefined,
): { hourlyPrice: number; currency: string } | undefined {
  const found = sizes.find((entry) => entry.id === size);
  const price =
    found?.prices.find((entry) => entry.region === region) ?? found?.prices[0];
  return (
    found && price && { hourlyPrice: price.hourly, currency: found.currency }
  );
}

/** The OpenSSH public line of a private key, to authorize it on the server. */
export function publicLineOf(privateKey: string): string {
  const parsed = utils.parseKey(privateKey);
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!key || key instanceof Error) {
    throw new AppError("SSH_UNREACHABLE", "machines:errors.unreachable", {
      cause: key,
    });
  }
  return `${key.type} ${key.getPublicSSH().toString("base64")} felis`;
}

/** A host key generated here: its fingerprint is known before the server exists (D-149). */
export function newHostKey(): HostKey {
  const pair = newEd25519Pair();
  const blob = Buffer.from(pair.public.split(/\s+/)[1] ?? "", "base64");
  return { ...pair, fingerprint: fingerprintOf(blob) };
}

/** A provider's server name (RFC 1123): the machine's name, made unique. */
export function hostnameOf(name: string): string {
  const slug = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return `felis-${slug || "machine"}-${randomBytes(3).toString("hex")}`;
}

type Placed = {
  request: CreateVmMachine;
  account: VmAccountRow;
  port: number;
  region: string | undefined;
  price: ReturnType<typeof priceOf>;
};

function saveMachine(
  db: Database,
  input: Placed,
  server: { externalId: string; host: string | null; fingerprint: string },
): string {
  const now = new Date();
  const id = newId();
  db.insert(machine)
    .values({
      id,
      name: input.request.name,
      kind: "ssh",
      state: "offline",
      host: server.host,
      port: input.port,
      username: vmUsername,
      keyRef: input.request.keyRef,
      hostKeyFingerprint: server.fingerprint,
      workspaceId: input.account.workspaceId,
      vmAccountId: input.account.id,
      externalId: server.externalId,
      size: input.request.size,
      region: input.region ?? null,
      hourlyPrice: input.price?.hourlyPrice ?? null,
      currency: input.price?.currency ?? null,
      updatedAt: now,
      createdAt: now,
    })
    .run();
  return id;
}

/** Waits for the server; a failure becomes the step's detail, the machine is kept. */
async function bootStep(
  deps: Deps,
  machineId: string,
  wait: Parameters<typeof waitForBoot>[2],
): Promise<VmMachineStep> {
  try {
    await waitForBoot(deps.db, machineId, wait);
    return { key: "boot", state: "done" };
  } catch (error) {
    if (!(error instanceof BootFailure || error instanceof AppError)) {
      throw error;
    }
    deps.logger?.warn(
      { err: error, machineId },
      "A provider's new server did not boot",
    );
    return { key: "boot", state: "failed", detail: error.message };
  }
}

/**
 * Creates a server at the account's provider, with felis's user, key and
 * host key, then keeps it as an SSH machine and installs felis-node
 * (D-149). Steps are reported like the installation's.
 */
export async function createVmMachine(
  deps: Deps,
  request: CreateVmMachine,
  userId: string,
): Promise<{ machineId: string; steps: VmMachineStep[] }> {
  const options = deps.install.vm ?? {};
  const account = findVmAccount(deps.db, request.accountId);
  const provider: VmProvider = providerOf(
    { ...deps, options },
    account,
    userId,
  );
  const privateKey = sshPrivateKey(deps, {
    workspaceId: account.workspaceId,
    keyRef: request.keyRef,
    userId,
  });
  const sshPublicKey = publicLineOf(privateKey);
  const hostKey = newHostKey();
  const region = request.region ?? account.region ?? undefined;
  const price = priceOf(await provider.sizes(), request.size, region);
  const name = hostnameOf(request.name);
  let created: VmServer;
  try {
    created = await provider.create({
      name,
      size: request.size,
      region,
      sshPublicKey,
      hostKey: hostKey.public,
      userData: cloudInit({ sshPublicKey, hostKey }),
    });
  } catch (error) {
    // The provider may have made the server before the reply was lost.
    await removeOrphan(provider, { name, logger: deps.logger });
    throw error;
  }
  const port = options.sshPort ?? 22;
  let machineId: string;
  try {
    machineId = saveMachine(
      deps.db,
      { request, account, port, region, price },
      { ...created, fingerprint: hostKey.fingerprint },
    );
  } catch (error) {
    await removeOrphan(provider, {
      name,
      externalId: created.externalId,
      logger: deps.logger,
    });
    throw error;
  }
  // felis's own secret, in its internal vault: a wake reuses it (D-149).
  deps.vault.set(
    account.workspaceId,
    hostKeySecret(machineId),
    JSON.stringify({ private: hostKey.private, public: hostKey.public }),
  );
  openRun(deps.db, machineId, new Date());
  const steps: VmMachineStep[] = [{ key: "create", state: "done" }];
  const boot = await bootStep(deps, machineId, {
    provider,
    externalId: created.externalId,
    target: { port, username: vmUsername, privateKey },
    fingerprint: hostKey.fingerprint,
    pollMs: options.pollMs ?? 5_000,
    deadline: Date.now() + (options.bootTimeoutMs ?? 15 * 60_000),
    logger: deps.logger,
  });
  steps.push(boot);
  if (boot.state === "failed") return { machineId, steps };
  const installed = await installOnMachine({ ...deps, machineId, userId });
  return { machineId, steps: [...steps, ...installed.steps] };
}
