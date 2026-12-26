import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import {
  type Connection,
  Server,
  type Session,
  type TcpipBindInfo,
} from "ssh2";
import { nodeTunnelPort } from "./machine-tunnels.ts";
import { nodeRelease } from "./ssh-install.ts";
import { newEd25519Pair } from "./ssh-keys.ts";
import { fingerprintOf } from "./ssh-probe.ts";
import {
  commandReply,
  type TestSshOptions,
  type TestSshReply,
} from "./ssh-testing-options.ts";

export type { TestSshOptions } from "./ssh-testing-options.ts";

/** A real SSH server in memory, accepting one client key and answering our commands. */
export type TestSshServer = {
  port: number;
  hostKey: Buffer;
  fingerprint: string;
  /** The client's private key, to put in a vault. */
  clientKey: string;
  /** Every command the client ran, in order. */
  commands: string[];
  /** Every file received over SFTP, by absolute path. */
  files: Map<string, { data: Buffer; mode: number }>;
  /** Every reverse forward the client asked for, in order. */
  forwards: TcpipBindInfo[];
  /** Every TCP connection accepted by the server, refused handshakes included. */
  connections: number;
  /** Opens a channel to the client, as a connection on a forwarded port would. */
  openForwarded(): Promise<Duplex>;
  close(): Promise<void>;
};

type Reply = TestSshReply;
type TestState = {
  commands: string[];
  files: Map<string, { data: Buffer; mode: number }>;
  nodeInstalled: boolean;
  forwards: TcpipBindInfo[];
  connections: number;
};

/** SFTP's STATUS_CODE.OK: written out, the ssh2 named export is not seen by Vite. */
const statusOk = 0;

function keyBlob(publicKey: string): Buffer {
  const base64 = publicKey.trim().split(/\s+/)[1] ?? "";
  return Buffer.from(base64, "base64");
}

function expectedSha(options: TestSshOptions): string {
  return (options.architecture ?? "x86_64") === "aarch64"
    ? nodeRelease.aarch64.sha256
    : nodeRelease.x86_64.sha256;
}

function answer(
  options: TestSshOptions,
  state: TestState,
  command: string,
): Reply {
  state.commands.push(command);
  const override = commandReply(options, command);
  if (override !== undefined) return override;
  const arch = options.architecture ?? "x86_64";
  if (command === "uname -sm") return { output: `Linux ${arch}\n`, code: 0 };
  if (command === "uname -m") return { output: `${arch}\n`, code: 0 };
  if (command.includes("/etc/os-release")) {
    return {
      output: 'PRETTY_NAME="Ubuntu 24.04.1 LTS"\nID=ubuntu\n',
      code: 0,
    };
  }
  if (command.startsWith("docker version")) {
    return { output: "27.3.1\n", code: 0 };
  }
  if (command === 'loginctl show-user "$USER" -p Linger') {
    const linger = options.linger ?? true;
    return { output: `Linger=${linger ? "yes" : "no"}\n`, code: 0 };
  }
  if (command === "id -un") return { output: "dev\n", code: 0 };
  if (command === 'printf %s "$HOME"') {
    return { output: options.home ?? "/home/dev", code: 0 };
  }
  if (command.startsWith("docker info")) {
    return { output: "27.3.1\n", code: 0 };
  }
  if (command === "~/.felis-node/node/bin/node --version") {
    return {
      output: state.nodeInstalled ? `v${nodeRelease.version}\n` : "",
      code: state.nodeInstalled ? 0 : 127,
    };
  }
  if (command === "systemctl --user is-active felis-node") {
    const active = options.serviceActive ?? false;
    return { output: active ? "active\n" : "", code: active ? 0 : 3 };
  }
  if (command.startsWith("sha256sum ")) {
    const path = command.slice("sha256sum ".length);
    return {
      output: `${options.sha256 ?? expectedSha(options)}  ${path}\n`,
      code: 0,
    };
  }
  if (command.startsWith("tar ")) {
    state.nodeInstalled = true;
    return { output: "", code: 0 };
  }
  if (
    command.startsWith("mkdir ") ||
    command.startsWith("curl ") ||
    command.startsWith("rm ") ||
    command.startsWith("systemctl ") ||
    command.startsWith("cloud-init ")
  ) {
    return { output: "", code: 0 };
  }
  return { output: "", code: 127 };
}

