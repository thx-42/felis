// The Workflows screen over HTTP: save, read, launch, and proposals (D-081).
import {
  type WorkflowRunView,
  workflowDetailSchema,
  workflowGraphSchema,
  workflowProposalSchema,
  workflowRunsSchema,
  workflowsSchema,
  workspaceSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { newId } from "../db/id.ts";
import { member, workflowProposal } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const graph = workflowGraphSchema.parse({
  nodes: [
    { id: "go", type: "manual", config: {} },
    {
      id: "say",
      type: "message",
      config: {
        agent: "moka",
        destination: { kind: "dm", human: "teo" },
        text: "Bonjour",
      },
    },
  ],
  edges: [{ from: "go", to: "say" }],
});

const draft = { name: "Bonjour", description: "", graph, active: true };

async function startServer() {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Bonjour" }]).model,
  });
  return workspaceWithMoka(server);
}

async function readRuns(ws: string, id: string) {
  return workflowRunsSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${ws}/workflows/${id}/runs`)
    ).json(),
  );
}

/** Polls the runs endpoint until the newest one left "running". */
async function finishedRun(ws: string, id: string): Promise<WorkflowRunView> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const [run] = (await readRuns(ws, id)).runs;
    if (run && run.status !== "running") return run;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("the workflow run did not finish");
}

test("a workflow is created, read, listed, then launched and run", async () => {
  const { ws } = await startServer();
  const created = workflowDetailSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/workflows`, draft)
    ).json(),
  );
  expect(created).toMatchObject({ name: "Bonjour", active: true, graph });

  const read = workflowDetailSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${ws}/workflows/${created.id}`)
    ).json(),
  );
  expect(read).toEqual(created);

  const listed = workflowsSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/workflows`)).json(),
  );
  expect(listed.workflows).toMatchObject([{ id: created.id, lastRun: null }]);

  const launched = await server.browser.post(
    `/api/workspaces/${ws}/workflows/${created.id}/launch`,
    {},
  );
  expect(launched.status).toBe(202);
  expect(await launched.json()).toEqual({});
  await server.runs.idle();
  const run = await finishedRun(ws, created.id);
  expect(run.status).toBe("done");
  expect(run.steps).toContainEqual(
    expect.objectContaining({ nodeId: "say", status: "done" }),
  );

  const other = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Ailleurs",
        icon: "A",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  );
  const foreign = await server.browser.get(
    `/api/workspaces/${other.id}/workflows/${created.id}`,
  );
  expect(foreign.status).toBe(404);
});

test("only a workflow that can run is turned on", async () => {
  const { ws } = await startServer();
  const invalid = await server.browser.post(`/api/workspaces/${ws}/workflows`, {
    ...draft,
    graph: { nodes: [], edges: [] },
  });
  expect(invalid.status).toBe(400);
  // An active workflow must name agents that exist; a draft may wait.
  const stranger = structuredClone(draft);
  if (stranger.graph.nodes[1]?.type === "message") {
    stranger.graph.nodes[1].config.agent = "nobody";
  }
  const refused = await server.browser.post(
    `/api/workspaces/${ws}/workflows`,
    stranger,
  );
  expect(refused.status).toBe(400);
  expect(JSON.stringify(await refused.json())).toContain("@nobody");
  const saved = await server.browser.post(`/api/workspaces/${ws}/workflows`, {
    ...stranger,
    active: false,
  });
  expect(saved.status).toBe(201);
});

/** Inserts the proposal an agent would have drafted. */
function propose(ws: string, name: string, proposed = graph): string {
  const moka = server.db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, ws), eq(member.role, "agent")))
    .get();
  const id = newId();
  server.db
    .insert(workflowProposal)
    .values({
      id,
      workspaceId: ws,
      agentMemberId: moka?.id ?? "",
      name,
      description: "",
      graph: proposed,
      createdAt: new Date(),
    })
    .run();
  return id;
}

test("a proposal is read, accepted once, and another is declined", async () => {
  const { ws } = await startServer();
  const acceptedId = propose(ws, "Revue");
  const declinedId = propose(ws, "Autre");

  const read = workflowProposalSchema.parse(
    await (
      await server.browser.get(
        `/api/workspaces/${ws}/workflow-proposals/${acceptedId}`,
      )
    ).json(),
  );
  expect(read).toMatchObject({ name: "Revue", status: "pending" });

  const accepted = await server.browser.post(
    `/api/workspaces/${ws}/workflow-proposals/${acceptedId}/accept`,
    {},
  );
  const saved = workflowDetailSchema.parse(await accepted.json());
  expect(saved.name).toBe("Revue");
  const listed = workflowsSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/workflows`)).json(),
  );
  expect(listed.workflows.map((row) => row.id)).toContain(saved.id);

  const again = await server.browser.post(
    `/api/workspaces/${ws}/workflow-proposals/${acceptedId}/accept`,
    {},
  );
  expect(again.status).toBe(404);

  const declined = await server.browser.post(
    `/api/workspaces/${ws}/workflow-proposals/${declinedId}/decline`,
    {},
  );
  expect(declined.status).toBe(204);
  const after = workflowProposalSchema.parse(
    await (
      await server.browser.get(
        `/api/workspaces/${ws}/workflow-proposals/${declinedId}`,
      )
    ).json(),
  );
  expect(after.status).toBe("declined");
});

test("refuses an invalid schedule with its reason, and saves nothing", async () => {
  const { ws } = await startServer();
  const scheduled = workflowGraphSchema.parse({
    nodes: [{ id: "at", type: "schedule", config: { cron: "pas valide" } }],
    edges: [],
  });

  const refused = await server.browser.post(`/api/workspaces/${ws}/workflows`, {
    ...draft,
    graph: scheduled,
  });

  expect(refused.status).toBe(422);
  expect(await refused.json()).toMatchObject({ code: "INVALID_CRON" });
  const listed = await server.browser.get(`/api/workspaces/${ws}/workflows`);
  expect(workflowsSchema.parse(await listed.json()).workflows).toEqual([]);
});

test("a proposal naming what no longer exists stays pending", async () => {
  const { ws } = await startServer();
  const broken = structuredClone(graph);
  if (broken.nodes[1]?.type === "message") {
    broken.nodes[1].config.agent = "nobody";
  }
  const id = propose(ws, "Cassée", broken);
  const refused = await server.browser.post(
    `/api/workspaces/${ws}/workflow-proposals/${id}/accept`,
    {},
  );
  expect(refused.status).toBe(400);
  const after = workflowProposalSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${ws}/workflow-proposals/${id}`)
    ).json(),
  );
  expect(after.status).toBe("pending");
});

test("a save made from an older version is refused", async () => {
  const { ws } = await startServer();
  const created = workflowDetailSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/workflows`, draft)
    ).json(),
  );
  const path = `/api/workspaces/${ws}/workflows/${created.id}`;
  const base = { ...draft, baseUpdatedAt: created.updatedAt };
  const put = (body: object) =>
    server.browser.get(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const first = await put({ ...base, active: false });
  expect(first.status).toBe(200);
  const second = await put({ ...base, name: "Autre" });
  expect(second.status).toBe(409);
  const read = workflowDetailSchema.parse(
    await (await server.browser.get(path)).json(),
  );
  expect(read).toMatchObject({ name: "Bonjour", active: false });
});
