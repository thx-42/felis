import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { intakeSource } from "../db/intake.ts";
import { sensor } from "../db/schema.ts";
import { intakeView, updateIntake } from "../library/intake-settings.ts";
import type { Mail, MailAttachment } from "./imap.ts";
import { saveSensor } from "./sensor-store.ts";
import { createSensorWatch } from "./sensor-watch.ts";
import { workspaceWithMoka } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

function attachment(
  reads: Record<string, number>,
  name: string,
  failFirst = false,
): MailAttachment {
  const content = Buffer.from(`Facture ${name} — Atelier Fictif`);
  return {
    filename: name,
    contentType: "text/plain",
    size: content.length,
    read: async () => {
      reads[name] = (reads[name] ?? 0) + 1;
      if (failFirst && reads[name] === 1) throw new Error("transient");
      return content;
    },
  };
}

function makeMail(uid: number, attachments: MailAttachment[]): Mail {
  return {
    uid,
    messageId: `<m${uid}@example.com>`,
    from: "Atelier Fictif <compta@example.test>",
    to: "teo@example.test",
    subject: `Facture ${uid}`,
    date: "2026-12-06T09:00:00.000Z",
    text: `Voici la facture ${uid}.`,
    attachments,
  };
}

async function setUp() {
  server = await createSignedInApp();
  const { ws } = await workspaceWithMoka(server);
  const { sensor: saved } = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    {
      name: "Boîte",
      config: {
        kind: "imap",
        host: "imap.example.test",
        port: 993,
        secure: true,
        user: "teo@example.test",
        password: "s3cret",
        mailbox: "INBOX",
        everyMinutes: 5,
      },
    },
  );
  updateIntake(server, ws, {
    ...intakeView(server, ws).config,
    sensorId: saved.id,
    mail: "all",
  });
  return saved.id;
}

test("a transient mail failure holds the cursor and retries only the missing piece", async () => {
  const sensorId = await setUp();
  const reads: Record<string, number> = {};
  const mails: Mail[] = [
    makeMail(1, [attachment(reads, "a.txt")]),
    makeMail(2, [
      attachment(reads, "b1.txt"),
      attachment(reads, "b2.txt", true),
    ]),
    makeMail(3, [attachment(reads, "c.txt")]),
  ];
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => new Date("2026-12-06T10:00:00Z"),
    fetchMail: async () => ({
      state: { uidValidity: "42", lastUid: 3 },
      mails,
    }),
  });
  const sensorRow = () =>
    server.db.select().from(sensor).where(eq(sensor.id, sensorId)).get();

  await watch.tick();
  expect(sensorRow()?.checkedAt).toBeNull();
  expect(sensorRow()?.state).toBeNull();

  await watch.tick();
  expect(reads).toEqual({ "a.txt": 1, "b1.txt": 1, "b2.txt": 2, "c.txt": 1 });
  const sources = server.db
    .select()
    .from(intakeSource)
    .all()
    .filter((row) => row.origin === `mail:${sensorId}`);
  expect(sources).toHaveLength(7);
  expect(sensorRow()).toMatchObject({
    state: { uidValidity: "42", lastUid: "3" },
    checkedAt: new Date("2026-12-06T10:00:00Z"),
  });
});
