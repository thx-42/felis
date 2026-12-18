import {
  dockerStatusSchema,
  installResultSchema,
  type Machine,
  machinesSchema,
  z,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { machine, vmAccount } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { isInstanceAdmin } from "../machines/admin.ts";
import { hostDeviceId } from "../machines/host-device.ts";
import {
  installOnMachine,
  type MachineInstallDeps,
} from "../machines/install-on-machine.ts";
import { localMachineId } from "../machines/local-machine.ts";
import { sshPrivateKey } from "../machines/ssh-key.ts";
import {
  probeSsh,
  type SshProbe,
  type SshTarget,
} from "../machines/ssh-probe.ts";
import { removeMachine } from "../machines/vm/remove-machine.ts";
import type { createVault } from "../vault/vault.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

export type { MachineInstallDeps } from "../machines/install-on-machine.ts";

type MachineRow = typeof machine.$inferSelect;

const sshTargetFields = {
  workspaceId: z.string().min(1),
  /** A host name or an IP address. */
  host: z.string().trim().min(1).max(253),
  port: z.number().int().min(1).max(65_535).default(22),
  username: z
    .string()
    .min(1)
    .max(32)
    .regex(/^[a-z_][a-z0-9_-]*$/),
  keyRef: z.string().regex(/^\{\{vault:[a-z0-9][a-z0-9_-]{0,63}\}\}$/),
};

const sshProbeSchema = z.strictObject(sshTargetFields);

const createSshMachineSchema = z.strictObject({
  ...sshTargetFields,
  name: z.string().trim().min(1).max(100),
  /** The fingerprint the human confirmed after the probe. */
  fingerprint: z.string().regex(/^SHA256:[A-Za-z0-9+/]{43}$/),
});

/** `vmKind` is the kind of the row's provider account, when it has one. */
export function toMachine(
  row: MachineRow,
  vmKind: Machine["vmKind"] = null,
): Machine {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    state: row.state,
    description: row.description,
    usage: row.usage,
    host: row.host,
    port: row.port,
    username: row.username,
    hostKeyFingerprint: row.hostKeyFingerprint,
    workspaceId: row.workspaceId,
    reservedMemoryBytes: row.reservedMemoryBytes,
    vmAccountId: row.vmAccountId,
    vmKind: row.vmAccountId === null ? null : vmKind,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function requireAdmin(db: Database, userId: string): void {
  if (!isInstanceAdmin(db, userId)) {
    throw new AppError("INSTANCE_ADMIN_ONLY", "machines:errors.adminOnly");
  }
}

/** The key is resolved from the workspace's vault only now, for this connection. */
function targetOf(
  deps: { db: Database; vault: ReturnType<typeof createVault> },
  input: z.infer<typeof sshProbeSchema>,
  userId: string,
): SshTarget {
  return {
    host: input.host,
    port: input.port,
    username: input.username,
    privateKey: sshPrivateKey(deps, { ...input, userId }),
  };
}

function saveSshMachine(
  db: Database,
  input: z.infer<typeof createSshMachineSchema>,
  probe: SshProbe,
): Machine {
  const now = new Date();
  const row = db
    .insert(machine)
    .values({
      id: newId(),
      name: input.name,
      kind: "ssh",
      state: probe.docker ? "online" : "offline",
      host: input.host,
      port: input.port,
      username: input.username,
      keyRef: input.keyRef,
      hostKeyFingerprint: probe.fingerprint,
      workspaceId: input.workspaceId,
      updatedAt: now,
      createdAt: now,
    })
    .returning()
    .get();
  return toMachine(row);
}

/** Open to everyone signed in: it only tells whether computers can run. */
function dockerRoute(db: Database) {
  return new Hono<SessionEnv>().get("/instance/docker", (context) => {
    const local = db
      .select({ state: machine.state })
      .from(machine)
      .where(eq(machine.id, localMachineId))
      .get();
    return context.json(
      dockerStatusSchema.parse({ available: local?.state !== "offline" }),
    );
  });
}

/** Instance administration: every machine of this felis (D-136). */
export function machineRoutes(
  db: Database,
  vault: ReturnType<typeof createVault>,
  logger?: Logger,
  {
    machineInstall: install,
    hostLinkFile,
  }: {
    machineInstall?: MachineInstallDeps | undefined;
    hostLinkFile?: string | undefined;
  } = {},
) {
  return new Hono<SessionEnv>()
    .route("/", dockerRoute(db))
    .get("/instance/machines", async (context) => {
      requireAdmin(db, context.var.userId);
      const rows = db
        .select({ machine, kind: vmAccount.kind })
        .from(machine)
        .leftJoin(vmAccount, eq(machine.vmAccountId, vmAccount.id))
        .orderBy(machine.createdAt)
        .all();
      const host = await hostDeviceId(hostLinkFile);
      const linked = rows.some(
        (row) => row.machine.id === host && row.machine.kind === "device",
      );
      return context.json(
        machinesSchema.parse({
          machines: rows.map((row) => toMachine(row.machine, row.kind)),
          hostDeviceId: linked ? host : null,
        }),
      );
    })
    .post(
      "/instance/machines/ssh/probe",
      jsonBody(sshProbeSchema),
      async (context) => {
        requireAdmin(db, context.var.userId);
        const input = context.req.valid("json");
        return context.json(
          await probeSsh(targetOf({ db, vault }, input, context.var.userId), {
            ...(logger && { logger }),
          }),
        );
      },
    )
    .post(
      "/instance/machines/ssh",
      jsonBody(createSshMachineSchema),
      async (context) => {
        requireAdmin(db, context.var.userId);
        const input = context.req.valid("json");
        const probe = await probeSsh(
          targetOf({ db, vault }, input, context.var.userId),
          {
            expectFingerprint: input.fingerprint,
            ...(logger && { logger }),
          },
        );
        return context.json({ machine: saveSshMachine(db, input, probe) }, 201);
      },
    )
    .post("/instance/machines/:machineId/install", async (context) => {
      requireAdmin(db, context.var.userId);
      const result = await installOnMachine({
        db,
        vault,
        logger,
        install: install ?? {},
        machineId: context.req.param("machineId"),
        userId: context.var.userId,
      });
      return context.json(installResultSchema.parse(result));
    })
    .delete("/instance/machines/:machineId", async (context) => {
      requireAdmin(db, context.var.userId);
      await removeMachine(
        { db, vault, logger, install: install ?? {} },
        context.req.param("machineId"),
        context.var.userId,
      );
      return context.body(null, 204);
    });
}
