import { mkdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type DossierEvent,
  dossierReportSchema,
  intakeViewSchema,
} from "@felis/shared";
import { eq, sql } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import {
  channel,
  documentText,
  message,
  sensor,
  thread,
} from "../db/schema.ts";
import { collectMail, keepText } from "../documents/intake.ts";
import { intakeTick } from "../documents/intake-watch.ts";
import { idle } from "../documents/reading-queue.ts";
import { intakeView, updateIntake } from "../library/intake-settings.ts";
import { messageSchema, toMail } from "../proactive/gmail-message.ts";
import { saveSensor } from "../proactive/sensor-store.ts";
import { send } from "./people-testing.ts";
import {
  invoice,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

let scene: ReaderScene;
afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});
const bill: DossierEvent = {
  issuer: "Maison Indigo",
  reference: "DEV-987",
  kind: "invoice",
  date: "2021-05-01",
  amountMinor: 500000,
  currency: "EUR",
  confidence: 95,
  evidence: "Maison Indigo DEV-987 facture 2021-05-01 TTC 5000,00 EUR",
};
function reply(...events: DossierEvent[]) {
  const reading = { ...invoice([]), events };
  scene.setReply(reading);
}
async function report() {
  return dossierReportSchema.parse(
    await (await scene.server.browser.get(`${scene.base}/dossiers`)).json(),
  );
}

test("scanner is opt-in, respects its daily limit, and disconnect retracts its data", async () => {
  scene = await readerScene();
  const { server, ws, base } = scene;
  const url = `${base}/intake`;
  const view = intakeViewSchema.parse(
    await (await server.browser.get(url)).json(),
  );
  expect(view.config.scanner).toBe(false);
  const enabled = { ...view.config, scanner: true, dailyLimit: 1 };
  expect((await send(scene.leaBrowser, url, "PUT", enabled)).status).toBe(403);
  expect((await send(server.browser, url, "PUT", enabled)).status).toBe(200);
  await mkdir(view.directory, { recursive: true });
  for (const name of ["first.txt", "second.txt"]) {
    const path = join(view.directory, name);
    await writeFile(path, `${name}\n${bill.evidence}`);
    await utimes(path, 1, 1);
  }
  reply(bill);
  await intakeTick(server, ws);
  await intakeTick(server, ws);
  const status = intakeViewSchema.parse(
    await (await server.browser.get(url)).json(),
  );
  expect(status).toMatchObject({ imported: 1, pending: 1 });
  expect((await report()).dossiers).toHaveLength(1);
  await send(server.browser, url, "PUT", view.config);
  expect((await report()).dossiers).toEqual([]);
  expect(server.db.select().from(documentText).all()).toHaveLength(0);
});

test("room edits retract proofs and restricting a room disables collection", async () => {
  scene = await readerScene();
  const { server, ws, humanId } = scene;
  const { db } = server;
  const roomId = newId(),
    threadId = newId();
  db.insert(channel)
    .values({ id: roomId, workspaceId: ws, kind: "room", name: "Purchases" })
    .run();
  db.insert(thread)
    .values({
      id: threadId,
      channelId: roomId,
      title: "Supplier",
      createdByMemberId: humanId,
      createdAt: new Date(),
    })
    .run();
  updateIntake(server, ws, { ...intakeView(server, ws).config, roomId });
  const id = newId();
  db.insert(message)
    .values({
      id,
      threadId,
      authorMemberId: humanId,
      bodyMd: bill.evidence,
      createdAt: new Date(),
    })
    .run();
  reply(bill);
  await intakeTick(server, ws);
  expect((await report()).dossiers).toHaveLength(1);
  db.update(message)
    .set({ bodyMd: `${bill.evidence} !` })
    .where(eq(message.id, id))
    .run();
  expect((await report()).dossiers).toHaveLength(0);
  await intakeTick(server, ws);
  expect((await report()).dossiers).toHaveLength(1);
  db.update(channel)
    .set({ restricted: true })
    .where(eq(channel.id, roomId))
    .run();
  expect(intakeView(server, ws).config.roomId).toBeNull();
  expect((await report()).dossiers).toHaveLength(0);
});

