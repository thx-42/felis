// What cannot be read is passed over: it never holds the mailbox or the
// scanner's folder for the files that follow it.
import { mkdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { intakeSource } from "../db/intake.ts";
import { sensor } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { collectScanner } from "../documents/scanner.ts";
import { intakeView, updateIntake } from "../library/intake-settings.ts";
import { saveSensor } from "../proactive/sensor-store.ts";
import { createSensorWatch } from "../proactive/sensor-watch.ts";
import { type ReaderScene, readerScene } from "./testing-people-docs.ts";

let scene: ReaderScene;

afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

/** One page with nothing on it, as a scanner makes from an empty feeder. */
function blankPdf(index: number): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, at) => {
    const offset = body.length;
    body += `${at + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  const entries = offsets.map(
    (offset) => `${String(offset).padStart(10, "0")} 00000 n \n`,
  );
  body += `xref\n0 4\n0000000000 65535 f \n${entries.join("")}`;
  body += `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n%${index}`;
  return Buffer.from(body, "latin1");
}

const labels = () =>
  scene.server.db
    .select({ label: intakeSource.label })
    .from(intakeSource)
    .all()
    .map((row) => row.label);

const file = (filename: string, content: Buffer, contentType: string) => ({
  filename,
  contentType,
  size: content.length,
  read: async () => content,
});

test("a damaged attachment does not hold the mailbox: the rest is kept and the cursor moves", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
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
  const { config } = intakeView(server, ws);
  updateIntake(server, ws, { ...config, sensorId: saved.id, mail: "all" });
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    fetchMail: async () => ({
      state: { uidValidity: "1", lastUid: 1 },
      mails: [
        {
          uid: 1,
          messageId: "<1@example.test>",
          from: "compta@example.test",
          to: "teo@example.test",
          subject: "Facture",
          date: null,
          text: "Voici la facture.",
          attachments: [
            file("bad.pdf", Buffer.from("%PDF-1.7 broken"), "application/pdf"),
            file("good.txt", Buffer.from("Facture F-9 100 EUR"), "text/plain"),
          ],
        },
      ],
    }),
  });
  await watch.tick();
  const row = server.db
    .select()
    .from(sensor)
    .where(eq(sensor.id, saved.id))
    .get();
  expect(row).toMatchObject({
    state: { uidValidity: "1", lastUid: "1" },
    error: null,
  });
  expect(labels().join()).toContain("good.txt");
  expect(labels().join()).not.toContain("bad.pdf");
});

test("five blank scans do not keep the next paper waiting", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const { config } = intakeView(server, ws);
  const { directory } = updateIntake(server, ws, { ...config, scanner: true });
  await mkdir(directory, { recursive: true });
  const files = [0, 1, 2, 3, 4].map(
    (index) => [`a${index}.pdf`, blankPdf(index)] as const,
  );
  for (const [name, content] of [
    ...files,
    ["z.txt", "Facture F-2 total 120 EUR"] as const,
  ]) {
    await writeFile(join(directory, name), content);
    // Old enough to be finished arriving.
    await utimes(join(directory, name), 1, 1);
  }
  await collectScanner(server, ws);
  await collectScanner(server, ws);
  expect(labels().join()).toContain("z.txt");
});

test("a damaged scan is read once, and again only when it changes", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const { config } = intakeView(server, ws);
  const { directory } = updateIntake(server, ws, { ...config, scanner: true });
  await mkdir(directory, { recursive: true });
  const path = join(directory, "bad.pdf");
  const put = async (content: string) => {
    await writeFile(path, content);
    await utimes(path, 1, 1);
  };
  let warned = 0;
  const logger = {
    warn: () => {
      warned += 1;
    },
  };
  await put("%PDF-1.7 broken once");
  await collectScanner(server, ws, logger);
  await collectScanner(server, ws, logger);
  expect(warned).toBe(1);
  await put("%PDF-1.7 broken in another way");
  await collectScanner(server, ws, logger);
  expect(warned).toBe(2);
});
