// A group of agents always has a chief: at birth, and as its agents leave.
import { orgSchema, sidebarSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let ws: string;
let moka: string;
let nox: string;

const send = (method: string, path: string, body: unknown) =>
  server.browser.get(`/api/workspaces/${ws}/org${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const leave = (id: string) =>
  send("PUT", `/places/${id}`, { reportsTo: null, groupId: null });

beforeEach(async () => {
  server = await createSignedInApp();
  ({ ws } = await workspaceWithMoka(server));
  await server.browser.post(`/api/workspaces/${ws}/agents`, {
    handle: "nox",
    name: "Nox",
    description: "",
    appearance: { hue: 30, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es là.",
  });
  const { members } = sidebarSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/sidebar`)).json(),
  );
  const seat = (handle: string) =>
    members.find((one) => one.handle === handle)?.id ?? "";
  moka = seat("moka");
  nox = seat("nox");
});
afterEach(() => server.cleanup());

test("a group starts with its agents, the first as its chief", async () => {
  const alone = { name: "Voyages", color: "pink", memberIds: [] };
  expect((await send("POST", "/groups", alone)).status).toBe(400);
  const made = await send("POST", "/groups", {
    ...alone,
    memberIds: [nox, moka],
  });
  const org = orgSchema.parse(await made.json());
  expect(org.groups).toMatchObject([{ name: "Voyages", chiefMemberId: nox }]);
  expect(org.places).toContainEqual({
    memberId: moka,
    reportsTo: nox,
    groupId: org.groups[0]?.id,
  });
});

test("the chief who leaves hands over, the last agent stays", async () => {
  const body = { name: "Voyages", color: "pink", memberIds: [nox, moka] };
  await send("POST", "/groups", body);
  const org = orgSchema.parse(await (await leave(nox)).json());
  expect(org.groups[0]?.chiefMemberId).toBe(moka);
  expect((await leave(moka)).status).toBe(400);
});
