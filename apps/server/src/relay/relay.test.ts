import { createHash, randomBytes, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type WebSocket from "ws";
import { createTestDatabase } from "../db/testing.ts";
import { createRelay, type Relay } from "./relay.ts";
import {
  addressOf,
  type FakeRelay,
  get,
  phoneWith,
  secure,
  send,
  startFakeRelay,
} from "./testing.ts";

const origin = "http://localhost:8787";
const quiet = { info: () => {}, warn: () => {} };
const phonePage = "http://localhost:4321";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let dataDir: string;
let web: Server;
let relay: Relay;
let far: FakeRelay;

function newRelay(own = origin): Promise<Relay> {
  return createRelay({
    db: database.db,
    dataDir,
    origin: own,
    relayUrl: far.url,
    logger: quiet,
  });
}

beforeEach(async () => {
  database = await createTestDatabase();
  dataDir = await mkdtemp(join(tmpdir(), "felis-relay-"));
  far = await startFakeRelay();
  web = createServer((incoming, response) => {
    if (incoming.url === "/big")
      return response.end(Buffer.alloc(3_000_000, 7));
    response.end(JSON.stringify(incoming.rawHeaders));
  });
  relay = await newRelay();
});

afterEach(async () => {
  relay.stop();
  far.stop();
  web.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await database.cleanup();
  await rm(dataDir, { recursive: true, force: true });
});

const connected = () => addressOf(relay);
const phone = (key: string, raw?: Duplex) => phoneWith(far, key, raw);

test("a phone with the access key reaches the web server as if at home", async () => {
  relay.start(web);
  const { key } = await connected();
  const socket = await phone(key);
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
  const raw = await far.call();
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

test("whatever a hostile relay sends, felis stays up and serves nothing", async () => {
  relay.start(web);
  const { key } = await connected();
  const served = vi.fn();
  web.on("request", served);
  for (let round = 0; round < 60; round++) {
    const raw = await far.call();
    // Noise, noise that starts like TLS, then a cut at any moment.
    if (round % 2) raw.write(Buffer.from([22, 3, 1, 2, 0, 1]));
    raw.write(randomBytes(round * 50));
    if (round % 3 === 0) raw.destroy();
    far.control?.send(randomBytes(20).toString("latin1"));
  }
  expect(served).not.toHaveBeenCalled();
  expect((await send(await phone(key), "/")).status).toBe(200);
});

test("the id is the hash of the key the phone will see, and survives a restart", async () => {
  relay.start(web);
  const { id } = await connected();
  const socket = await secure(await far.call());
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
  const own = `ws://localhost:${new URL(far.url).port}`;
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
  expect(far.proofs).toEqual([]);
});

test("a slow line is not a dead one", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  relay.start(web);
  const raw = await connected().then(far.call);
  const socket = await phone(relay.address()?.key ?? "", raw);
  // The relay reads no further than a phone on a weak network can take: the
  // answer to a ping waits behind the bytes sent before it.
  far.tunnel?.pause();
  vi.advanceTimersByTime(75_000);
  far.tunnel?.resume();
  expect((await send(socket, "/")).status).toBe(200);
  // Longer than any relay would wait: nobody is there.
  far.tunnel?.pause();
  vi.advanceTimersByTime(120_000);
  const closed = once(far.tunnel as WebSocket, "close");
  far.tunnel?.resume();
  await closed;
});

/** Lets the sockets work while the clocks stand still. */
async function until(done: () => boolean) {
  while (!done()) await new Promise((resolve) => setImmediate(resolve));
}

test("two copies of an instance do not push each other out every second", async () => {
  relay.start(web);
  await connected();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.spyOn(Math, "random").mockReturnValue(1);
  for (const wait of [1_000, 2_000, 4_000]) {
    far.control?.terminate();
    await until(() => relay.state().status === "connecting");
    vi.advanceTimersByTime(wait - 1);
    // Not dialing yet.
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1);
    await until(() => relay.state().status === "connected");
  }
});
