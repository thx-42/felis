// The activity log: what agents did, for whom, and never a secret (D-295).
import { activityPageSchema, dmResponseSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { recordChange } from "../activity/record.ts";
import { openDmAt } from "../chat/dms.ts";
import { activityEntry, member, user } from "../db/schema.ts";
import { memoryTool } from "../memory/memory-tools.ts";
import { eventTool } from "../proactive/event-tools.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createJob } from "../runs/job.ts";
import { sequenceModel } from "../runs/testing.ts";
import { recordCall } from "../runs/tool-calls.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let ws: string;
let me: { id: string; userId: string };
let moka: string;
let dm: string;
let agentId: string;
const lea = { id: "lea-seat", userId: "lea" };

beforeEach(async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Bien reçu." }]).model,
  });
  const made = await workspaceWithMoka(server);
  ws = made.ws;
  agentId = made.agentId;
  const seat = server.db
    .select()
    .from(member)
    .where(eq(member.id, made.humanId))
    .get();
  me = { id: made.humanId, userId: seat?.userId ?? "" };
  moka =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, made.agentId))
      .get()?.id ?? "";
  dm = dmResponseSchema.parse(
    await (
      await server.browser.post(`/api/agents/${made.agentId}/dm`, {})
    ).json(),
  ).threadId;
  const at = new Date();
  server.db
    .insert(user)
    .values({
      id: lea.userId,
      name: "Léa",
      email: "lea@example.test",
      handle: "lea",
      createdAt: at,
      updatedAt: at,
    })
    .run();
  server.db
    .insert(member)
    .values({ ...lea, workspaceId: ws, role: "member" })
    .run();
});
afterEach(() => server.cleanup());

async function read(query = "") {
  const response = await server.browser.get(
    `/api/workspaces/${ws}/activity${query}`,
  );
  expect(response.status).toBe(200);
  return activityPageSchema.parse(await response.json());
}

const asMember = () =>
  server.db
    .update(member)
    .set({ role: "member" })
    .where(eq(member.id, me.id))
    .run();

function agentWhere(requester: string) {
  const job = createJob(server.db, dm, moka, requester);
  return { db: server.db, registry: server.vault, ...job };
}

function change(forMemberId: string, kind: "library" | "memory", at: Date) {
  recordChange(server.db, createSecretRegistry(), {
    workspaceId: ws,
    agentMemberId: moka,
    forMemberId,
    kind,
    objectType: "note",
    objectId: "x",
    summaryKey: "noteWritten",
    summaryParams: { path: "x" },
    allowedBy: { type: "rule" },
    at,
  });
}

test("an event the agent adds is logged with what it became and who asked", async () => {
  await server.browser.post(`/api/threads/${dm}/messages`, {
    bodyMd: "Ajoute le dentiste de Jules.",
  });
  await server.runs.idle();
  const start = new Date(Date.now() + 86_400_000);
  const where = { ...agentWhere(me.userId), registry: createSecretRegistry() };
  const answer = eventTool(where, "create_event", {
    title: "Dentiste de Jules",
    description: "Contrôle annuel.",
    start: start.toISOString(),
    end: new Date(start.getTime() + 3_600_000).toISOString(),
    repeat: "none",
  });
  expect(answer.failed).toBe(false);
  const [line] = (await read()).items;
  expect(line).toMatchObject({
    kind: "calendar",
    agentMemberId: moka,
    forMemberId: me.id,
    summaryKey: "calendarCreated",
    summaryParams: { title: "Dentiste de Jules" },
    allowedBy: { type: "rule" },
    before: null,
    after: { title: "Dentiste de Jules", repeat: "none" },
  });
});

