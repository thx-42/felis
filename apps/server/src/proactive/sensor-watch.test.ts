import { workflowGraphSchema } from "@felis/shared";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq, isNull } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { member, message, sensor, thread, workflowRun } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { jsonModel } from "../runs/testing.ts";
import type { ImapConnection, ImapState, Mail } from "./imap.ts";
import { saveSensor } from "./sensor-store.ts";
import { createSensorWatch } from "./sensor-watch.ts";
import { workspaceWithMoka } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const mail: Mail = {
  uid: 7,
  messageId: "<hello@example.com>",
  from: "Bob <bob@example.com>",
  to: "teo@example.com",
  subject: "Hello",
  date: null,
  text: "Bonjour Teo",
  attachments: [],
};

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

function graphFor(sensorId: string) {
  return workflowGraphSchema.parse({
    nodes: [
      { id: "mail", type: "mail", config: { sensor: sensorId } },
      { id: "read", type: "quarantine", config: { agent: "moka" } },
      {
        id: "tell",
        type: "message",
        config: {
          agent: "moka",
          destination: { kind: "dm", human: "teo" },
          text: "{{ read.title }} : {{ read.summary }}",
        },
      },
    ],
    edges: [
      { from: "mail", to: "read" },
      { from: "read", to: "tell" },
    ],
  });
}

async function setUp(gate?: Promise<void>) {
  const { model, calls } = jsonModel({
    title: "Hello",
    summary: "Un petit bonjour",
    answer: null,
    fields: {},
  });
  // A run can be held on its model call, to see what goes on meanwhile.
  const held = new MockLanguageModelV4({
    doGenerate: async (options) => {
      await gate;
      return model.doGenerate(options);
    },
  });
  server = await createSignedInApp({ modelFactory: () => held });
  const { ws, humanId } = await workspaceWithMoka(server);
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, ws), eq(member.role, "agent")))
      .get()?.id ?? "";
  const saved = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    { name: "Boîte", config: imapConfig("teo@example.test") },
  );
  server.workflows.save(
    { workspaceId: ws, memberId: humanId },
    {
      name: "Mails",
      description: "",
      graph: graphFor(saved.sensor.id),
      active: true,
    },
  );
  return { ws, humanId, saved, mokaId, calls };
}

function sensorRow(id: string) {
  return server.db.select().from(sensor).where(eq(sensor.id, id)).get();
}

function sentTo(mokaId: string): string[] {
  return server.db
    .select({ body: message.bodyMd })
    .from(message)
    .innerJoin(thread, eq(thread.id, message.threadId))
    .where(
      and(eq(message.authorMemberId, mokaId), isNull(thread.workflowRunId)),
    )
    .all()
    .map((row) => row.body);
}

test("an IMAP sensor launches its listening workflows, then waits its turn", async () => {
  const { ws, saved, mokaId, calls } = await setUp();
  let clock = new Date("2026-12-05T10:00:00Z");
  let fetches = 0;
  const fetchMail = async (
    connection: ImapConnection,
  ): Promise<{ state: ImapState; mails: Mail[] }> => {
    if (connection.user === "bad@example.test") {
      throw new AppError("IMAP_UNREACHABLE", "common:errors.imapUnreachable", {
        params: { host: connection.host },
      });
    }
    fetches += 1;
    return { state: { uidValidity: "42", lastUid: mail.uid }, mails: [mail] };
  };
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => clock,
    fetchMail,
  });

  await watch.tick();
  await expect.poll(() => sentTo(mokaId)).toContain("Hello : Un petit bonjour");
  expect(JSON.stringify(calls[0]?.prompt)).toContain("Bonjour Teo");
  expect(fetches).toBe(1);
  expect(sensorRow(saved.sensor.id)).toMatchObject({
    state: { uidValidity: "42", lastUid: "7" },
    error: null,
    checkedAt: clock,
  });

  clock = new Date(clock.getTime() + 60_000);
  await watch.tick();
  expect(fetches).toBe(1);
  expect(sentTo(mokaId)).toHaveLength(1);

  const broken = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    { name: "Cassée", config: imapConfig("bad@example.test") },
  );
  await watch.tick();
  expect(sensorRow(broken.sensor.id)).toMatchObject({
    error: "IMAP_UNREACHABLE",
    checkedAt: clock,
  });
});

test("a Gmail sensor launches its workflows from the Gmail reader", async () => {
  const { ws, humanId, mokaId } = await setUp();
  const id = "gmail-sensor";
  server.db
    .insert(sensor)
    .values({
      id,
      workspaceId: ws,
      name: "Gmail",
      config: {
        kind: "gmail",
        user: "teo@gmail.com",
        password: server.vault.set(ws, `sensor-${id}`, "1//refresh"),
        google: {
          clientId: "client-1",
          clientSecret: server.vault.set(ws, `sensor-${id}-client`, "GOCSPX"),
        },
        everyMinutes: 5,
      },
      createdAt: new Date(),
    })
    .run();
  server.workflows.save(
    { workspaceId: ws, memberId: humanId },
    { name: "Gmail", description: "", graph: graphFor(id), active: true },
  );
  const seen: { connection: unknown; state: unknown }[] = [];
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => new Date("2026-12-06T10:00:00Z"),
    fetchMail: async () => ({
      state: { uidValidity: "1", lastUid: 0 },
      mails: [],
    }),
    fetchGmail: async (connection, state) => {
      seen.push({ connection, state });
      return { state: { historyId: "900" }, mails: [mail] };
    },
  });
  await watch.tick();
  expect(seen[0]).toEqual({
    connection: {
      clientId: "client-1",
      clientSecret: "GOCSPX",
      refreshToken: "1//refresh",
    },
    state: null,
  });
  expect(sensorRow(id)).toMatchObject({ state: { historyId: "900" } });
  await expect.poll(() => sentTo(mokaId)).toContain("Hello : Un petit bonjour");
});

test("a mail's run is recorded with the cursor and does not hold the other mailboxes", async () => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { ws, saved, mokaId } = await setUp(gate);
  const other = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    { name: "Autre", config: imapConfig("other@example.test") },
  );
  const read: string[] = [];
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    fetchMail: async (connection) => {
      read.push(connection.user);
      return { state: { uidValidity: "42", lastUid: mail.uid }, mails: [mail] };
    },
  });

  // The first mailbox's run waits on its model: the tick goes on regardless.
  await watch.tick();
  expect(read.sort()).toEqual(["other@example.test", "teo@example.test"]);
  expect(sensorRow(saved.sensor.id)?.state).toEqual({
    uidValidity: "42",
    lastUid: "7",
  });
  expect(sensorRow(other.sensor.id)?.error).toBeNull();
  // Each mail already has its run, so a restart now resumes it.
  expect(server.db.select().from(workflowRun).all()).toHaveLength(1);
  release();
  await expect.poll(() => sentTo(mokaId)).toHaveLength(1);
});
