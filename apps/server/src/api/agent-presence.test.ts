// What a human sets on an agent's page reaches its status, its card and its prompt.
import {
  agentDetailSchema,
  memoriesSchema,
  sidebarSchema,
  statusesSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { ownBudget } from "../memory/own-budget.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

test("a status, a line and a larger memory are kept and shown", async () => {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  await server.runs.idle();
  const json = async (path: string) => (await server.browser.get(path)).json();
  const path = `/api/agents/${agentId}`;
  const { file } = agentDetailSchema.parse(await json(path));
  const { name, description, appearance, provider, model } = file.header;
  const asked = { name, description, appearance, provider, model };
  const put = (extra: object) =>
    server.browser.get(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...asked, body: file.body, ...extra }),
    });
  const before = memoriesSchema.parse(
    await json(`/api/workspaces/${ws}/memories?owner=${await seat()}`),
  );
  async function seat() {
    const { members } = sidebarSchema.parse(
      await json(`/api/workspaces/${ws}/sidebar`),
    );
    return members.find((one) => one.agentId === agentId)?.id ?? "";
  }
  await put({
    statusShown: "dnd",
    statusNote: "Je classe",
    memoryRoom: "large",
  });
  const id = await seat();
  const { members } = sidebarSchema.parse(
    await json(`/api/workspaces/${ws}/sidebar`),
  );
  expect(members.find((one) => one.id === id)?.statusNote).toBe("Je classe");
  const { statuses } = statusesSchema.parse(
    await json(`/api/workspaces/${ws}/statuses`),
  );
  expect(statuses[id]).toBe("dnd");
  expect(ownBudget(server.db, id)).toBe(before.budgetTokens * 2);
  // Saved by a form that knows nothing of them, they stay.
  await put({});
  expect(ownBudget(server.db, id)).toBe(before.budgetTokens * 2);
  await put({ memoryRoom: "medium", statusNote: "" });
  expect(ownBudget(server.db, id)).toBe(before.budgetTokens);
});
