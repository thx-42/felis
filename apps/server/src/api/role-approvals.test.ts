// Who decides an ask a role wanted a yes for (D-298): those who manage the
// workspace, the first to answer or all of them, never the asker.
import { activityPageSchema, panelSchema } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { approvalVote, member, toolCall, user } from "../db/schema.ts";
import { startMcpHttpServer } from "../mcp/testing/http-server.ts";
import { createRole, updateRole } from "../roles/role-store.ts";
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

const save = { tool: { name: "store__save", input: { text: "bail" } } };
const since = encodeURIComponent(new Date(0).toISOString());

/**
 * Teo asks, as family; Léa owns the workspace; Max manages it by a role. The
 * agent saves a lease on an outside server, then says it is done.
 */
async function scene(decide: "first" | "all" = "first") {
  const setUp = await harness.setUp(
    [save, { text: "Fait." }],
    [
      {
        name: "store",
        title: "Store",
        config: {
          kind: "remote",
          url: remote.url,
          headers: { Authorization: "Bearer {{vault:test-token}}" },
        },
      },
    ],
    { mcp: [{ server: "store" }] },
  );
  const { workspaceId: ws } = setUp;
  const db = harness.db();
  const lea = await harness.signInSecondAccount();
  const max = await harness.signInSecondAccount("max", "Max");
  const seat = (handle: string) =>
    db
      .select({ id: member.id })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(user.handle, handle), eq(member.workspaceId, ws)))
      .get()?.id ?? "";
  const join = (handle: string, role: "owner" | "member") => {
    const userId = db.select().from(user).where(eq(user.handle, handle)).get();
    const id = newId();
    db.insert(member)
      .values({ id, workspaceId: ws, userId: userId?.id ?? "", role })
      .run();
    return id;
  };
  const teo = seat("teo");
  db.update(member).set({ role: "member" }).where(eq(member.id, teo)).run();
  const asLea = { db, workspaceId: ws, memberId: join("lea", "owner") };
  const maxSeat = join("max", "member");
  const managers = createRole(asLea, {
    name: "Gestion",
    color: "blue",
    memberIds: [maxSeat],
  });
  updateRole(asLea, managers, { rights: { workspace: true } });
  const family = createRole(asLea, {
    name: "Famille",
    color: "green",
    memberIds: [teo],
    preset: "family",
  });
  updateRole(asLea, family, { forThem: { decide } });
  await harness.say(setUp.threadId, "Enregistre le bail.");
  const call = (await harness.state(setUp.threadId)).toolCalls[0];
  const vote = (who: typeof lea, allow: boolean) =>
    who.post(`/api/tool-calls/${call?.id}/decision`, {
      decision: allow ? "allow" : "deny",
    });
  return { ...setUp, lea, max, call, vote, maxSeat };
}

test("the first who manages the workspace decides, and is in the log", async () => {
  const { threadId, workspaceId, lea, max, call, vote, maxSeat } =
    await scene();
  expect(call?.role).toMatchObject({ mode: "first", voted: [], yes: 0 });
  expect(call?.role?.deciders).toHaveLength(2);
  const panel = panelSchema.parse(
    await (await max.get(`/api/panel?since=${since}`)).json(),
  );
  expect(panel.needs.map((need) => need.kind)).toEqual(["approval"]);
  // A decider who may not read the conversation gets no argument of the action.
  const seen = panel.needs[0];
  expect(seen?.kind === "approval" && seen.call.input).toBeUndefined();

  expect((await vote(max, true)).status).toBe(200);
  await harness.idle();
  expect((await harness.state(threadId)).toolCalls[0]).toMatchObject({
    status: "done",
    output: "saved bail",
  });
  expect((await vote(lea, true)).status).toBe(409);
  const log = activityPageSchema.parse(
    await (
      await lea.get(`/api/workspaces/${workspaceId}/activity?kind=approval`)
    ).json(),
  );
  expect(log.items.map((one) => one.summaryKey).sort()).toEqual([
    "approvalAllowed",
    "approvalYes",
  ]);
  expect(log.items[0]?.allowedBy).toEqual({
    type: "approval",
    memberId: maxSeat,
  });
});

test("when all must say yes, one yes is counted and the last one decides", async () => {
  const { threadId, lea, max, vote } = await scene("all");
  expect((await vote(max, true)).status).toBe(200);
  await harness.idle();
  const counted = (await harness.state(threadId)).toolCalls[0];
  expect(counted).toMatchObject({ status: "pending", role: { yes: 1 } });
  expect((await vote(lea, true)).status).toBe(200);
  await harness.idle();
  expect((await harness.state(threadId)).toolCalls[0]?.status).toBe("done");
});

test("when all must say yes, one no refuses", async () => {
  const { threadId, max, vote } = await scene("all");
  expect((await vote(max, false)).status).toBe(200);
  await harness.idle();
  const state = await harness.state(threadId);
  expect(state.toolCalls[0]?.status).toBe("denied");
  expect(state.messages.at(-1)?.bodyMd).toBe("Fait.");
});

test("the asker never decides their own role's ask", async () => {
  const { threadId, call } = await scene();
  await harness.decide(call?.id, "allow");
  expect((await harness.state(threadId)).toolCalls[0]?.status).toBe("pending");
});

test("two answers at the same moment run the action once", async () => {
  const { threadId, lea, max, call, vote } = await scene();
  const answers = await Promise.all([vote(max, true), vote(lea, true)]);
  expect(answers.map((one) => one.status).sort()).toEqual([200, 409]);
  await harness.idle();
  expect((await harness.state(threadId)).toolCalls[0]?.status).toBe("done");
  const votes = harness
    .db()
    .select()
    .from(approvalVote)
    .where(eq(approvalVote.toolCallId, call?.id ?? ""))
    .all();
  expect(votes).toHaveLength(1);
});

test("an ask nobody answers for a week is refused, and the run goes on", async () => {
  const { threadId, workspaceId, lea } = await scene();
  expect(harness.expireAsks(Date.now())).toBe(0);
  expect(harness.expireAsks(Date.now() + 8 * 86_400_000)).toBe(1);
  await harness.idle();
  const state = await harness.state(threadId);
  expect(state.toolCalls[0]?.status).toBe("denied");
  expect(state.messages.at(-1)?.bodyMd).toBe("Fait.");
  const log = activityPageSchema.parse(
    await (
      await lea.get(`/api/workspaces/${workspaceId}/activity?kind=approval`)
    ).json(),
  );
  expect(log.items.map((one) => one.summaryKey)).toEqual(["approvalExpired"]);
});

test("past a week, a vote is refused even before the sweep", async () => {
  const { max, call, vote } = await scene();
  harness
    .db()
    .update(toolCall)
    .set({ startedAt: new Date(Date.now() - 8 * 86_400_000) })
    .where(eq(toolCall.id, call?.id ?? ""))
    .run();
  expect((await vote(max, true)).status).toBe(409);
});

test("an ask nobody may decide any more is refused by the sweep", async () => {
  const { threadId, maxSeat, workspaceId } = await scene();
  const db = harness.db();
  // Léa and Max leave the workspace: nobody decides Teo's ask.
  db.delete(member).where(eq(member.id, maxSeat)).run();
  db.delete(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.role, "owner")))
    .run();
  expect(harness.expireAsks(Date.now())).toBe(1);
  await harness.idle();
  expect((await harness.state(threadId)).toolCalls[0]?.status).toBe("denied");
});
