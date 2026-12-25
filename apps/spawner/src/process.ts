import { type Duplex, Writable } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import type Docker from "dockerode";
import WebSocket from "ws";
import { failed } from "./docker-runtime.ts";
import {
  type SeatTarget,
  seatContainer,
  seatPlaces,
  startDesktop,
} from "./seats.ts";
import { serverSocket } from "./server-socket.ts";

const MAX_TEXT_CHARS = 4000;
const DESTROY_AFTER_MS = 5000;

export type ProcessOpenInput = SeatTarget & {
  spawnerUrl: string;
  token: string;
  sessionId: string;
  /** It shows something: the seat's desktop is started first. */
  desktop: boolean;
  command: string[];
  env: Record<string, string>;
};

type Demux = (stream: Duplex, stdout: Writable, stderr: Writable) => void;

function sink(write: (chunk: Buffer) => void): Writable {
  return new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      callback();
    },
  });
}

/**
 * Joins one stream to a socket: `attach` sends what the stream writes, binary
 * frames from the socket feed its standard input, and the two ends stop each
 * other. No frame or environment is ever logged.
 */
function relayStream(
  stream: Duplex,
  socket: WebSocket,
  attach: (send: (data: Buffer | string) => void) => void,
): void {
  const send = (data: Buffer | string) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(data);
  };
  attach(send);

  socket.on("message", (data, isBinary) => {
    if (!isBinary) return;
    const chunk = Array.isArray(data)
      ? Buffer.concat(data)
      : Buffer.isBuffer(data)
        ? data
        : Buffer.from(new Uint8Array(data));
    stream.write(chunk);
  });

  stream.once("end", () => {
    if (socket.readyState === WebSocket.OPEN) socket.close(1000);
  });
  stream.once("error", () => {
    if (socket.readyState === WebSocket.OPEN) socket.close(1011, "process");
  });

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    if (stream.writableEnded || stream.destroyed) return;
    stream.end();
    const timer = setTimeout(() => {
      if (!stream.destroyed) stream.destroy();
    }, DESTROY_AFTER_MS);
    timer.unref();
    stream.once("close", () => clearTimeout(timer));
    stream.once("end", () => clearTimeout(timer));
  };
  socket.on("close", stop);
  socket.on("error", stop);
}

/**
 * Relays one process: its standard output becomes binary frames, its standard
 * error text frames, and binary frames from the socket feed its standard input.
 */
export function relayProcess(
  stream: Duplex,
  socket: WebSocket,
  demux: Demux,
): void {
  relayStream(stream, socket, (send) => {
    const stdout = sink((chunk) => send(chunk));
    // A letter with an accent may be cut between two chunks.
    const decoder = new StringDecoder("utf8");
    const stderr = sink((chunk) => {
      const text = decoder.write(chunk);
      for (let start = 0; start < text.length; start += MAX_TEXT_CHARS) {
        send(text.slice(start, start + MAX_TEXT_CHARS));
      }
    });
    demux(stream, stdout, stderr);
  });
}

/**
 * Relays a raw byte stream, such as a TCP connection (D-170): standard output
 * becomes binary frames. Standard error is not relayed: a refused connection
 * ends the stream, which closes the socket and tells the server.
 */
export function relayBytes(
  stream: Duplex,
  socket: WebSocket,
  demux: Demux,
): void {
  relayStream(stream, socket, (send) => {
    demux(
      stream,
      sink((chunk) => send(chunk)),
      sink(() => undefined),
    );
  });
}

/**
 * Relays a terminal: a pseudo-terminal writes stdout and stderr as one stream,
 * so every chunk is a binary frame and binary frames feed its input.
 */
export function relayTty(stream: Duplex, socket: WebSocket): void {
  relayStream(stream, socket, (send) => {
    stream.on("data", (chunk: Buffer) => send(chunk));
  });
}

/** Its children carry it too: a wrapper such as `npx` leaves none behind. */
const MARK = "FELIS_PROCESS";
const killMarked = `for dir in /proc/[0-9]*; do
  if grep -qzx "${MARK}=$1" "$dir/environ" 2>/dev/null; then
    kill -9 "\${dir#/proc/}" 2>/dev/null
  fi
done
exit 0`;

/** Closing its input is not enough for a process that does not listen to it. */
async function killProcess(
  container: Docker.Container,
  user: string,
  sessionId: string,
): Promise<void> {
  const exec = await container.exec({
    Cmd: ["sh", "-c", killMarked, "sh", sessionId],
    User: user,
  });
  await exec.start({ Detach: true });
}

/**
 * Starts a command in the computer as the seat's MCP user, then joins its input and
 * output to the socket the server waits for on `sessionId`.
 */
export async function openProcess(
  docker: Docker,
  input: ProcessOpenInput,
): Promise<void> {
  const container = await seatContainer(docker, input);
  if (input.desktop) await startDesktop(docker, container, input.seat);
  const places = seatPlaces(input.seat);
  const environment = [
    ...places.mcpEnv,
    ...Object.entries(input.env).map(([key, value]) => `${key}=${value}`),
    `${MARK}=${input.sessionId}`,
  ];
  let stream: Duplex;
  try {
    const exec = await container.exec({
      Cmd: input.command,
      User: places.mcpUser,
      WorkingDir: places.mcpHome,
      Env: environment,
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
    });
    stream = await exec.start({ hijack: true, stdin: true });
  } catch (error) {
    throw failed("opening the process", error);
  }
  const url = `${input.spawnerUrl}/process/${encodeURIComponent(input.sessionId)}`;
  let socket: WebSocket;
  try {
    socket = await serverSocket(url, input.token, "Process");
  } catch (error) {
    stream.destroy();
    throw error;
  }
  socket.once("close", () => {
    setTimeout(() => {
      // Gone with its computer: nothing is left to kill.
      killProcess(container, places.mcpUser, input.sessionId).catch(
        () => undefined,
      );
    }, DESTROY_AFTER_MS).unref();
  });
  relayProcess(stream, socket, (source, stdout, stderr) =>
    docker.modem.demuxStream(source, stdout, stderr),
  );
}
