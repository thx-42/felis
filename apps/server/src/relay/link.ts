import type { Duplex } from "node:stream";
import type { Logger } from "pino";
import WebSocket, { createWebSocketStream } from "ws";
import type { RelayIdentity } from "./identity.ts";
import type { Tunnels } from "./tunnel.ts";

const pingMs = 30_000;
const handshakeTimeout = 10_000;
const firstRetryMs = 1_000;
const lastRetryMs = 60_000;
const ticketPattern = /^[\w-]{1,64}$/;

/** The relay refuses longer messages: it holds each one whole. */
export const maxMessageBytes = 1024 * 1024;
const pieceBytes = 64 * 1024;

/** TLS hands over a large file's bytes at once: they leave in pieces. */
function inPieces(stream: Duplex): Duplex {
  const write = stream._write.bind(stream);
  stream._write = (chunk: Buffer, encoding, done) => {
    const from = (at: number) => (error?: Error | null) => {
      if (error || at >= chunk.length) return done(error);
      write(
        chunk.subarray(at, at + pieceBytes),
        encoding,
        from(at + pieceBytes),
      );
    };
    from(0)();
  };
  return stream;
}

function dial(url: string, maxPayload: number): WebSocket {
  const socket = new WebSocket(url, {
    handshakeTimeout,
    maxPayload,
    // What passes is encrypted: compressing it only costs.
    perMessageDeflate: false,
    headers: { "user-agent": "felis" },
  });
  // The relay, and every box on the way, forget a silent connection.
  let alive = true;
  const timer = setInterval(() => {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (!alive) return socket.terminate();
    alive = false;
    socket.ping();
  }, pingMs);
  socket.on("pong", () => {
    alive = true;
  });
  // The close that follows is what counts. Unheard, any error stops felis.
  socket.on("error", () => {});
  socket.once("close", () => clearInterval(timer));
  return socket;
}

/** Waits at a relay for the phones, and comes back whenever it is cut. */
export function openRelayLink(input: {
  url: string;
  identity: RelayIdentity;
  tunnels: Tunnels;
  logger: Pick<Logger, "info" | "warn">;
}) {
  const { url, identity, tunnels, logger } = input;
  const { host } = new URL(url);
  let control: WebSocket | undefined;
  let connected = false;
  let stopped = false;
  let failures = 0;
  let timer: NodeJS.Timeout | undefined;

  function answer(ticket: string): void {
    if (!ticketPattern.test(ticket)) return;
    const socket = dial(`${url}/v1/accept/${ticket}`, maxMessageBytes);
    tunnels.add(inPieces(createWebSocketStream(socket)));
  }

  function hear(data: WebSocket.RawData, isBinary: boolean): void {
    if (isBinary) {
      const challenge = Buffer.isBuffer(data) ? data : Buffer.alloc(0);
      control?.send(identity.prove(host, challenge));
      return;
    }
    const text = data.toString();
    if (connected) answer(text);
    else if (text === "ready") {
      connected = true;
      failures = 0;
      logger.info({ relay: host }, "Relay connected");
    }
  }

  function connect(): void {
    let reason: unknown;
    control = dial(`${url}/v1/instance`, 1024);
    control.on("message", hear);
    control.on("error", (error) => {
      reason = error;
    });
    control.once("close", () => {
      const wasConnected = connected;
      connected = false;
      if (stopped) return;
      // Said once: the relay may be away for hours.
      if (wasConnected || failures === 0) {
        logger.warn({ relay: host, err: reason }, "Relay away: trying again");
      }
      const wait = Math.min(lastRetryMs, firstRetryMs * 2 ** failures);
      failures = Math.min(failures + 1, 10);
      // Spread out: a relay that restarts gets every instance back at once.
      timer = setTimeout(connect, wait * (0.5 + Math.random() / 2));
      timer.unref();
    });
  }

  connect();
  return {
    isConnected: () => connected,
    stop(): void {
      stopped = true;
      clearTimeout(timer);
      control?.terminate();
    },
  };
}

export type RelayLink = ReturnType<typeof openRelayLink>;
