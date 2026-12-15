import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { VapidKeys } from "@block65/webcrypto-web-push";
import pino from "pino";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { pushSubscription, user } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { createPresence } from "../presence/presence.ts";
import { createPusher, type PushNotice } from "./pusher.ts";
import { loadVapid } from "./vapid.ts";

const notice: PushNotice = {
  title: "Nouveau message",
  body: "Minou vous a écrit.",
  url: "/chat/42",
  tag: "run/42",
};

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let dataDir: string;
let vapid: VapidKeys;

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];

beforeEach(async () => {
  database = await createTestDatabase();
  dataDir = await mkdtemp(join(tmpdir(), "felis-vapid-"));
  vapid = await loadVapid(dataDir, "https://felis.example.test");
});

afterEach(async () => {
  await database.cleanup();
  await rm(dataDir, { recursive: true, force: true });
});

function seedUser(db: Database): string {
  const userId = newId();
  const now = new Date();
  db.insert(user)
    .values({
      id: userId,
      name: "Teo",
      email: "teo@users.felis.invalid",
      handle: "teo",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return userId;
}

async function clientKeys(): Promise<{ p256dh: string; auth: string }> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  return {
    p256dh: Buffer.from(
      await crypto.subtle.exportKey("raw", pair.publicKey),
    ).toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
}

function seedSubscription(
  db: Database,
  userId: string,
  endpoint: string,
  keys: { p256dh: string; auth: string },
) {
  db.insert(pushSubscription)
    .values({ id: newId(), userId, endpoint, ...keys, createdAt: new Date() })
    .run();
}

test("sends to every subscription and forgets a gone endpoint", async () => {
  const db = database.db;
  const userId = seedUser(db);
  const liveEndpoint = "https://push.example.test/send/live";
  const goneEndpoint = "https://push.example.test/send/gone";
  seedSubscription(db, userId, liveEndpoint, await clientKeys());
  seedSubscription(db, userId, goneEndpoint, await clientKeys());

  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push({ url, init: init ?? {} });
    return new Response(null, {
      status: url === goneEndpoint ? 410 : 201,
    });
  };
  const pusher = createPusher({
    db,
    vapid,
    logger: pino({ level: "silent" }),
    fetch: fetchImpl,
    lookup: publicLookup,
  });

  await pusher.notifyUser(userId, notice);

  expect(calls.map((call) => call.url).sort()).toEqual(
    [liveEndpoint, goneEndpoint].sort(),
  );
  for (const call of calls) {
    const headers = new Headers(call.init.headers);
    expect(call.init.signal).toBeInstanceOf(AbortSignal);
    expect(call.init.method).toBe("post");
    expect(headers.get("authorization")).toMatch(/^vapid t=/);
    expect(headers.get("content-encoding")).toBe("aes128gcm");
    expect(headers.get("ttl")).toBe("3600");
    const body = call.init.body;
    expect(body).toBeInstanceOf(Uint8Array);
    if (body instanceof Uint8Array) {
      expect(body.byteLength).toBeGreaterThanOrEqual(4096);
    }
  }

  const remaining = db.select().from(pushSubscription).all();
  expect(remaining.map((row) => row.endpoint)).toEqual([liveEndpoint]);
});

test("do not disturb sends nothing", async () => {
  const db = database.db;
  const userId = seedUser(db);
  seedSubscription(
    db,
    userId,
    "https://push.example.test/send/live",
    await clientKeys(),
  );
  createPresence(db).choose(userId, "dnd");
  let sent = 0;
  const counting: typeof fetch = async () => {
    sent += 1;
    return new Response(null, { status: 201 });
  };
  await createPusher({
    db,
    vapid,
    logger: pino({ level: "silent" }),
    fetch: counting,
    lookup: publicLookup,
  }).notifyUser(userId, notice);
  expect(sent).toBe(0);
});

test("does not deliver to a loopback or privately resolved endpoint", async () => {
  const db = database.db;
  const userId = seedUser(db);
  seedSubscription(
    db,
    userId,
    "https://127.0.0.1/send/local",
    await clientKeys(),
  );
  seedSubscription(
    db,
    userId,
    "https://push.example.test/send/private",
    await clientKeys(),
  );
  let sent = 0;
  const counting: typeof fetch = async () => {
    sent += 1;
    return new Response(null, { status: 201 });
  };
  await createPusher({
    db,
    vapid,
    logger: pino({ level: "silent" }),
    fetch: counting,
    lookup: async () => [{ address: "10.0.0.5", family: 4 }],
  }).notifyUser(userId, notice);
  expect(sent).toBe(0);
  expect(db.select().from(pushSubscription).all()).toHaveLength(2);
});

test("a failing service never makes notifyUser reject", async () => {
  const db = database.db;
  const userId = seedUser(db);
  seedSubscription(
    db,
    userId,
    "https://push.example.test/send/live",
    await clientKeys(),
  );
  const failing: typeof fetch = () => Promise.reject(new Error("offline"));
  const pusher = createPusher({
    db,
    vapid,
    logger: pino({ level: "silent" }),
    fetch: failing,
    lookup: publicLookup,
  });

  await expect(pusher.notifyUser(userId, notice)).resolves.toBeUndefined();
  expect(db.select().from(pushSubscription).all()).toHaveLength(1);
});
