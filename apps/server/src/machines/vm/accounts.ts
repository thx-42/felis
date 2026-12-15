import type { VmAccount } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../../db/database.ts";
import { vmAccount } from "../../db/schema.ts";
import { AppError } from "../../errors.ts";
import type { ItemCrypto } from "../../safe/fields.ts";
import { humanItemFields, humanItemSecret } from "../../safe/human-items.ts";
import { type BoatClient, boatClient } from "./boat.ts";
import { digitaloceanProvider } from "./digitalocean.ts";
import { hetznerProvider } from "./hetzner.ts";
import type { VmProvider } from "./provider.ts";

/** Where providers are called and how long a new server may take; tests shorten both. */
export type VmOptions = {
  /** Hetzner Cloud's API base, a local fake in tests. */
  hetznerUrl?: string;
  /** DigitalOcean's API base, a local fake in tests. */
  digitaloceanUrl?: string;
  /** boat.dev's API base, a local fake in tests. */
  boatUrl?: string;
  /** The SSH port of created servers (22). */
  sshPort?: number;
  /** Between two looks at a starting server or a running action. */
  pollMs?: number;
  /** How long a new server may take to answer over SSH, cloud-init done. */
  bootTimeoutMs?: number;
  /** How long one provider call may take before it counts as unreachable. */
  requestTimeoutMs?: number;
};

export type VmAccountRow = typeof vmAccount.$inferSelect;

export function toVmAccount(row: VmAccountRow): VmAccount {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    kind: row.kind,
    name: row.name,
    apiKeyRef: row.apiKeyRef,
    region: row.region,
    size: row.size,
    sleepAfterHours: row.sleepAfterHours,
  };
}

export function findVmAccount(db: Database, id: string): VmAccountRow {
  const row = db.select().from(vmAccount).where(eq(vmAccount.id, id)).get();
  if (!row) {
    throw new AppError(
      "VM_ACCOUNT_NOT_FOUND",
      "machines:errors.vmAccountNotFound",
    );
  }
  return row;
}

type AccountDeps = {
  db: Database;
  vault: ItemCrypto;
  options?: VmOptions | undefined;
};

/** The account's API key, opened in the vault of the person who clicked (D-155). */
function apiKeyOf(
  deps: AccountDeps,
  account: VmAccountRow,
  userId: string,
): string {
  return humanItemSecret(
    humanItemFields(
      { db: deps.db, crypto: deps.vault },
      { workspaceId: account.workspaceId, userId },
      account.apiKeyRef,
    ),
  );
}

/** A boat.dev account's client (D-136): one VM per project, not a VmProvider. */
export function boatOf(
  deps: AccountDeps,
  account: VmAccountRow,
  userId: string,
): BoatClient {
  if (account.kind !== "boat") {
    throw new AppError(
      "VM_PROVIDER_UNSUPPORTED",
      "machines:errors.vmProviderUnsupported",
    );
  }
  return boatClient({
    apiKey: apiKeyOf(deps, account, userId),
    baseUrl: deps.options?.boatUrl,
    requestTimeoutMs: deps.options?.requestTimeoutMs,
  });
}

/**
 * The account's provider, its API key opened in the vault of the person who
 * clicked (D-155): only now, for these calls, never kept nor logged.
 */
export function providerOf(
  deps: AccountDeps,
  account: VmAccountRow,
  userId: string,
): VmProvider {
  if (account.kind === "boat") {
    throw new AppError(
      "VM_PROVIDER_UNSUPPORTED",
      "machines:errors.vmProviderUnsupported",
    );
  }
  const apiKey = apiKeyOf(deps, account, userId);
  if (account.kind === "digitalocean") {
    return digitaloceanProvider({
      apiKey,
      baseUrl: deps.options?.digitaloceanUrl,
      pollMs: deps.options?.pollMs,
      requestTimeoutMs: deps.options?.requestTimeoutMs,
    });
  }
  return hetznerProvider({
    apiKey,
    baseUrl: deps.options?.hetznerUrl,
    pollMs: deps.options?.pollMs,
    requestTimeoutMs: deps.options?.requestTimeoutMs,
  });
}
