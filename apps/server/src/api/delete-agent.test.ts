// A human deletes an agent, and may take it back (D-240).
import {
  agentChangesSchema,
  agentsSchema,
  dmResponseSchema,
  dmsSchema,
  messagesSchema,
  sidebarSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { agent, member, run, schedule } from "../db/schema.ts";
import { createGroup, readOrg, setPlace } from "../org/org-store.ts";
import { memberByHandle } from "../proactive/nodes/member-lookup.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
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
      manageReports: null,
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
