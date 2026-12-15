import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { sensor } from "../db/schema.ts";
import { saveSensor } from "./sensor-store.ts";
import { createSensorWatch } from "./sensor-watch.ts";
import { workspaceWithMoka } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

function imapConfig(user: string) {
  return {
    kind: "imap" as const,
    host: "imap.example.test",
    port: 993,
    secure: true,
    user,
    password: "s3cret",
    mailbox: "INBOX",
    everyMinutes: 5 as const,
  };
}

function sensorRow(id: string) {
  return server.db.select().from(sensor).where(eq(sensor.id, id)).get();
}

test("a hanging sensor times out without blocking a healthy one in the same tick", async () => {
  server = await createSignedInApp();
  const { ws } = await workspaceWithMoka(server);
  const slow = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    { name: "Lente", config: imapConfig("slow@example.test") },
  );
  const fast = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    { name: "Rapide", config: imapConfig("fast@example.test") },
  );
  const clock = new Date("2026-12-07T10:00:00Z");
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => clock,
    sensorTimeoutMs: 50,
    fetchMail: async (connection) => {
      if (connection.user === "slow@example.test") {
        return new Promise(() => {});
      }
      return { state: { uidValidity: "7", lastUid: 3 }, mails: [] };
    },
  });
  const started = Date.now();
  await watch.tick();
  expect(Date.now() - started).toBeLessThan(1000);
  expect(sensorRow(slow.sensor.id)).toMatchObject({
    error: "SENSOR_TIMEOUT",
    checkedAt: clock,
  });
  expect(sensorRow(fast.sensor.id)).toMatchObject({
    state: { uidValidity: "7", lastUid: "3" },
    error: null,
    checkedAt: clock,
  });
});
