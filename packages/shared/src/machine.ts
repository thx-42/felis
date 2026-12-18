import { z } from "zod";
import { spawnerResultSchemas } from "./spawner-result.ts";

/** What a machine has, as the spawner describes it. */
export const machineDescriptionSchema =
  spawnerResultSchemas["machine.describe"];

/** What a machine uses now, sampled by the spawner. */
export const machineUsageSchema = spawnerResultSchemas["machine.usage"];

/** The VM providers felis knows (D-149). */
export const vmProviderKindSchema = z.enum(["hetzner", "digitalocean", "boat"]);

/** A place where projects' environments run, such as this server. */
export const machineSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["local", "ssh", "device"]),
  /** "asleep": a provider's server kept as a disk image, woken by starting a project (D-149). */
  state: z.enum(["online", "offline", "asleep"]),
  description: machineDescriptionSchema.nullable(),
  usage: machineUsageSchema.nullable(),
  /** An SSH server's address, port and user; null for "this server". */
  host: z.string().nullable(),
  port: z.number().int().min(1).max(65_535).nullable(),
  username: z.string().nullable(),
  /** OpenSSH's form, such as "SHA256:…"; the server's identity once confirmed. */
  hostKeyFingerprint: z.string().nullable(),
  /** The workspace whose vault holds the machine's key. */
  workspaceId: z.string().nullable(),
  reservedMemoryBytes: z.number().int().nonnegative(),
  /** The provider account that created it, and that provider; null otherwise. */
  vmAccountId: z.string().nullable(),
  vmKind: vmProviderKindSchema.nullable(),
  updatedAt: z.string(),
});

/** Whether this server's own machine answers: without it, no Docker, so no computers. */
export const dockerStatusSchema = z.object({ available: z.boolean() });

export const machinesSchema = z.object({
  machines: z.array(machineSchema),
  /** The paired computer this server runs on (the Mac app): shown with « Ce serveur » as one (D-289). */
  hostDeviceId: z.string().nullable(),
});

/** A code an administrator shows to a computer, and when it stops working (D-174). */
export const machinePairingSchema = z.object({
  code: z.string(),
  expiresAt: z.string(),
});

/** What a computer running felis-node sends to exchange its code for a token. */
export const devicePairSchema = z.strictObject({
  code: z.string().min(1).max(20),
  name: z.string().trim().min(1).max(100),
  os: z.string().max(100),
  arch: z.string().max(40),
});

/** The machine a code created, and the token that names it. */
export const devicePairedSchema = z.object({
  machineId: z.string(),
  token: z.string(),
});

/** One step of felis-node's installation, as it happens. */
export const installStepSchema = z.object({
  key: z.enum(["system", "linger", "docker", "node", "upload", "service"]),
  state: z.enum(["running", "done", "failed"]),
  /** The technical detail, when a step failed. */
  detail: z.string().optional(),
});

export const installResultSchema = z.object({
  steps: z.array(installStepSchema),
});

export type InstallStep = z.infer<typeof installStepSchema>;
export type InstallResult = z.infer<typeof installResultSchema>;

/** What the probe of an SSH server found, before it is added. */
export const sshProbeResultSchema = z.object({
  /** OpenSSH's form, "SHA256:…": the human checks it before adding. */
  fingerprint: z.string(),
  os: z.string(),
  arch: z.string(),
  /** The Docker server version; null when Docker is absent. */
  docker: z.string().nullable(),
});

export const sshMachineCreatedSchema = z.object({ machine: machineSchema });

export type SshProbeResult = z.infer<typeof sshProbeResultSchema>;
export type Machine = z.infer<typeof machineSchema>;
export type Machines = z.infer<typeof machinesSchema>;
export type MachineDescription = z.infer<typeof machineDescriptionSchema>;
export type MachineUsage = z.infer<typeof machineUsageSchema>;
export type MachinePairing = z.infer<typeof machinePairingSchema>;
export type DevicePair = z.infer<typeof devicePairSchema>;
export type DevicePaired = z.infer<typeof devicePairedSchema>;