test("important mail ignores casual messages and reads each attachment once", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const { db } = server;
  const {
    sensor: { id },
  } = saveSensor(
    db,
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
  updateIntake(server, ws, {
    ...intakeView(server, ws).config,
    sensorId: id,
    mail: "important",
  });
  const casual = {
    uid: 1,
    messageId: "hello",
    from: "a",
    to: "b",
    subject: "Hello",
    date: null,
    text: "Hello",
    attachments: [],
  };
  const bytes = Buffer.from(bill.evidence);
  const item = {
    ...casual,
    uid: 2,
    messageId: "doc",
    attachments: [
      {
        filename: "doc.txt",
        contentType: "text/plain",
        size: bytes.length,
        read: async () => bytes,
      },
    ],
  };
  await collectMail(db, ws, id, [casual, item, item]);
  expect(intakeView(server, ws).pending).toBe(2);
  reply(bill);
  await intakeTick(server, ws);
  expect((await report()).dossiers[0]?.balances[0]?.balance).toBe(500000);
  db.run(
    sql`UPDATE sensor SET config_json=json_set(config_json,'$.everyMinutes',15) WHERE id=${id}`,
  );
  expect(intakeView(server, ws).config.mail).toBe("important");
  expect((await report()).dossiers[0]?.balances[0]?.balance).toBe(500000);
  db.delete(sensor).where(eq(sensor.id, id)).run();
  expect(intakeView(server, ws).config.mail).toBe("off");
  expect((await report()).dossiers).toEqual([]);
});

test("Gmail retains the attachment handle for ingestion without exposing it in workflow data", async () => {
  const payload = {
    filename: "bill.pdf",
    mimeType: "application/pdf",
    body: { attachmentId: "opaque", size: 5 },
  };
  const mail = toMail(
    messageSchema.parse({ id: "message", payload }),
    async (id) => Buffer.from(id),
  );
  expect(JSON.stringify(mail)).not.toContain("opaque");
  expect(await mail.attachments[0]?.read?.()).toEqual(Buffer.from("opaque"));
});

test("an identical scan and attachment share the extraction but survive separate disconnections", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const { db } = server;
  const config = { ...intakeView(server, ws).config, scanner: true };
  updateIntake(server, ws, config);
  keepText(db, ws, "scanner", "scan-a", "a.txt", bill.evidence);
  reply(bill);
  await intakeTick(server, ws);
  const prompt = scene.prompt();
  expect(prompt).toContain("<external-content-");
  keepText(db, ws, "mail:backup", "part", "b.txt", bill.evidence);
  await intakeTick(server, ws);
  expect(scene.prompt()).toBe(prompt);
  expect(intakeView(server, ws).imported).toBe(2);
  expect((await report()).dossiers[0]?.balances[0]?.balance).toBe(500000);
  updateIntake(server, ws, config);
  expect(intakeView(server, ws).imported).toBe(1);
  expect((await report()).dossiers[0]?.balances[0]?.balance).toBe(500000);
});

test("only managers can retry failed sources and retries keep their quota usage", async () => {
  scene = await readerScene();
  const { server, base, leaBrowser, ws } = scene;
  const { db } = server;
  updateIntake(server, ws, {
    ...intakeView(server, ws).config,
    scanner: true,
    dailyLimit: 1,
  });
  keepText(db, ws, "scanner", "bad", "bad.txt", bill.evidence);
  db.update(documentText)
    .set({ stage: "failed", status: "failed", readAt: new Date() })
    .run();
  const url = `${base}/intake/retry`;
  expect((await send(leaBrowser, url, "POST")).status).toBe(403);
  expect(intakeView(server, ws).failed).toBe(1);
  expect((await send(server.browser, url, "POST")).status).toBe(200);
  await intakeTick(server, ws);
  expect(intakeView(server, ws)).toMatchObject({
    pending: 1,
    failed: 0,
    imported: 0,
  });
});
