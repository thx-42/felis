// Shared by the goal tests: a workspace of three agents, and what a human does.
import {
  boardSchema,
  createAgentResponseSchema,
  dmResponseSchema,
  type GoalDetail,
  goalDetailSchema,
  goalListSchema,
} from "@felis/shared";
import { eq, isNull } from "drizzle-orm";
import { afterEach, expect } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { boardsOf } from "../board/board-boards.ts";
import { agent, agentGroup, goal, member, user } from "../db/schema.ts";
import { createGroup, setPlace } from "../org/org-store.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type Act, castModel } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());
export const db = () => server.db;
export const browser = () => server.browser;
export const restart = () => server.runs.recover();
export const idle = () => server.runs.idle();

export const aim = {
  title: "Faire une app",
  objective: "Une app de dépenses.",
  criteria: ["Elle démarre", "Elle compte"],
};
export const met = (...values: boolean[]) => ({
  criteria: values.map((value, index) => ({
    number: index + 1,
    met: value,
    reason: value ? "vu" : "pas de total",
  })),
});

/** A workspace where Moka may lead Milo and Sora, each with its own script. */
export async function start(
  script: Record<string, Act[]>,
  verdicts: unknown[] = [met(true, true)],
) {
  const cast = castModel(verdicts);
  server = await createSignedInApp({ modelFactory: () => cast.model });
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const ids: Record<string, string> = {};
  await Promise.all(
    ["Milo", "Sora"].map(async (name) => {
      const made = await server.browser.post(`/api/workspaces/${ws}/agents`, {
        handle: name.toLowerCase(),
        name,
        description: "",
        appearance: { hue: 30, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: `Tu es ${name}.`,
      });
      ids[name] = createAgentResponseSchema.parse(await made.json()).id;
    }),
  );
  await server.runs.idle();
  const seat = (id: string) =>
    server.db.select().from(member).where(eq(member.agentId, id)).get()?.id ??
    "";
  const seats = {
    moka: seat(agentId),
    milo: seat(ids.Milo ?? ""),
    sora: seat(ids.Sora ?? ""),
  };
  cast.play(script);
  return { ws, humanId, agentId, ids, seats, cast };
}

/** Another account with a seat in the workspace, as a plain member or an owner. */
export async function secondMember(
  ws: string,
  role: "member" | "owner" = "member",
) {
  const signed = await server.signInSecondAccount();
  const account = server.db
    .select()
    .from(user)
    .where(eq(user.handle, "lea"))
    .get();
  const id = `lea-${role}`;
  server.db
    .insert(member)
    .values({
      id,
      workspaceId: ws,
      userId: account?.id,
      role,
      joinedAt: new Date(),
    })
    .run();
  return { browser: signed, memberId: id };
}

/** The agent becomes another human's personal one, which answers others. */
export function giveAway(handle: string): void {
  const id = "someone";
  const at = new Date();
  const email = `${id}@test.invalid`;
  server.db
    .insert(user)
    .values({ id, name: id, email, handle: id, createdAt: at, updatedAt: at })
    .run();
  server.db
    .update(agent)
    .set({ ownerUserId: id, answersOthers: true })
    .where(eq(agent.handle, handle))
    .run();
}

/** A word in a thread, as another tab of the human sends it. */
export const respond = (threadId: string) => server.runs.respond(threadId);

/** The group « Dev », its chief first. */
export function lead(ws: string, ...members: string[]): string {
  createGroup(server.db, ws, { name: "Dev", color: "blue" });
  const groupId = server.db.select().from(agentGroup).get()?.id ?? "";
  for (const id of members) {
    setPlace(server.db, ws, id, { reportsTo: null, groupId });
  }
  return groupId;
}

export async function ask(agentId: string, text: string) {
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
    bodyMd: text,
  });
  await server.runs.idle();
  return dm.threadId;
}

export const rootId = () =>
  server.db.select().from(goal).where(isNull(goal.parentId)).get()?.id ?? "";

export async function act(ws: string, path: string, body: unknown = {}) {
  const url = `/api/workspaces/${ws}/goals/${rootId()}${path}`;
  const response = await server.browser.post(url, body);
  expect(response.status, await response.clone().text()).toBeLessThan(300);
  await server.runs.idle();
  return read(ws);
}

export async function read(ws: string): Promise<GoalDetail> {
  const url = `/api/workspaces/${ws}/goals/${rootId()}`;
  return goalDetailSchema.parse(await (await server.browser.get(url)).json());
}

/** The titles on the board, or among its archived cards. */
export async function onBoard(ws: string, archived = false) {
  const [board] = boardsOf(server.db, ws);
  const url = `/api/workspaces/${ws}/boards/${board?.id}${archived ? "?archived=1" : ""}`;
  const body = boardSchema.parse(await (await server.browser.get(url)).json());
  return body.cards.map((card) => card.title);
}

/** What the Goals page reads. */
export async function list(ws: string) {
  const answer = await server.browser.get(`/api/workspaces/${ws}/goals`);
  return goalListSchema.parse(await answer.json()).goals;
}

export const set = (more = {}) => ({
  tool: { name: "set_goal", input: { ...aim, ...more } },
});
export const finish = {
  tool: { name: "finish_goal", input: { report: "Fait." } },
};
