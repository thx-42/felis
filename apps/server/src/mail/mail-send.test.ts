// The agent's mail_send: someone says yes, then the mail leaves through the
// account's SMTP server, and the log keeps it (D-303).
import { simpleParser } from "mailparser";
import { afterEach, expect, test } from "vitest";
import { createMcpRunHarness, type McpRunHarness } from "../api/testing-mcp.ts";
import { newId } from "../db/id.ts";
import { activityEntry, sensor } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { addDocument } from "../library/document-store.ts";
import { smtpServer, stopSmtp } from "./testing-smtp.ts";

let harness: McpRunHarness;
afterEach(async () => {
  await harness.cleanup();
  await stopSmtp();
});

const call = {
  tool: {
    name: "mail_send",
    input: {
      to: "caf@example.test",
      subject: "Pièce manquante",
      body: "Voici l'attestation demandée.",
    },
  },
};

function addMailbox(workspaceId: string, port: number) {
  harness
    .db()
    .insert(sensor)
    .values({
      id: newId(),
      workspaceId,
      name: "Boîte de Teo",
      config: {
        kind: "imap",
        host: "127.0.0.1",
        port: 993,
        secure: true,
        user: "teo@example.test",
        password: harness.vaultSet(workspaceId, "mail-pw", "pw"),
        mailbox: "INBOX",
        everyMinutes: 5,
        smtp: { host: "127.0.0.1", port, secure: false },
      },
      createdAt: new Date(),
    })
    .run();
}

test("a mail waits for a yes, then leaves through SMTP and is logged", async () => {
  harness = await createMcpRunHarness();
  const { port, received } = await smtpServer();
  const { threadId, workspaceId } = await harness.setUp(
    [call, { text: "Envoyé." }],
    [],
    {},
  );
  addMailbox(workspaceId, port);
  await harness.say(threadId, "Réponds à la CAF.");
  const waiting = (await harness.state(threadId)).toolCalls.find(
    (one) => one.status === "pending",
  );
  expect(waiting?.summary).toContain("caf@example.test");
  await harness.decide(waiting?.id, "allow");
  const parsed = await simpleParser(await received);
  expect(parsed.subject).toBe("Pièce manquante");
  const logged = harness
    .db()
    .select()
    .from(activityEntry)
    .all()
    .filter((row) => row.kind === "mail");
  expect(logged).toHaveLength(1);
  expect(JSON.stringify(logged)).not.toContain('"pw"');
});

test("files too heavy together are refused with the real limit", async () => {
  harness = await createMcpRunHarness();
  const { port } = await smtpServer();
  const attachments = ["documents/a.bin", "documents/b.bin"];
  const { tool } = call;
  const { threadId, workspaceId } = await harness.setUp(
    [
      { tool: { ...tool, input: { ...tool.input, attachments } } },
      { text: "Trop lourd." },
    ],
    [],
    {},
  );
  addMailbox(workspaceId, port);
  for (const name of ["a.bin", "b.bin"]) {
    await addDocument(
      { db: harness.db(), dataDir: harness.dataDir() },
      workspaceId,
      {
        name,
        mediaType: "application/octet-stream",
        bytes: new Uint8Array(8 * 1024 * 1024),
        source: "upload",
        addedBy: null,
      },
    );
  }
  await idle();
  await harness.say(threadId, "Envoie les deux.");
  const waiting = (await harness.state(threadId)).toolCalls.find(
    (one) => one.status === "pending",
  );
  await harness.decide(waiting?.id, "allow");
  const [done] = (await harness.state(threadId)).toolCalls;
  expect(done?.status).toBe("error");
  expect(JSON.stringify(harness.prompts())).toContain("15 Mo au total");
});
