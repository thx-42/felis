import { and, eq, isNotNull } from "drizzle-orm";
import type { Logger } from "pino";
import type { Client } from "ssh2";
import type { Database } from "../db/database.ts";
import { machine } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { createVault } from "../vault/vault.ts";
import { instanceAdminId } from "./admin.ts";
import { bridge, closeClient } from "./machine-tunnel-bridge.ts";
import { sshPrivateKey } from "./ssh-key.ts";
import { openSsh, type SshTarget } from "./ssh-probe.ts";

/** The port felis-node reaches on its own machine, forwarded back to this server (D-153). */
export const nodeTunnelPort = 47_870;

export type MachineTunnels = {
  /** Opens (or keeps) the connection and reverse forward of an SSH machine. */
  ensure(machineId: string): void;
  /** Whether a machine's tunnel is up right now. */
  isOpen(machineId: string): boolean;
  /** Closes one machine's tunnel and forgets it: a VM that stops or changes host (boat). */
  forget(machineId: string): Promise<void>;
  /** Closes every connection; no reconnection after. */
  stop(): Promise<void>;
};

type Retry = { firstMs: number; maxMs: number };
type Tunnel = {
  client?: Client | undefined;
  open: boolean;
  timer?: ReturnType<typeof setTimeout> | undefined;
  connecting?: Promise<void> | undefined;
  attempt: number;
  stopped: boolean;
  disabled: boolean;
};
type State = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  serverPort: number;
  logger: Logger;
  retry: Retry;
  tunnels: Map<string, Tunnel>;
  stopped: boolean;
};
const defaultRetry: Retry = { firstMs: 5_000, maxMs: 60_000 };
function schedule(state: State, machineId: string, tunnel: Tunnel): void {
  if (state.stopped || tunnel.stopped || tunnel.disabled || tunnel.timer) {
    return;
  }
  const delay = Math.min(
    state.retry.firstMs * 2 ** tunnel.attempt,
    state.retry.maxMs,
  );
  tunnel.attempt += 1;
  tunnel.timer = setTimeout(() => {
    tunnel.timer = undefined;
    startTunnel(state, machineId, tunnel);
  }, delay);
  tunnel.timer.unref();
}

function startTunnel(state: State, machineId: string, tunnel: Tunnel): void {
  if (
    state.stopped ||
    tunnel.stopped ||
    tunnel.disabled ||
    tunnel.open ||
    tunnel.client ||
    tunnel.connecting
  ) {
    return;
  }
  let connecting: Promise<void>;
  connecting = openTunnel(state, machineId, tunnel).finally(() => {
    if (tunnel.connecting === connecting) tunnel.connecting = undefined;
  });
  tunnel.connecting = connecting;
}

/** The SSH fields of a machine, or undefined when it cannot be reached that way. */
function sshRow(state: State, machineId: string) {
  return state.db
    .select({
      host: machine.host,
      port: machine.port,
      username: machine.username,
      keyRef: machine.keyRef,
      workspaceId: machine.workspaceId,
      fingerprint: machine.hostKeyFingerprint,
    })
    .from(machine)
    .where(and(eq(machine.id, machineId), eq(machine.kind, "ssh")))
    .get();
}

type MachineRow = NonNullable<ReturnType<typeof sshRow>>;

function targetOf(state: State, row: MachineRow): SshTarget | undefined {
  if (
    !row.host ||
    row.port === null ||
    !row.username ||
    !row.keyRef ||
    !row.workspaceId ||
    !row.fingerprint
  ) {
    return undefined;
  }
  return {
    host: row.host,
    port: row.port,
    username: row.username,
    // Opened only now, for this connection, as the administrator: no one
    // clicks for a reconnection (D-155).
    privateKey: sshPrivateKey(state, {
      workspaceId: row.workspaceId,
      keyRef: row.keyRef,
      userId: instanceAdminId(state.db) ?? "",
    }),
  };
}

