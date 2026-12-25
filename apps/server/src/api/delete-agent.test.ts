// A human deletes an agent, and may take it back (D-240).
import {
  agentChangesSchema,
  agentsSchema,
  dmResponseSchema,
  dmsSchema,
  messagesSchema,
  sidebarSchema,
  workflowGraphSchema,
} from "@felis/shared";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq, notInArray } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { listSessions } from "../chat/sessions.ts";
import { agent, member, run, schedule, user } from "../db/schema.ts";
import { createGroup, readOrg, setPlace } from "../org/org-store.ts";
import { memberByHandle } from "../proactive/nodes/member-lookup.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { workspaceIssues } from "../proactive/workflow-checks.ts";
import { scriptedModel, stallingModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let model: () => ReturnType<typeof scriptedModel>;
let ws: string;
let agentId: string;

beforeEach(async () => {
  model = () => scriptedModel(["Salut."]);
  server = await createSignedInApp({ modelFactory: () => model() });
  ({ ws, agentId } = await workspaceWithMoka(server));
});
afterEach(() => server.cleanup());

const json = async (path: string) => (await server.browser.get(path)).json();
const remove = (id: string) =>
  server.browser.get(`/api/agents/${id}`, { method: "DELETE" });
const seatOf = (id: string) =>
  server.db.select().from(member).where(eq(member.agentId, id)).get()?.id ?? "";

async function openDm() {
  const response = await server.browser.post(`/api/agents/${agentId}/dm`, {});
  return dmResponseSchema.parse(await response.json()).threadId;
}

async function undo() {
  const { changes } = agentChangesSchema.parse(
    await json(`/api/workspaces/${ws}/agent-changes`),
  );
  expect(changes[0]).toMatchObject({ kind: "retire", status: "applied" });
  return server.browser.post(
    `/api/workspaces/${ws}/agent-changes/${changes[0]?.id}/undo`,
    {},
  );
}

async function addAgent(handle: string) {
  await server.browser.post(`/api/workspaces/${ws}/agents`, {
    handle,
    name: handle,
    description: "",
    appearance: { hue: 24, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu aides.",
  });
  await server.runs.idle();
  const row = server.db.select().from(agent).where(eq(agent.handle, handle));
  return seatOf(row.get()?.id ?? "");
}

test("a deleted agent leaves the lists but keeps its name on its messages", async () => {
  await openDm();
  expect((await remove(agentId)).status).toBe(204);
  expect(agentsSchema.parse(await json("/api/agents")).agents).toEqual([]);
  expect(dmsSchema.parse(await json("/api/dms")).dms).toEqual([]);
  const { members } = sidebarSchema.parse(
    await json(`/api/workspaces/${ws}/sidebar`),
  );
  expect(members.find((one) => one.agentId === agentId)).toMatchObject({
    displayName: "Moka",
    retired: true,
  });
  expect((await server.browser.get(`/api/agents/${agentId}`)).status).toBe(404);
  expect((await remove(agentId)).status).toBe(404);
  expect(() => memberByHandle(server.db, ws, "moka", "agent")).toThrow();
});

test("what it was doing stops, and it answers no more", async () => {
  const threadId = await openDm();
  const post = (bodyMd: string) =>
    server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
  model = () => stallingModel("Je commence");
  await post("Travaille longtemps.");
  expect((await remove(agentId)).status).toBe(204);
  await server.runs.idle();
  const runs = () =>
    server.db.select().from(run).where(eq(run.threadId, threadId)).all();
  expect(runs().map((row) => row.status)).toEqual(["cancelled"]);
  await post("Tu es là ?");
  await server.runs.idle();
  expect(runs()).toHaveLength(1);
  const { messages } = messagesSchema.parse(
    await json(`/api/threads/${threadId}/messages`),
  );
  expect(messages.map((one) => one.bodyMd)).toContain("Tu es là ?");
});

/** Both agents named in the room's conversation, and the runs that follow. */
async function nameBoth(first: string, second: string) {
  const { rooms } = sidebarSchema.parse(
    await json(`/api/workspaces/${ws}/sidebar`),
  );
  const threadId = rooms[0]?.mainThreadId ?? "";
  const before = server.db.select({ id: run.id }).from(run).all();
  const posted = await server.browser.post(
    `/api/threads/${threadId}/messages`,
    { bodyMd: "Comparez.", mentions: { members: [first, second] } },
  );
  expect(posted.status, await posted.text()).toBe(201);
  return () =>
    server.db
      .select({ agent: run.agentMemberId, status: run.status })
      .from(run)
      .where(
        and(
          eq(run.threadId, threadId),
          notInArray(
            run.id,
            before.map((one) => one.id),
          ),
        ),
      )
      .orderBy(run.id)
      .all();
}

test("deleted while it waits for its turn, it never takes it", async () => {
  const felix = await addAgent("felix");
  const gate = Promise.withResolvers<void>();
  const answer = scriptedModel(["Voilà."]);
  model = () =>
    new MockLanguageModelV4({
      doStream: async (options) => {
        await gate.promise;
        return answer.doStream(options);
      },
    });
  const runs = await nameBoth(felix, seatOf(agentId));
  await remove(agentId);
  gate.resolve();
  await server.runs.idle();
  expect(runs()).toEqual([{ agent: felix, status: "done" }]);
});

test("deleted while it answers, the next in line answers all the same", async () => {
  const [moka, felix] = [seatOf(agentId), await addAgent("felix")];
  const answering = Promise.withResolvers<void>();
  model = () => {
    answering.resolve();
    model = () => scriptedModel(["Voilà."]);
    return stallingModel("Je commence");
  };
  const runs = await nameBoth(moka, felix);
  await answering.promise;
  await remove(agentId);
  await server.runs.idle();
  expect(runs()).toEqual([
    { agent: moka, status: "cancelled" },
    { agent: felix, status: "done" },
  ]);
});

test("its private conversation leaves the sessions, its workflow is refused", async () => {
  const threadId = await openDm();
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Coucou",
  });
  await server.runs.idle();
  const userId = server.db.select().from(user).get()?.id ?? "";
  const listed = () =>
    listSessions(server.db, userId, ws).some(
      (one) => one.threadId === threadId,
    );
  const graph = workflowGraphSchema.parse({
    nodes: [
      { id: "hourly", type: "schedule", config: { cron: "0 * * * *" } },
      {
        id: "act",
        type: "agent",
        config: { agent: "moka", instructions: "Résume.", input: "Rien." },
      },
    ],
    edges: [{ from: "hourly", to: "act" }],
  });
  const issues = () => workspaceIssues(server.db, ws, graph, "fr");
  expect([listed(), issues().length]).toEqual([true, 0]);
  await remove(agentId);
  expect([listed(), issues().length]).toEqual([false, 1]);
});

