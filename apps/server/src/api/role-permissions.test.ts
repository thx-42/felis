// What a role lets the agents do for its members (D-297): a refusal told
// politely, or a yes only the workspace's owner gives.
import { type RolePreset, roleBookSchema } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { member, user } from "../db/schema.ts";
import { startMcpHttpServer } from "../mcp/testing/http-server.ts";
import { createRole, updateRole } from "../roles/role-store.ts";
import type { ScriptedStep } from "../runs/testing.ts";
import { createMcpRunHarness, type McpRunHarness } from "./testing-mcp.ts";

let harness: McpRunHarness;
let remote: Awaited<ReturnType<typeof startMcpHttpServer>>;

beforeEach(async () => {
  remote = await startMcpHttpServer(true);
  harness = await createMcpRunHarness();
});

afterEach(async () => {
  await harness.cleanup();
  await remote.close();
});

const store = () => ({
  name: "store",
  title: "Store",
  config: {
    kind: "remote",
    url: remote.url,
    headers: { Authorization: "Bearer {{vault:test-token}}" },
  },
});

/**
 * Teo, signed in, gets the role and is no longer the owner; Léa, a second
 * account, owns the workspace and decides.
 */
async function scene(steps: ScriptedStep[], presets: RolePreset[]) {
  const setUp = await harness.setUp(steps, [store()], {
    mcp: [{ server: "store" }],
  });
  const ws = setUp.workspaceId;
  const db = harness.db();
  const seat = (handle: string) =>
    db
      .select({ id: member.id })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(user.handle, handle), eq(member.workspaceId, ws)))
      .get()?.id ?? "";
  const leo = seat("teo");
  for (const preset of presets) {
    const response = await harness.post(`/api/workspaces/${ws}/roles`, {
      name: preset,
      color: "green",
      memberIds: [leo],
      preset,
    });
    roleBookSchema.parse(await response.json());
  }
  const lea = await harness.signInSecondAccount();
  const leaId = db.select().from(user).where(eq(user.handle, "lea")).get()?.id;
  db.update(member).set({ role: "member" }).where(eq(member.id, leo)).run();
  db.insert(member)
    .values({
      id: newId(),
      workspaceId: ws,
      userId: leaId ?? "",
      role: "owner",
    })
    .run();
  return { ...setUp, lea };
}

const write = {
  tool: { name: "write_note", input: { path: "a", content: "x" } },
};
const save = { tool: { name: "store__save", input: { text: "bail" } } };

test("a read-only member asking for a document gets a polite refusal", async () => {
  const { threadId } = await scene([write, { text: "Désolé." }], ["readOnly"]);
  await harness.say(threadId, "Écris une note.");
  expect(harness.prompts()[1]).toContain("le rôle de la personne");
  expect((await harness.state(threadId)).messages.at(-1)?.bodyMd).toBe(
    "Désolé.",
  );
});

test("a family member's outside action waits for the owner, not for them", async () => {
  const { threadId, lea } = await scene([save, { text: "Fait." }], ["family"]);
  await harness.say(threadId, "Enregistre le bail.");
  const pending = (await harness.state(threadId)).toolCalls[0];
  expect(pending).toMatchObject({ toolName: "store__save", status: "pending" });

  await harness.decide(pending?.id, "always");
  expect((await harness.state(threadId)).toolCalls[0]?.status).toBe("pending");

  const decided = await lea.post(`/api/tool-calls/${pending?.id}/decision`, {
    decision: "allow",
  });
  expect(decided.status).toBe(200);
  await harness.idle();
  expect((await harness.state(threadId)).toolCalls[0]).toMatchObject({
    status: "done",
    output: "saved bail",
  });
});

test("of two roles, the more permissive wins", async () => {
  const { threadId } = await scene(
    [save, { text: "Fait." }],
    ["readOnly", "admin"],
  );
  await harness.say(threadId, "Enregistre le bail.");
  expect((await harness.state(threadId)).toolCalls[0]).toMatchObject({
    status: "done",
  });
});

test("a member whose role says no to talking gets no answer", async () => {
  const { threadId, workspaceId } = await scene([{ text: "Salut." }], []);
  const book = roleBookSchema.parse(
    await harness.get(`/api/workspaces/${workspaceId}/roles`),
  );
  expect(book.roles).toEqual([]);
  // A role is given by its owner: Léa makes it and gives it to Teo.
  const db = harness.db();
  const leaSeat = db
    .select()
    .from(member)
    .where(eq(member.role, "owner"))
    .get();
  const leoSeat = db
    .select()
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(user.handle, "teo"))
    .get();
  const roleId = createRole(
    { db, workspaceId, memberId: leaSeat?.id ?? "" },
    { name: "Muet", color: "red", memberIds: [leoSeat?.member.id ?? ""] },
  );
  updateRole({ db, workspaceId, memberId: leaSeat?.id ?? "" }, roleId, {
    forThem: { talk: "n" },
  });
  const before = (await harness.state(threadId)).messages.length;
  await harness.say(threadId, "Bonjour.");
  const state = await harness.state(threadId);
  expect(state.runs.at(-1)?.status).toBe("error");
  // Only the person's own message: the agent said nothing.
  expect(state.messages).toHaveLength(before + 1);
});

test("the asker's own words leave a role's ask to the owner", async () => {
  const { threadId } = await scene([save, { text: "Fait." }], ["family"]);
  await harness.say(threadId, "Enregistre le bail.");
  await harness.say(threadId, "Laisse tomber, fais-le quand même.");
  const state = await harness.state(threadId);
  expect(state.toolCalls[0]?.status).toBe("pending");
  expect(state.runs.at(-1)?.status).toBe("waiting");
});

test("letting agents manage the workspace takes that right oneself", async () => {
  const { workspaceId } = await scene([{ text: "Salut." }], []);
  const db = harness.db();
  const owner = db.select().from(member).where(eq(member.role, "owner")).get();
  const teo = db
    .select()
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(user.handle, "teo"))
    .get();
  const asOwner = { db, workspaceId, memberId: owner?.id ?? "" };
  const roles = createRole(asOwner, {
    name: "Gestion",
    color: "blue",
    memberIds: [teo?.member.id ?? ""],
  });
  updateRole(asOwner, roles, { rights: { roles: true } });
  const asTeo = { db, workspaceId, memberId: teo?.member.id ?? "" };
  expect(() =>
    createRole(asTeo, {
      name: "Admins",
      color: "red",
      memberIds: [],
      preset: "admin",
    }),
  ).toThrow(/droit/);
  expect(() =>
    createRole(asTeo, {
      name: "Famille",
      color: "green",
      memberIds: [],
      preset: "family",
    }),
  ).not.toThrow();
});
