// A human places agents in the org chart, groups them, and sets a heartbeat.
import {
  agentDetailSchema,
  agentHierarchyViewSchema,
  createAgentResponseSchema,
  orgSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member, schedule } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const none = { directLine: null, heartbeat: null };

async function withPixel() {
  server = await createSignedInApp();
  const found = await workspaceWithMoka(server);
  const pixel = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${found.ws}/agents`, {
        handle: "pixel",
        name: "Pixel",
        description: "",
        appearance: { hue: 30, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Pixel.",
      })
    ).json(),
  ).id;
  const seat = (agentId: string) =>
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  return { ...found, pixel, moka: found.agentId, seat };
}

const send = (path: string, method: string, body?: unknown) =>
  server.browser.get(path, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

test("an agent gets a direct line to a human and wakes on its rhythm", async () => {
  const { pixel } = await withPixel();
  const put = (body: unknown) =>
    send(`/api/agents/${pixel}/hierarchy`, "PUT", body);
  const placed = await put({
    ...none,
    directLine: "teo",
    heartbeat: { everyMinutes: 30, from: "08:00", to: "22:00" },
  });
  expect(agentHierarchyViewSchema.parse(await placed.json())).toMatchObject({
    directLine: "teo",
  });
  const beats = () =>
    server.db.select().from(schedule).where(eq(schedule.kind, "heartbeat"));
  expect(beats().all()).toHaveLength(1);
  expect((await put({ ...none, directLine: "moka" })).status).toBe(400);
  // By day only, once its nights are quiet.
  await put({ ...none, heartbeat: { everyMinutes: 60 } });
  const detail = agentDetailSchema.parse(
    await (await server.browser.get(`/api/agents/${pixel}`)).json(),
  );
  const { name, description, appearance, provider, model } = detail.file.header;
  const { body } = detail.file;
  const asked = { name, description, appearance, provider, model, body };
  await send(`/api/agents/${pixel}`, "PUT", { ...asked, quietNights: true });
  expect(beats().get()?.payload?.rhythm).toContain("07:00");
  await put(none);
  expect(beats().all()).toHaveLength(0);
});

test("a human places agents and groups them; loops and twin names are refused", async () => {
  const { ws, humanId, pixel, moka, seat } = await withPixel();
  const org = `/api/workspaces/${ws}/org`;
  const mokaSeat = seat(moka);
  const pixelSeat = seat(pixel);
  await send(`${org}/places/${mokaSeat}`, "PUT", {
    reportsTo: humanId,
    groupId: null,
  });
  const created = orgSchema.parse(
    await (
      await send(`${org}/groups`, "POST", {
        name: "Design",
        color: "pink",
        memberIds: [pixelSeat],
      })
    ).json(),
  );
  const design = created.groups[0]?.id ?? "";
  const joined = orgSchema.parse(
    await (
      await send(`${org}/places/${pixelSeat}`, "PUT", {
        reportsTo: mokaSeat,
        groupId: design,
      })
    ).json(),
  );
  expect(joined.groups[0]?.chiefMemberId).toBe(pixelSeat);
  expect(joined.places).toContainEqual({
    memberId: pixelSeat,
    reportsTo: mokaSeat,
    groupId: design,
  });
  const loop = await send(`${org}/places/${mokaSeat}`, "PUT", {
    reportsTo: pixelSeat,
    groupId: null,
  });
  expect(loop.status).toBe(400);
  const twin = await send(`${org}/groups`, "POST", {
    name: "design",
    color: "blue",
    memberIds: [mokaSeat],
  });
  expect(twin.status).toBe(409);
});
