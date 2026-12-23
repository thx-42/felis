import {
  codeSettingsViewSchema,
  defaultBranchPrefix,
  projectSessionSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq, isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member } from "../db/schema.ts";
import { type AgentSetup, startWithAgent } from "./project-agent-testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>> | undefined;
let started: AgentSetup | undefined;

afterEach(async () => {
  await started?.cleanup();
  started = undefined;
  await server?.cleanup();
  server = undefined;
});

async function workspace() {
  const app = await createSignedInApp();
  server = app;
  const id = workspaceSchema.parse(
    await (
      await app.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const send = (path: string, method: string, body?: unknown) =>
    app.browser.get(`/api/workspaces/${id}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  return { id, send };
}

test("reads and saves code settings, and refuses a member without the workspace right", async () => {
  const { id, send } = await workspace();
  const initial = codeSettingsViewSchema.parse(
    await (await send("/code-settings", "GET")).json(),
  );
  expect(initial).toEqual({
    settings: {
      newSessionBranch: "own",
      branchPrefix: defaultBranchPrefix,
      dropBranchOnMerge: true,
      defaultMode: null,
      defaultResponder: null,
    },
    canEdit: true,
  });
  const settings = {
    newSessionBranch: "current",
    branchPrefix: "felis/",
    dropBranchOnMerge: false,
    defaultMode: "auto",
    defaultResponder: null,
  };
  const saved = codeSettingsViewSchema.parse(
    await (await send("/code-settings", "PUT", settings)).json(),
  );
  expect(saved).toEqual({ settings, canEdit: true });

  server?.db
    .update(member)
    .set({ role: "member" })
    .where(eq(member.workspaceId, id))
    .run();
  const memberView = codeSettingsViewSchema.parse(
    await (await send("/code-settings", "GET")).json(),
  );
  expect(memberView).toEqual({ settings, canEdit: false });
  const refused = await send("/code-settings", "PUT", settings);
  expect(refused.status).toBe(403);
});

test("refuses an invalid branch prefix and keeps the previous settings", async () => {
  const { send } = await workspace();
  for (const branchPrefix of ["bad prefix", "feat..x", "-leading", "a//b"]) {
    const refused = await send("/code-settings", "PUT", {
      newSessionBranch: "own",
      branchPrefix,
      dropBranchOnMerge: true,
      defaultMode: null,
      defaultResponder: null,
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: "INVALID_REQUEST" });
  }
  const view = codeSettingsViewSchema.parse(
    await (await send("/code-settings", "GET")).json(),
  );
  expect(view.settings.branchPrefix).toBe(defaultBranchPrefix);
});

test("a new session uses the chosen branch prefix, starting mode and responder", async () => {
  const { setup, base } = await startWithAgent("edit", [{ text: "Ok." }]);
  started = setup;
  await setup.sh("git add -A && git commit -qm départ --allow-empty");
  const { server: app, workspaceId } = setup;
  const agentMemberId =
    app.db
      .select({ id: member.id })
      .from(member)
      .where(isNotNull(member.agentId))
      .get()?.id ?? "";
  const put = await app.browser.get(
    `/api/workspaces/${workspaceId}/code-settings`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        newSessionBranch: "own",
        branchPrefix: "felis/",
        dropBranchOnMerge: true,
        defaultMode: "auto",
        defaultResponder: {
          kind: "model",
          provider: "deepseek",
          model: "deepseek-chat",
        },
      }),
    },
  );
  expect(put.status).toBe(200);
  const response = await app.browser.post(`${base}/sessions`, {
    agentMemberId,
    title: "Choix du créneau",
  });
  expect(response.status).toBe(201);
  const created = projectSessionSchema.parse(await response.json());
  expect(created.branch).toMatch(/^felis\/choix-du-creneau-/);
  expect(created.mode).toBe("auto");
  expect(created.responder).toEqual({
    kind: "model",
    provider: "deepseek",
    model: "deepseek-chat",
  });
});
