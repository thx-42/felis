import { once } from "node:events";
import { type Duplex, PassThrough } from "node:stream";
import type Docker from "dockerode";
import type WebSocket from "ws";
import {
  DriverError,
  failed,
  notFound,
  statusCodeOf,
} from "./docker-runtime.ts";
import { containerName } from "./names.ts";
import { relayBytes } from "./process.ts";
import { serverSocket } from "./server-socket.ts";

export type ScreenInput = {
  spawnerUrl: string;
  token: string;
  computerId: string;
  sessionId: string;
};

/**
 * Runs inside the computer, whose image has Node: joins its standard input
 * and output to the VNC port. A computer that just started opens that port a
 * few seconds later, so it tries again for 20 seconds.
 */
const vncRelay = `
const net = require("node:net");
const deadline = Date.now() + 20000;
const open = () => {
  const vnc = net.connect(5900, "127.0.0.1");
  const refused = (error) => {
    if (Date.now() < deadline) return setTimeout(open, 250);
    process.stderr.write(error.message);
    process.exit(1);
  };
  vnc.once("error", refused);
  vnc.once("connect", () => {
    vnc.off("error", refused);
    vnc.on("error", () => process.exit(1));
    vnc.on("close", () => process.exit(0));
    process.stdin.pipe(vnc).pipe(process.stdout);
  });
};
open();
`;

async function startRelay(docker: Docker, computerId: string): Promise<Duplex> {
  try {
    const exec = await docker.getContainer(containerName(computerId)).exec({
      Cmd: ["node", "-e", vncRelay],
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
    });
    return await exec.start({ hijack: true, stdin: true });
  } catch (error) {
    if (statusCodeOf(error) === 404) throw notFound(computerId);
    throw failed("opening the computer's screen", error);
  }
}

/**
 * Joins a screen session: the computer's VNC port, piped to a socket to the
 * server for this session. It goes through Docker exec, not the computers'
 * network: on a Mac the spawner runs outside Docker and cannot reach it.
 */
export async function openScreen(
  docker: Docker,
  input: ScreenInput,
): Promise<void> {
  const stream = await startRelay(docker, input.computerId);
  const screen = new PassThrough();
  const errors = new PassThrough();
  docker.modem.demuxStream(stream, screen, errors);
  stream.once("end", () => screen.end());
  stream.once("close", () => screen.end());
  let socket: WebSocket;
  try {
    // A VNC server speaks first: its greeting proves the screen is there.
    await once(screen, "readable");
    if (screen.readableLength === 0) {
      const reason = errors.read()?.toString() ?? "no answer";
      throw new DriverError(
        "TIMEOUT",
        `Screen unreachable (${reason}): is the computer started?`,
      );
    }
    const url = `${input.spawnerUrl}/screen/${encodeURIComponent(input.sessionId)}`;
    socket = await serverSocket(url, input.token, "Screen");
  } catch (error) {
    stream.destroy();
    throw error;
  }
  relayBytes(stream, socket, (_source, stdout) => screen.pipe(stdout));
  // The computer stopped while the socket opened: its end was already said.
  if (stream.readableEnded || stream.destroyed) socket.close(1000);
}
