import { setTimeout as sleep } from "node:timers/promises";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../../db/database.ts";
import { machine } from "../../db/schema.ts";
import { AppError } from "../../errors.ts";
import { exec, openSsh, type SshTarget } from "../ssh-probe.ts";
import type { VmProvider } from "./provider.ts";

export type BootWait = {
  provider: VmProvider;
  externalId: string;
  /** Everything but the host, which the provider gives once the server runs. */
  target: Omit<SshTarget, "host">;
  fingerprint: string;
  pollMs: number;
  deadline: number;
  logger?: Logger | undefined;
};

/** A boot that did not finish: its detail is shown on the step. */
export class BootFailure extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "BootFailure";
  }
}

function late(wait: BootWait): boolean {
  return Date.now() >= wait.deadline;
}

/** Looks at the server until it runs with a public address. */
async function addressOf(wait: BootWait): Promise<string> {
  for (;;) {
    const status = await wait.provider.status(wait.externalId);
    if (status.state === "running" && status.host !== null) {
      return status.host;
    }
    if (late(wait)) {
      throw new BootFailure(`server ${wait.externalId} is ${status.state}`);
    }
    await sleep(wait.pollMs);
  }
}

/**
 * Connects once SSH answers with the expected host key, then waits for
 * cloud-init to finish (Docker installed, linger on). A different key is
 * refused at once: never trusted (D-149).
 */
async function cloudInitDone(wait: BootWait, host: string): Promise<void> {
  for (;;) {
    try {
      const { client } = await openSsh(
        { ...wait.target, host },
        {
          expectFingerprint: wait.fingerprint,
          timeoutMs: Math.max(1_000, Math.min(10_000, wait.pollMs * 4)),
        },
      );
      try {
        const done = await exec(client, "cloud-init status --wait", {
          timeoutMs: Math.max(1_000, wait.deadline - Date.now()),
        });
        // 2 means done with recoverable errors: the install checks what matters.
        if (done.code !== 0 && done.code !== 2) {
          throw new BootFailure(done.stdout.trim() || `exit ${done.code}`);
        }
        return;
      } finally {
        client.end();
      }
    } catch (error) {
      if (!(error instanceof AppError && error.code === "SSH_UNREACHABLE")) {
        throw error;
      }
      if (late(wait)) throw new BootFailure(`no SSH answer from ${host}`);
      await sleep(wait.pollMs);
    }
  }
}

/** Waits for a new server to run, keeps its address, then for SSH and cloud-init. */
export async function waitForBoot(
  db: Database,
  machineId: string,
  wait: BootWait,
): Promise<void> {
  const host = await addressOf(wait);
  db.update(machine)
    .set({ host, updatedAt: new Date() })
    .where(eq(machine.id, machineId))
    .run();
  await cloudInitDone(wait, host);
  db.update(machine)
    .set({ state: "online", updatedAt: new Date() })
    .where(eq(machine.id, machineId))
    .run();
}