async function openTunnel(
  state: State,
  machineId: string,
  tunnel: Tunnel,
): Promise<void> {
  const row = sshRow(state, machineId);
  if (!row?.fingerprint) {
    state.logger.warn(
      { machineId },
      "Machine tunnel skipped: the SSH details are incomplete",
    );
    return;
  }
  try {
    const target = targetOf(state, row);
    if (!target) {
      state.logger.warn(
        { machineId },
        "Machine tunnel skipped: the SSH details are incomplete",
      );
      return;
    }
    const { client } = await openSsh(target, {
      expectFingerprint: row.fingerprint,
      logger: state.logger,
    });
    if (state.stopped || tunnel.stopped) {
      client.end();
      return;
    }
    attach(state, machineId, tunnel, client);
  } catch (error) {
    if (error instanceof AppError && error.code === "SSH_HOST_CHANGED") {
      tunnel.disabled = true;
      state.logger.warn(
        { machineId },
        "Machine tunnel refused: the host key changed",
      );
      return;
    }
    state.logger.warn(
      { err: error, machineId },
      "Machine tunnel failed: retrying",
    );
    schedule(state, machineId, tunnel);
  }
}

function attach(
  state: State,
  machineId: string,
  tunnel: Tunnel,
  client: Client,
): void {
  const previous = tunnel.client;
  if (previous !== undefined && previous !== client) {
    void closeClient(previous);
  }
  tunnel.client = client;
  tunnel.open = false;
  let lost = false;
  const lose = () => {
    if (lost) return;
    lost = true;
    if (tunnel.client !== client) return;
    tunnel.client = undefined;
    tunnel.open = false;
    if (state.stopped || tunnel.stopped) return;
    state.logger.warn({ machineId }, "Machine tunnel lost: reconnecting");
    schedule(state, machineId, tunnel);
  };
  client.on("close", lose);
  client.on("error", () => {
    client.end();
    lose();
  });
  client.on("tcp connection", (_details, accept) => {
    bridge(accept(), state.serverPort, machineId, state.logger);
  });
  client.forwardIn("127.0.0.1", nodeTunnelPort, (error) => {
    if (tunnel.client !== client) return;
    if (error) {
      state.logger.warn(
        { err: error, machineId },
        "Reverse forward refused: retrying",
      );
      client.end();
      lose();
      return;
    }
    tunnel.open = true;
    tunnel.attempt = 0;
    state.logger.info(
      { machineId, port: nodeTunnelPort },
      "Machine tunnel open",
    );
  });
}

function ensureTunnel(state: State, machineId: string): void {
  if (state.stopped) return;
  let tunnel = state.tunnels.get(machineId);
  if (!tunnel) {
    tunnel = { open: false, attempt: 0, stopped: false, disabled: false };
    state.tunnels.set(machineId, tunnel);
  }
  if (
    tunnel.stopped ||
    tunnel.disabled ||
    tunnel.open ||
    tunnel.client ||
    tunnel.timer ||
    tunnel.connecting
  ) {
    return;
  }
  startTunnel(state, machineId, tunnel);
}

async function closeTunnel(tunnel: Tunnel): Promise<void> {
  tunnel.stopped = true;
  tunnel.open = false;
  if (tunnel.timer !== undefined) {
    clearTimeout(tunnel.timer);
    tunnel.timer = undefined;
  }
  const client = tunnel.client;
  tunnel.client = undefined;
  if (client) await closeClient(client);
}

async function forgetTunnel(state: State, machineId: string): Promise<void> {
  const tunnel = state.tunnels.get(machineId);
  if (!tunnel) return;
  state.tunnels.delete(machineId);
  await closeTunnel(tunnel);
}

async function stopTunnels(state: State): Promise<void> {
  state.stopped = true;
  await Promise.all([...state.tunnels.values()].map(closeTunnel));
}

export function createMachineTunnels(input: {
  db: Database;
  vault: ReturnType<typeof createVault>;
  serverPort: number;
  logger: Logger;
  retry?: Retry;
}): MachineTunnels {
  const state: State = {
    ...input,
    retry: input.retry ?? defaultRetry,
    tunnels: new Map(),
    stopped: false,
  };
  return {
    ensure: (machineId) => ensureTunnel(state, machineId),
    isOpen: (machineId) =>
      !state.stopped && state.tunnels.get(machineId)?.open === true,
    forget: (machineId) => forgetTunnel(state, machineId),
    stop: () => stopTunnels(state),
  };
}

/** Every installed SSH machine (spawnerTokenHash set) gets its tunnel. */
export function startMachineTunnels(
  tunnels: MachineTunnels,
  db: Database,
): void {
  const installed = db
    .select({ id: machine.id })
    .from(machine)
    .where(and(eq(machine.kind, "ssh"), isNotNull(machine.spawnerTokenHash)))
    .all();
  for (const row of installed) tunnels.ensure(row.id);
}
