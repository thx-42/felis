import { workflowGraphSchema } from "@felis/shared";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { intakeSource } from "../db/intake.ts";
import { workflowRun } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { intakeView, updateIntake } from "../library/intake-settings.ts";
import type { Mail } from "../proactive/imap.ts";
import type { BackfillCursor } from "../proactive/imap-backfill.ts";
import { saveSensor } from "../proactive/sensor-store.ts";
import { createSensorWatch } from "../proactive/sensor-watch.ts";
import { type ReaderScene, readerScene } from "./testing-people-docs.ts";

let scene: ReaderScene;
afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

function mail(uid: number, subject: string): Mail {
  return {
    uid,
    messageId: `<old-${uid}@example.test>`,
    from: "Atelier Fictif <compta@example.test>",
    to: "demo@example.test",
    subject,
    date: "2025-03-01T09:00:00.000Z",
    text: `${subject} — Atelier Fictif F-${uid}`,
    attachments: [],
  };
}

function failingBatch(): Mail[] {
  let failed = false;
  const withFile = (uid: number): Mail => {
    const text = Buffer.from(`Facture ${uid} — Atelier Fictif`);
    return {
      ...mail(uid, `Facture ${uid}`),
      attachments: [
        {
          filename: `facture-${uid}.txt`,
          contentType: "text/plain",
          size: text.length,
          read: async () => {
            if (uid === 2 && !failed) {
              failed = true;
              throw new Error("transient");
            }
            return text;
          },
        },
      ],
    };
  };
  return [withFile(1), withFile(2), withFile(3)];
}

function setUp() {
  const { server, ws, humanId } = scene;
  const { sensor } = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    {
      name: "Billing",
      config: {
        kind: "imap",
        host: "imap.example.test",
        port: 993,
        secure: true,
        user: "demo@example.test",
        password: "synthetic",
        mailbox: "INBOX",
        everyMinutes: 5,
      },
    },
  );
  const graph = workflowGraphSchema.parse({
    nodes: [
      { id: "mail", type: "mail", config: { sensor: sensor.id } },
      { id: "read", type: "quarantine", config: { agent: "moka" } },
    ],
    edges: [{ from: "mail", to: "read" }],
  });
  server.workflows.save(
    { workspaceId: ws, memberId: humanId },
    { name: "Mails", description: "", graph, active: true },
  );
  return sensor.id;
}

test("older mails are taken back in batches from the chosen day, without firing workflows", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const sensorId = setUp();
  const config = intakeView(server, ws).config;
  updateIntake(server, ws, {
    ...config,
    sensorId,
    mail: "all",
    mailSince: "2025-01-01",
  });
  const calls: { cursor: BackfillCursor | null; since: Date }[] = [];
  const batches = [[mail(9, "Relance")], [mail(4, "Facture")]];
  let clock = new Date("2026-12-20T10:00:00Z");
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => clock,
    fetchMail: async () => ({
      state: { uidValidity: "1", lastUid: 10 },
      mails: [],
    }),
    fetchOldMail: async (_connection, cursor, since) => {
      calls.push({ cursor, since });
      const mails = batches[calls.length - 1] ?? [];
      return {
        cursor: { uidValidity: "1", before: mails[0]?.uid ?? 1 },
        mails,
        done: calls.length >= batches.length,
      };
    },
  });
  const tick = async () => {
    await watch.tick();
    clock = new Date(clock.getTime() + 10 * 60_000);
  };
  await tick();
  expect(intakeView(server, ws)).toMatchObject({
    pending: 1,
    backfill: { since: "2025-01-01", seen: 1, done: false },
  });
  await tick();
  await tick();
  expect(calls).toEqual([
    { cursor: null, since: new Date("2025-01-01T00:00:00Z") },
    { cursor: { uidValidity: "1", before: 9 }, since: expect.any(Date) },
  ]);
  expect(intakeView(server, ws)).toMatchObject({
    pending: 2,
    backfill: { seen: 2, done: true },
  });
  expect(server.db.select().from(workflowRun).all()).toEqual([]);
  updateIntake(server, ws, {
    ...intakeView(server, ws).config,
    mailSince: "2024-06-01",
  });
  expect(intakeView(server, ws).backfill).toEqual({
    since: "2024-06-01",
    seen: 0,
    done: false,
  });
  await tick();
  expect(calls.at(-1)?.cursor).toBeNull();
});

test("a failed older mail keeps the backfill cursor and its successes are not duplicated", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const sensorId = setUp();
  updateIntake(server, ws, {
    ...intakeView(server, ws).config,
    sensorId,
    mail: "all",
    mailSince: "2025-01-01",
  });
  const batch = failingBatch();
  const cursors: (BackfillCursor | null)[] = [];
  let clock = new Date("2026-12-20T10:00:00Z");
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => clock,
    fetchMail: async () => ({
      state: { uidValidity: "1", lastUid: 10 },
      mails: [],
    }),
    fetchOldMail: async (_connection, cursor) => {
      cursors.push(cursor);
      return {
        cursor: { uidValidity: "1", before: 1 },
        mails: batch,
        done: true,
      };
    },
  });
  const tick = async () => {
    await watch.tick();
    clock = new Date(clock.getTime() + 10 * 60_000);
  };
  await tick();
  expect(intakeView(server, ws).backfill).toEqual({
    since: "2025-01-01",
    seen: 0,
    done: false,
  });
  await tick();
  expect(cursors).toEqual([null, null]);
  expect(intakeView(server, ws).backfill).toEqual({
    since: "2025-01-01",
    seen: 3,
    done: true,
  });
  const sources = server.db
    .select()
    .from(intakeSource)
    .all()
    .filter((row) => row.origin === `mail:${sensorId}`);
  expect(sources).toHaveLength(6);
});
