// The real felis behind the relay, and a phone linked by its owner.
import { once } from "node:events";
import type { Server } from "node:http";
import type { Duplex } from "node:stream";
import { createAdaptorServer } from "@hono/node-server";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { createArtifact } from "../artifacts/artifact-store.ts";
import { mobileClientId } from "../auth/auth.ts";
import { session } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createRelay, type Relay } from "./relay.ts";
import {
  addressOf,
  ask,
  type FakeRelay,
  get,
  phoneWith,
  send,
  startFakeRelay,
} from "./testing.ts";

const origin = "http://localhost:8787";
const phonePage = "http://localhost:4321";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let relay: Relay;
let far: FakeRelay;
let web: Server;

beforeEach(async () => {
  far = await startFakeRelay();
});

afterEach(async () => {
  relay.stop();
  far.stop();
  web.close();
  vi.useRealTimers();
  await server.cleanup();
});

const connected = () => addressOf(relay);
const phone = (key: string, raw?: Duplex) => phoneWith(far, key, raw);

async function linkedPhone() {
  server = await createSignedInApp({
    relay: async ({ db, dataDir }) => {
      relay = await createRelay({
        db,
        dataDir,
        origin,
        relayUrl: far.url,
        logger: { info: () => {}, warn: () => {} },
      });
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
  return { shown, key: String(key), token: String(token) };
}

test("a phone's key lives as long as its session, and no longer", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  const { shown, key, token } = await linkedPhone();
  const { key: unused } = await connected();
  // A picture of the QR code opens nothing once it served.
  expect((await send(await phone(shown), "/api/health")).status).toBe(401);
  // Long after the QR codes, only the phone that signed in still gets in.
  vi.setSystemTime(Date.now() + 60 * 60_000);
  const raw = await far.call();
  const socket = await phone(key, raw);
  expect((await send(socket, "/api/health")).status).toBe(200);
  expect((await send(await phone(unused), "/api/health")).status).toBe(401);

  server.db.delete(session).where(eq(session.token, token)).run();
  socket.resume();
  const cut = once(raw, "end");
  vi.advanceTimersByTime(10_000);
  await cut;
  expect((await send(await phone(key), "/api/health")).status).toBe(401);
});

test("an artifact runs on the phone's own address, not the computer's", async () => {
  const { key } = await linkedPhone();
  const { ws } = await workspaceWithMoka(server);
  const { slug } = createArtifact(server.db, {
    workspaceId: ws,
    kind: "app",
    title: "App",
    visibility: "public",
    authorMemberId: null,
    threadId: null,
    ownerUserId: null,
    files: [{ path: "index.html", content: "<script src='app.js'></script>" }],
  });
  const at = { host: "localhost:4321" };
  const path = `/api/public/artifacts/${slug}`;
  const { contentUrl } = JSON.parse(
    (await get(await phone(key), path, at)).toString(),
  );
  const { bytes, headers } = await ask(await phone(key), {
    path: contentUrl,
    headers: at,
  });
  // Its scripts come from there, and its calls go to the page around it.
  expect(headers["content-security-policy"]).toContain(
    `script-src 'unsafe-inline' 'unsafe-eval' ${phonePage}/`,
  );
  expect(bytes.toString()).toContain(`parentOrigin = "${phonePage}"`);
  expect(bytes.toString()).not.toContain(origin);
});

test("a phone that tries too often does not use up the others' attempts", async () => {
  const { key } = await linkedPhone();
  const knock = async (from: string) => {
    const body = { client_id: mobileClientId };
    return (await send(await phone(from), "/api/auth/device/code", body))
      .status;
  };
  const answers = [];
  for (let at = 0; at < 11; at++) answers.push(await knock(key));
  expect(answers.at(-1)).toBe(429);
  expect(await knock((await connected()).key)).toBe(200);
});
