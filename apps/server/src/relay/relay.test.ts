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
import { createAdaptorServer } from "@hono/node-server";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type WebSocket from "ws";
import { createWebSocketStream, WebSocketServer } from "ws";
import { createSignedInApp } from "../api/testing.ts";
import { mobileClientId } from "../auth/auth.ts";
import { session } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { maxMessageBytes } from "./link.ts";
import { createRelay, type Relay } from "./relay.ts";

const origin = "http://localhost:8787";
const quiet = { info: () => {}, warn: () => {} };
const phonePage = "http://localhost:4321";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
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

function newRelay(own = origin, db = database.db): Promise<Relay> {
  return createRelay({ db, dataDir, origin: own, relayUrl, logger: quiet });
}

beforeEach(async () => {
  database = await createTestDatabase();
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
  relay = await newRelay();
});

afterEach(async () => {
  relay.stop();
  relayServer.closeAllConnections();
  relayServer.close();
  web.close();
  vi.useRealTimers();
  await database.cleanup();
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

async function send(socket: TLSSocket, path: string, body?: unknown) {
  const asked = request({
    createConnection: () => socket,
    path,
    method: body === undefined ? "GET" : "POST",
    // Kept open after the answer, as a web view does.
    headers: { "content-type": "application/json", connection: "keep-alive" },
  });
  asked.end(body === undefined ? undefined : JSON.stringify(body));
  const [response] = await once(asked, "response");
  const text = Buffer.concat(await response.toArray()).toString();
  return { status: response.statusCode, body: text ? JSON.parse(text) : null };
}

async function get(socket: TLSSocket, path: string, headers = {}) {
  const asked = request({ createConnection: () => socket, path, headers });
  asked.end();
  const [response] = await once(asked, "response");
  return Buffer.concat(await response.toArray());
}

/** A connection of the phone that scanned the QR code holding `key`. */
async function phone(key: string, raw?: Duplex): Promise<TLSSocket> {
  const socket = await secure(raw ?? (await call()));
  socket.on("error", () => {});
  socket.write(Buffer.from(key, "base64url"));
  return socket;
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

test("a site whose name leads to the phone's own port stays a stranger", async () => {
  relay.start(web);
  const socket = await phone((await connected()).key);
  const headers = { host: "evil.test:4321", origin: "http://evil.test:4321" };
  const seen = (await get(socket, "/", headers)).toString();
  expect(seen).toContain("http://evil.test:4321");
  expect(seen).not.toContain(origin);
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
  const socket = await phone(randomBytes(32).toString("base64url"));
  expect((await send(socket, "/")).status).toBe(401);
  expect(served).not.toHaveBeenCalled();
});

test("the id is the hash of the key the phone will see, and survives a restart", async () => {
  relay.start(web);
  const { id } = await connected();
  const socket = await secure(await call());
  const der = socket.getPeerCertificate().raw;
  const spki = new X509Certificate(der).publicKey.export({
    format: "der",
    type: "spki",
  });
  expect(createHash("sha256").update(spki).digest("base64url")).toBe(id);
  relay.stop();
  relay = await newRelay();
  relay.start(web);
  expect((await connected()).id).toBe(id);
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
  relay = await newRelay();
  expect(relay.state()).toMatchObject({ enabled: true, url: own });
});

test("an instance with an https address calls no relay", async () => {
  relay = await newRelay("https://felis.example.com");
  relay.start(web);
  expect(relay.state().status).toBe("direct");
  expect(proofs).toEqual([]);
});

/** The real felis behind the relay, and a phone linked by its owner. */
async function linkedPhone() {
  const server = await createSignedInApp({
    relay: async ({ db }) => {
      relay = await newRelay(origin, db);
      return relay;
    },
  });
  web = createAdaptorServer({ fetch: server.app.fetch }) as Server;
  relay.start(web);
  const { key: shown } = await connected();
  const socket = await phone(shown);
  const client = { client_id: mobileClientId };
  const asked = (await send(socket, "/api/auth/device/code", client)).body;
  await server.browser.get(`/api/auth/device?user_code=${asked.user_code}`);
  await server.browser.post("/api/auth/device/approve", {
    userCode: asked.user_code,
  });
  const granted = await send(socket, "/api/auth/device/token", {
    ...client,
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: asked.device_code,
  });
  expect(granted.status).toBe(200);
  const { access_token: token, relay_key: key } = granted.body;
  return { server, shown, key: String(key), token: String(token) };
}

test("a phone's key lives as long as its session, and no longer", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  const { server, shown, key, token } = await linkedPhone();
  const { key: unused } = await connected();
  // A picture of the QR code opens nothing once it served.
  expect((await send(await phone(shown), "/api/health")).status).toBe(401);
  // Long after the QR codes, only the phone that signed in still gets in.
  vi.setSystemTime(Date.now() + 60 * 60_000);
  const raw = await call();
  const socket = await phone(key, raw);
  expect((await send(socket, "/api/health")).status).toBe(200);
  expect((await send(await phone(unused), "/api/health")).status).toBe(401);

  server.db.delete(session).where(eq(session.token, token)).run();
  socket.resume();
  const cut = once(raw, "end");
  vi.advanceTimersByTime(10_000);
  await cut;
  expect((await send(await phone(key), "/api/health")).status).toBe(401);
  await server.cleanup();
});

test("a phone that tries too often does not use up the others' attempts", async () => {
  const { server, key } = await linkedPhone();
  const ask = async (from: string) => {
    const body = { client_id: mobileClientId };
    return (await send(await phone(from), "/api/auth/device/code", body))
      .status;
  };
  const answers = [];
  for (let at = 0; at < 11; at++) answers.push(await ask(key));
  expect(answers.at(-1)).toBe(429);
  expect(await ask((await connected()).key)).toBe(200);
  await server.cleanup();
});