test("a secret value never shows, neither in a change nor in a tool call", async () => {
  const where = agentWhere(me.userId);
  memoryTool({ ...where, threadId: dm }, "remember", {
    text: "La clé est sk-secret",
    type: "permanent",
    scope: "shared",
  });
  recordCall(server.db, {
    runId: where.runId,
    threadId: dm,
    callId: "c1",
    toolName: "bash",
    input: { command: "echo sk-secret" },
    summary: "echo sk-secret",
    verdict: "allow",
  });
  const body = JSON.stringify((await read()).items);
  expect(body).not.toContain("sk-secret");
  expect(body).toContain("[Redacted]");
  const csv = await server.browser.get(
    `/api/workspaces/${ws}/activity/export?format=csv`,
  );
  expect(csv.headers.get("content-disposition")).toMatch(/^attachment/);
  const text = await csv.text();
  expect(text.split("\n")[0]).toBe(
    "at,kind,agent,for,action,details,allowedBy,before,after",
  );
  expect(text).not.toContain("sk-secret");
});

test("a member sees only what was done for them, fifty lines a page", async () => {
  const base = Date.now() - 3_600_000;
  for (let i = 0; i < 52; i++)
    change(me.id, "library", new Date(base + i * 1000));
  change(me.id, "memory", new Date(base + 60_000));
  change(lea.id, "library", new Date(base + 61_000));
  const leaRun = createJob(server.db, dm, moka, lea.userId);
  recordCall(server.db, {
    runId: leaRun.runId,
    threadId: dm,
    callId: "c2",
    toolName: "bash",
    input: {},
    summary: "ls",
    verdict: "deny",
  });

  expect((await read("?kind=denied")).items).toHaveLength(1);
  asMember();
  const first = await read();
  expect(first.items).toHaveLength(50);
  expect(first.items.every((item) => item.forMemberId === me.id)).toBe(true);
  expect(first.items[0]?.kind).toBe("memory");
  const second = await read(`?cursor=${first.next}`);
  expect(second.items).toHaveLength(3);
  expect(second.next).toBeNull();
  expect((await read("?kind=memory")).items).toHaveLength(1);
  expect((await read(`?person=${lea.id}`)).items).toHaveLength(0);
  expect((await read("?kind=denied")).items).toHaveLength(0);
});

test("nothing can change or delete a line of the log", async () => {
  change(me.id, "library", new Date());
  const id = server.db.select().from(activityEntry).get()?.id;
  for (const method of ["PUT", "PATCH", "DELETE", "POST"]) {
    for (const path of ["activity", `activity/change:${id}`]) {
      const response = await server.browser.get(
        `/api/workspaces/${ws}/${path}`,
        { method },
      );
      expect(response.status).toBe(404);
    }
  }
  expect(() =>
    server.db.update(activityEntry).set({ summaryKey: "forged" }).run(),
  ).toThrow(/append-only/);
});

test("not even an admin reads another member's private conversation", async () => {
  const leaDm = openDmAt(server.db, lea.userId, agentId, ws).threadId;
  const leaRun = createJob(server.db, leaDm, moka, lea.userId);
  const call = (callId: string, toolName: string, summary: string) =>
    recordCall(server.db, {
      runId: leaRun.runId,
      threadId: leaDm,
      callId,
      toolName,
      input: { path: summary },
      summary,
      verdict: "allow",
    });
  const remembered = call("c2", "remember", "remember");
  const where = { db: server.db, registry: server.vault, ...leaRun };
  memoryTool(
    { ...where, threadId: leaDm, toolCallId: remembered.id },
    "remember",
    {
      text: "Léa cherche un autre travail",
      type: "permanent",
      scope: "shared",
    },
  );
  call("c3", "read_note", "journal.md");
  const mine = createJob(server.db, dm, moka, me.userId);
  recordCall(server.db, {
    runId: mine.runId,
    threadId: dm,
    callId: "c4",
    toolName: "bash",
    input: {},
    summary: "ls",
    verdict: "allow",
  });
  const body = JSON.stringify((await read()).items);
  expect(body).toContain("ls");
  expect(body).not.toContain("journal.md");
  expect(body).not.toContain("autre travail");
});
