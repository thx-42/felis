import { sensorCreatedSchema, workflowGraphSchema } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { member, message, thread } from "../db/schema.ts";
import { maxExternalChars } from "../proactive/quarantine.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { jsonModel } from "../runs/testing.ts";
import { hookRoutes, maxWebhookBytes } from "./hooks.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

/** Waits for a background workflow to leave what the test reads. */
async function waitFor<T>(read: () => T | undefined): Promise<T> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("The workflow did not finish in time.");
}

function graphFor(sensorId: string) {
  return workflowGraphSchema.parse({
    nodes: [
      { id: "hook", type: "webhook", config: { sensor: sensorId } },
      { id: "read", type: "quarantine", config: { agent: "moka" } },
      {
        id: "tell",
        type: "message",
        config: {
          agent: "moka",
          destination: { kind: "dm", human: "teo" },
          text: "{{ read.summary }}",
        },
      },
    ],
    edges: [
      { from: "hook", to: "read" },
      { from: "read", to: "tell" },
    ],
  });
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

function hook(id: string, authorization?: string) {
  return server.app.request(`/hooks/${id}`, {
    method: "POST",
    ...(authorization === undefined ? {} : { headers: { authorization } }),
    body: "hello",
  });
}

test("a webhook needs its bearer secret and answers how many workflows it launched", async () => {
  const { model } = jsonModel({
    title: "Push",
    summary: "Un dépôt a poussé",
    answer: null,
    fields: {},
  });
  server = await createSignedInApp({ modelFactory: () => model });
  const { ws, humanId } = await workspaceWithMoka(server);
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, ws), eq(member.role, "agent")))
      .get()?.id ?? "";

  const createdResponse = await server.browser.post(
    `/api/workspaces/${ws}/sensors`,
    { name: "Dépôt", config: { kind: "webhook" } },
  );
  const created = sensorCreatedSchema.parse(await createdResponse.json());
  const secret = created.hook?.secret ?? "";
  expect(created.hook?.url).toBe(`/hooks/${created.id}`);
  expect(secret).not.toBe("");
  server.workflows.save(
    { workspaceId: ws, memberId: humanId },
    {
      name: "Dépôts",
      description: "",
      graph: graphFor(created.id),
      active: true,
    },
  );

  expect((await hook(created.id)).status).toBe(401);
  expect(
    (await hook(created.id, `Bearer ${"x".repeat(secret.length)}`)).status,
  ).toBe(401);

  const accepted = await hook(created.id, `Bearer ${secret}`);
  expect(accepted.status).toBe(202);
  expect(await accepted.json()).toEqual({ launched: 1 });

  const body = await waitFor(() => {
    const sent = sentTo(mokaId);
    return sent.length > 0 ? sent : undefined;
  });
  expect(body).toContain("Un dépôt a poussé");
});

async function createHook() {
  server = await createSignedInApp();
  const { ws, humanId } = await workspaceWithMoka(server);
  const created = sensorCreatedSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/sensors`, {
        name: "Hook",
        config: { kind: "webhook" },
      })
    ).json(),
  );
  server.workflows.save(
    { workspaceId: ws, memberId: humanId },
    {
      name: "Hook",
      description: "",
      graph: workflowGraphSchema.parse({
        nodes: [
          { id: "hook", type: "webhook", config: { sensor: created.id } },
        ],
        edges: [],
      }),
      active: true,
    },
  );
  return { id: created.id, secret: created.hook?.secret ?? "" };
}

test("repeated delivery ids are deduplicated and excess requests are rate limited", async () => {
  const { id, secret } = await createHook();
  const auth = `Bearer ${secret}`;
  const send = (
    app: ReturnType<typeof hookRoutes>,
    headers: Record<string, string>,
  ) =>
    app.request(`/hooks/${id}`, {
      method: "POST",
      headers: { authorization: auth, ...headers },
      body: "hello",
    });
  const guarded = hookRoutes(
    server.db,
    server.vault,
    server.workflows,
    undefined,
    {
      deliveryWindowMs: 30,
      maxRequests: 10,
    },
  );
  const first = await send(guarded, { "x-felis-delivery": "d1" });
  expect(first.status).toBe(202);
  expect(await first.json()).toEqual({ launched: 1 });
  const duplicate = await send(guarded, { "x-felis-delivery": "d1" });
  expect(duplicate.status).toBe(202);
  expect(await duplicate.json()).toEqual({ launched: 0 });
  await new Promise((resolve) => setTimeout(resolve, 50));
  const later = await send(guarded, { "x-felis-delivery": "d1" });
  expect(await later.json()).toEqual({ launched: 1 });

  const appHook = () =>
    server.app.request(`/hooks/${id}`, {
      method: "POST",
      headers: { authorization: auth },
      body: "hello",
    });
  for (let index = 0; index < 60; index += 1) {
    expect((await appHook()).status).toBe(202);
  }
  const refused = await appHook();
  expect(refused.status).toBe(429);
  expect(await refused.json()).toMatchObject({ code: "WEBHOOK_RATE_LIMITED" });
});

test("a delivery refused as too long may be sent again, shortened", async () => {
  const { id, secret } = await createHook();
  const send = (body: string) =>
    server.app.request(`/hooks/${id}`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "x-felis-delivery": "d1" },
      body,
    });
  expect((await send("x".repeat(maxExternalChars + 1))).status).toBe(413);
  expect(await (await send("hello")).json()).toEqual({ launched: 1 });
});

test("an unknown webhook answers 404", async () => {
  server = await createSignedInApp();
  const response = await hook("missing", "Bearer anything");
  expect(response.status).toBe(404);
});

test("a webhook too large is refused before it is read", async () => {
  server = await createSignedInApp();
  const response = await server.app.request("/hooks/missing", {
    method: "POST",
    headers: { authorization: "Bearer anything" },
    body: "x".repeat(maxWebhookBytes + 1),
  });
  expect(response.status).toBe(413);
});