/** Keeps received files in memory; the client's writeFile sends OPEN, WRITE then CLOSE. */
function attachSftp(session: Session, state: TestState): void {
  session.on("sftp", (accept) => {
    const channel = accept();
    const open = new Map<
      number,
      { path: string; chunks: Buffer[]; mode: number }
    >();
    let next = 0;
    channel.on("OPEN", (reqId, path, _flags, attrs) => {
      const handle = Buffer.alloc(4);
      handle.writeUInt32BE(next, 0);
      open.set(next, {
        path,
        chunks: [],
        mode: typeof attrs.mode === "number" ? attrs.mode : 0o644,
      });
      next += 1;
      channel.handle(reqId, handle);
    });
    channel.on("WRITE", (reqId, handle, _offset, data) => {
      const file = open.get(handle.readUInt32BE(0));
      if (file) file.chunks.push(data);
      channel.status(reqId, statusOk);
    });
    channel.on("FSETSTAT", (reqId, handle, attrs) => {
      const file = open.get(handle.readUInt32BE(0));
      if (file && typeof attrs.mode === "number") file.mode = attrs.mode;
      channel.status(reqId, statusOk);
    });
    channel.on("CLOSE", (reqId, handle) => {
      const id = handle.readUInt32BE(0);
      const file = open.get(id);
      if (file) {
        state.files.set(file.path, {
          data: Buffer.concat(file.chunks),
          mode: file.mode,
        });
      }
      open.delete(id);
      channel.status(reqId, statusOk);
    });
  });
}

/** Answers one authenticated connection: commands, files and reverse forwards. */
function serveConnection(
  connection: Connection,
  options: TestSshOptions,
  state: TestState,
  accepted: Buffer,
): void {
  connection.on("error", () => {});
  connection.on("request", (accept, reject, name, info) => {
    if (name === "tcpip-forward") {
      state.forwards.push(info);
      accept?.();
      return;
    }
    if (name === "cancel-tcpip-forward") {
      accept?.();
      return;
    }
    reject?.();
  });
  connection.on("authentication", (context) => {
    if (context.method === "publickey" && context.key.data.equals(accepted)) {
      context.accept();
    } else {
      context.reject();
    }
  });
  connection.on("ready", () => {
    connection.on("session", (accept) => {
      const session = accept();
      session.on("exec", (acceptExec, _reject, info) => {
        const stream = acceptExec();
        const reply = answer(options, state, info.command);
        stream.write(reply.output);
        if (reply.stall === true) return;
        stream.exit(reply.code);
        stream.end();
      });
      attachSftp(session, state);
    });
  });
}
/** Opens a channel to the client, as an incoming connection on a forwarded port would. */
function openForwarded(
  current: () => Connection | undefined,
): () => Promise<Duplex> {
  return () =>
    new Promise((resolve, reject) => {
      const connection = current();
      if (!connection) {
        reject(new Error("No SSH client is connected"));
        return;
      }
      connection.forwardOut(
        "127.0.0.1",
        nodeTunnelPort,
        "127.0.0.1",
        45_678,
        (error, channel) =>
          error ? reject(error) : resolve(channel as Duplex),
      );
    });
}
/** Stops accepting and closes every connection, so a restart on the same port works. */
function closeServer(
  server: Server,
  active: Set<Connection>,
): () => Promise<void> {
  return () =>
    new Promise<void>((resolve) => {
      for (const connection of active) connection.end();
      server.close(() => resolve());
    });
}

export async function startTestSshServer(
  options: TestSshOptions = {},
): Promise<TestSshServer> {
  const hostKey = options.hostKey ?? newEd25519Pair();
  const clientKey = options.clientKey ?? newEd25519Pair();
  const accepted = keyBlob(clientKey.public);
  const state: TestState = {
    commands: [],
    files: new Map(),
    nodeInstalled: false,
    forwards: [],
    connections: 0,
  };
  let current: Connection | undefined;
  const active = new Set<Connection>();
  const server = new Server({ hostKeys: [hostKey.private] }, (connection) => {
    (
      connection as Connection & { setNoDelay?: (noDelay: boolean) => void }
    ).setNoDelay?.(true);
    state.connections += 1;
    active.add(connection);
    connection.on("close", () => {
      active.delete(connection);
      if (current === connection) current = undefined;
    });
    serveConnection(connection, options, state, accepted);
    connection.on("ready", () => {
      current = connection;
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(options.port ?? 0, "127.0.0.1", resolve),
  );
  const { port } = server.address() as AddressInfo;
  const hostKeyBlob = keyBlob(hostKey.public);
  return {
    port,
    hostKey: hostKeyBlob,
    fingerprint: fingerprintOf(hostKeyBlob),
    clientKey: clientKey.private,
    commands: state.commands,
    files: state.files,
    forwards: state.forwards,
    get connections() {
      return state.connections;
    },
    openForwarded: openForwarded(() => current),
    close: closeServer(server, active),
  };
}