test("a personal agent taken back sits in the workspaces made meanwhile", async () => {
  const userId = server.db.select().from(user).get()?.id ?? "";
  server.db
    .update(agent)
    .set({ ownerUserId: userId })
    .where(eq(agent.id, agentId))
    .run();
  await remove(agentId);
  const made = await server.browser.post("/api/workspaces", {
    name: "Bureau",
    icon: "",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  expect(made.status).toBeLessThan(300);
  const seats = () =>
    server.db.select().from(member).where(eq(member.agentId, agentId)).all();
  expect(seats()).toHaveLength(1);
  expect((await undo()).status).toBe(204);
  expect(seats()).toHaveLength(2);
});

test("its group and its reports pass to someone else", async () => {
  const [moka, felix, nala] = [
    seatOf(agentId),
    await addAgent("felix"),
    await addAgent("nala"),
  ];
  const group = createGroup(server.db, ws, {
    name: "Recherche",
    color: "blue",
  });
  setPlace(server.db, ws, moka, { reportsTo: null, groupId: group.id });
  setPlace(server.db, ws, felix, { reportsTo: null, groupId: group.id });
  setPlace(server.db, ws, nala, { reportsTo: moka, groupId: null });
  await remove(agentId);
  const org = readOrg(server.db, ws);
  expect(org.groups[0]?.chiefMemberId).toBe(felix);
  expect(org.places).toEqual([
    { memberId: felix, reportsTo: null, groupId: group.id },
  ]);
});

test("undoing brings it back, with its conversations and its visits", async () => {
  await openDm();
  await server.browser.get(`/api/agents/${agentId}/hierarchy`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      directLine: null,
      heartbeat: { everyMinutes: 30 },
      launchGoals: false,
    }),
  });
  const visits = () =>
    server.db
      .select()
      .from(schedule)
      .where(eq(schedule.kind, "heartbeat"))
      .all();
  expect(visits()).toHaveLength(1);
  await remove(agentId);
  expect(visits()).toHaveLength(0);
  expect((await undo()).status).toBe(204);
  expect(visits()).toHaveLength(1);
  expect(agentsSchema.parse(await json("/api/agents")).agents).toHaveLength(1);
  expect(dmsSchema.parse(await json("/api/dms")).dms).toHaveLength(1);
});
