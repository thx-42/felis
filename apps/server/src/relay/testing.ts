import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer, type RequestOptions, request } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { connect, type TLSSocket } from "node:tls";
import type { RelayAddress } from "@felis/shared";
import { vi } from "vitest";
import type WebSocket from "ws";
import { createWebSocketStream, WebSocketServer } from "ws";
import { maxMessageBytes } from "./link.ts";
import type { Relay } from "./relay.ts";

/** The instance's side of PROTOCOL.md; the real relay has its own tests. */
export async function startFakeRelay() {
  const waiting = new Map<string, (socket: WebSocket) => void>();
  const server = createServer();
  const relay = {
    url: "",
    proofs: [] as string[],
    /** Where the instance waits. */
    control: undefined as WebSocket | undefined,
    /** The relay's end of the last tunnel. */
    tunnel: undefined as WebSocket | undefined,
    /** The phone's end: raw bytes joined to the instance by the relay. */
    async call(): Promise<Duplex> {
      const ticket = randomBytes(8).toString("hex");
      const answered = new Promise<WebSocket>((resolve) =>
        waiting.set(ticket, resolve),
      );
      relay.control?.send(ticket);
      relay.tunnel = await answered;
      // An instance that cuts is often what a test wants: no error to report.
      return createWebSocketStream(relay.tunnel).on("error", () => {});
    },
    stop(): void {
      server.closeAllConnections();
      server.close();
    },
  };
  const sockets = new WebSocketServer({ server, maxPayload: maxMessageBytes });
  sockets.on("connection", (socket, { url = "" }) => {
    if (url === "/v1/instance") {
      socket.once("message", (proof) => {
        relay.proofs.push(proof.toString());
        relay.control = socket;
        socket.send("ready");
      });
      socket.send(randomBytes(32));
      return;
    }
    waiting.get(url.replace("/v1/accept/", ""))?.(socket);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  relay.url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return relay;
}

export type FakeRelay = Awaited<ReturnType<typeof startFakeRelay>>;

/** The phone's end of a tunnel: TLS to the instance, then HTTP in it. */
export async function secure(raw: Duplex): Promise<TLSSocket> {
  const socket = connect({ socket: raw, rejectUnauthorized: false });
  socket.on("error", () => {});
  await once(socket, "secureConnect");
  return socket;
}

export async function ask(
  socket: TLSSocket,
  options: RequestOptions,
  body?: string,
) {
  const asked = request({ createConnection: () => socket, ...options });
  // Cut after its answer, a connection kept open still reports it here.
  asked.on("error", () => {});
  asked.end(body);
  const [response] = await once(asked, "response");
  const bytes = Buffer.concat(await response.toArray());
  const { statusCode: status, headers } = response;
  return { status, headers, bytes };
}

export async function send(socket: TLSSocket, path: string, body?: unknown) {
  const method = body === undefined ? "GET" : "POST";
  // Kept open after the answer, as a web view does.
  const headers = {
    "content-type": "application/json",
    connection: "keep-alive",
  };
  const options = { path, method, headers };
  const { status, bytes } = await ask(socket, options, JSON.stringify(body));
  return { status, body: bytes.length ? JSON.parse(bytes.toString()) : null };
}

export const get = async (socket: TLSSocket, path: string, headers = {}) =>
  (await ask(socket, { path, headers })).bytes;

/** What a QR code says once the instance waits at its relay. */
export async function addressOf(relay: Relay): Promise<RelayAddress> {
  await vi.waitFor(() => {
    if (relay.state().status !== "connected") throw new Error("not connected");
  });
  const address = relay.address();
  if (address === null) throw new Error("no address while connected");
  return address;
}

/** A connection of the phone that scanned the QR code holding `key`. */
export async function phoneWith(
  far: FakeRelay,
  key: string,
  raw?: Duplex,
): Promise<TLSSocket> {
  const socket = await secure(raw ?? (await far.call()));
  socket.write(Buffer.from(key, "base64url"));
  return socket;
}
