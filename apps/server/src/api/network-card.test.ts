// The local network of a computer: cut by default, opened by a human (D-396).
import {
  computerListSchema,
  localNetworkCardSchema,
  type SpawnerRequest,
  threadStateSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { createComputers } from "../computers/service.ts";
import { thread } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let ws: string;
let agentId: string;
let asked: SpawnerRequest[];
let script: ReturnType<typeof sequenceModel>;

const link = {
  connected: () => true,
  request: async (request: SpawnerRequest) => {
    asked.push(request);
    return { state: request.type === "computer.stop" ? "stopped" : "running" };
  },
} as unknown as SpawnerLink;

const reason = "Lire la température sur ta box domotique.";
const proposal: ScriptedStep = {
  tool: { name: "propose_local_network", input: { reason } },
};

beforeEach(async () => {
  asked = [];
  script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({
    modelFactory: () => script.model,
    computerService: (db) => createComputers({ db, link, notify: () => {} }),
  });
  ({ ws, agentId } = await workspaceWithMoka(server));
});

afterEach(() => server.cleanup());

async function computers(response: Response) {
  return computerListSchema.parse(await response.json()).computers;
}

/** A computer Moka may use, awake. */
async function awake() {
  const [added] = await computers(
    await server.browser.post(`/api/workspaces/${ws}/computers`, {
      name: "Bureau",
      memoryMb: 1024,
      sleepAfterMinutes: 5,
      localNetwork: false,
      agentIds: [agentId],
    }),
  );
  if (!added) throw new Error("no computer");
  await server.browser.post(
    `/api/computers/${added.id}/agents/${agentId}/control`,
    { action: "wake" },
  );
  return added;
}

const wake = (computerId: string) =>
  server.browser.post(
    `/api/computers/${computerId}/agents/${agentId}/control`,
    { action: "wake" },
  );
const lastStart = () =>
  asked.findLast((request) => request.type === "computer.start");

test("an agent offers to open the local network; one click does it and it goes on", async () => {
  const computer = await awake();
  expect(computer.localNetwork).toBe(false);
  expect(lastStart()).toMatchObject({ localNetwork: false });

  script = sequenceModel([proposal, { text: "Il fait 21 °C." }]);
  const threadId =
    server.db.select().from(thread).where(eq(thread.hidden, false)).all().at(-1)
      ?.id ?? "";
  const path = `/api/threads/${threadId}/messages`;
  await server.browser.post(path, { bodyMd: "Il fait combien au salon ?" });
  await server.runs.idle();
  const read = async () =>
    threadStateSchema.parse(await (await server.browser.get(path)).json());
  const offer = (await read()).messages.find(
    (row) => row.card?.kind === "local_network",
  );
  expect(offer?.card).toMatchObject({ reason });
  // Offered is not done.
  expect(
    asked.filter((request) => request.type === "computer.stop"),
  ).toHaveLength(0);

  const url = `/api/messages/${offer?.id}/network-card`;
  const elsewhere = await server.browser.post(url, { computerId: "nope" });
  expect(elsewhere.status).toBe(404);
  const accepted = await server.browser.post(url, { computerId: computer.id });
  expect(accepted.status).toBe(201);
  expect(localNetworkCardSchema.parse(await accepted.json()).applied).toBe(
    computer.id,
  );
  await server.runs.idle();
  expect((await read()).messages.at(-1)?.bodyMd).toBe("Il fait 21 °C.");

  const [open] = await computers(
    await server.browser.get(`/api/workspaces/${ws}/computers`),
  );
  expect(open).toMatchObject({ localNetwork: true, state: "stopped" });
  await wake(computer.id);
  expect(lastStart()).toMatchObject({ localNetwork: true });
  // The same card does not open anything twice.
  const again = await server.browser.post(url, { computerId: computer.id });
  expect(again.status).toBe(404);
});

test("the settings cut it again; the computer restarts on the other network", async () => {
  const computer = await awake();
  const save = (localNetwork: boolean) =>
    server.browser.get(`/api/computers/${computer.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Bureau",
        memoryMb: 1024,
        sleepAfterMinutes: 5,
        localNetwork,
        agentIds: [agentId],
      }),
    });
  const [open] = await computers(await save(true));
  expect(open).toMatchObject({ localNetwork: true, state: "stopped" });
  await wake(computer.id);
  expect(lastStart()).toMatchObject({ localNetwork: true });
  await save(false);
  await wake(computer.id);
  expect(lastStart()).toMatchObject({ localNetwork: false });
});
