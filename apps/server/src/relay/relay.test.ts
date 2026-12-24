import { createHash, randomBytes, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import { connect, type TLSSocket } from "node:tls";
import type { RelayAddress } from "@felis/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type WebSocket from "ws";
import { createWebSocketStream, WebSocketServer } from "ws";
import { maxMessageBytes } from "./link.ts";
import { createRelay, type Relay } from "./relay.ts";

const origin = "http://localhost:8787";
const quiet = { info: () => {}, warn: () => {} };
const phonePage = "http://localhost:4321";

let dataDir: string;
let web: Server;
let relay: Relay;
let relayServer: Server;
let relayUrl: string;
let proofs: string[];
let control: WebSocket | undefined;
let waiting: Map<string, (socket: WebSocket) => void>;

/** The instance's side of PROTOCOL.md; the real relay has its own tests. */
function serveRelay(): Server {
  const server = createServer();
  const sockets = new WebSocketServer({
    server,
    maxPayload: maxMessageBytes,
  });
  sockets.on("connection", (socket, { url = "" }) => {
    if (url === "/v1/instance") {
      socket.once("message", (proof) => {
        proofs.push(proof.toString());
        control = socket;
        socket.send("ready");
      });
      socket.send(randomBytes(32));
      return;
    }
    waiting.get(url.replace("/v1/accept/", ""))?.(socket);
  });
  return server;
}

async function listen(server: Server): Promise<number> {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
}

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "felis-relay-"));
  proofs = [];
  waiting = new Map();
  relayServer = serveRelay();
  relayUrl = `ws://127.0.0.1:${await listen(relayServer)}`;
  web = createServer((incoming, response) => {
    if (incoming.url === "/big")
      return response.end(Buffer.alloc(3_000_000, 7));
    response.end(JSON.stringify(incoming.rawHeaders));
  });
  relay = await createRelay({
    dataDir,
    origin,
    relayUrl,
    logger: quiet,
  });
});

afterEach(async () => {
  relay.stop();
  relayServer.closeAllConnections();
  relayServer.close();
  web.close();
  await rm(dataDir, { recursive: true, force: true });
});

async function connected(): Promise<RelayAddress> {
  await vi.waitFor(() => expect(relay.state().status).toBe("connected"));
  const address = relay.address();
  if (address === null) throw new Error("no address while connected");
  return address;
}

/** The phone's end: raw bytes joined to the instance by the relay. */
async function call(): Promise<Duplex> {
  const ticket = randomBytes(8).toString("hex");
  const answered = new Promise<WebSocket>((resolve) =>
    waiting.set(ticket, resolve),
  );
  control?.send(ticket);
  return createWebSocketStream(await answered);
}

async function secure(raw: Duplex): Promise<TLSSocket> {
  const socket = connect({ socket: raw, rejectUnauthorized: false });
  await once(socket, "secureConnect");
  return socket;
}

async function get(socket: TLSSocket, path: string, headers = {}) {
  const asked = request({ createConnection: () => socket, path, headers });
  asked.end();
  const [response] = await once(asked, "response");
  const chunks: Buffer[] = [];
  for await (const chunk of response) chunks.push(chunk);
  return Buffer.concat(chunks);
}

test("a phone with the access key reaches the web server as if at home", async () => {
  relay.start(web);
  const { key } = await connected();
  const socket = await secure(await call());
  socket.write(Buffer.from(key, "base64url"));
  const seen = await get(socket, "/", {
    host: "localhost:4321",
    origin: phonePage,
    "x-forwarded-for": "203.0.113.9",
  });
  const headers: string[] = JSON.parse(seen.toString());
  expect(headers).toContain("localhost:8787");
  expect(headers).toContain(origin);
  expect(headers.join()).not.toMatch(/4321|203\.0\.113/);
});

test("a large page arrives whole, and its bytes stay hidden from the relay", async () => {
  relay.start(web);
  const { key } = await connected();
  const raw = await call();
  const passed: Buffer[] = [];
  raw.on("data", (chunk: Buffer) => passed.push(chunk));
  const socket = await secure(raw);
  socket.write(Buffer.from(key, "base64url"));
  const page = await get(socket, "/big");
  expect(page.equals(Buffer.alloc(3_000_000, 7))).toBe(true);
  expect(Buffer.concat(passed).includes(Buffer.alloc(64, 7))).toBe(false);
});

test("the relay itself, without the access key, gets nothing", async () => {
  relay.start(web);
  await connected();
  const served = vi.fn();
  web.on("request", served);
  const raw = await call();
  const socket = await secure(raw);
  socket.on("error", () => {});
  socket.write(randomBytes(32));
  socket.write("GET / HTTP/1.1\r\nhost: localhost\r\n\r\n");
  await once(raw, "end");
  expect(served).not.toHaveBeenCalled();
});

test("the id is the hash of the key the phone will see, and survives a restart", async () => {
  relay.start(web);
  const { id, key } = await connected();
  const socket = await secure(await call());
  const der = socket.getPeerCertificate().raw;
  const spki = new X509Certificate(der).publicKey.export({
    format: "der",
    type: "spki",
  });
  expect(createHash("sha256").update(spki).digest("base64url")).toBe(id);
  relay.stop();
  relay = await createRelay({
    dataDir,
    origin,
    relayUrl,
    logger: quiet,
  });
  relay.start(web);
  expect(await connected()).toMatchObject({ id, key });
});

test("another relay, or none, is a setting that is kept", async () => {
  relay.start(web);
  await connected();
  await relay.configure({ enabled: false, url: null });
  expect(relay.state().status).toBe("off");
  expect(relay.address()).toBeNull();
  const own = `ws://localhost:${new URL(relayUrl).port}`;
  await relay.configure({ enabled: true, url: own });
  expect((await connected()).url).toBe(own);
  relay.stop();
  relay = await createRelay({
    dataDir,
    origin,
    relayUrl,
    logger: quiet,
  });
  expect(relay.state()).toMatchObject({ enabled: true, url: own });
});

test("an instance with an https address calls no relay", async () => {
  relay = await createRelay({
    dataDir,
    origin: "https://felis.example.com",
    relayUrl,
    logger: quiet,
  });
  relay.start(web);
  expect(relay.state().status).toBe("direct");
  expect(proofs).toEqual([]);
});
