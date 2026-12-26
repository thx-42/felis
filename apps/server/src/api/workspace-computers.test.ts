// A human adds, sets up, wakes and deletes computers from the settings (D-242).
import {
  type ComputerConfig,
  computerListSchema,
  computerUsageSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { pino } from "pino";
import { afterEach, beforeEach, expect, test } from "vitest";
import { findSeat, seatCurrentAgents } from "../computers/agent-seats.ts";
import type { SpawnerLink } from "../computers/link.ts";
import { createComputers } from "../computers/service.ts";
import { agent, computer, member } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let ws: string;
let agentId: string;
let asked: { type: string; memoryBytes?: number }[];

const link = {
  request: async (request: { type: string }) => {
    asked.push(request);
    return {
      state: request.type === "computer.stop" ? "stopped" : "running",
    };
  },
} as unknown as SpawnerLink;

const config: ComputerConfig = {
  name: "Bureau",
  memoryMb: 1024,
  sleepAfterMinutes: 5,
  localNetwork: false,
  agentIds: [],
};

/** Calls a route and reads the list of computers it answers with. */
async function call(method: string, path: string, body?: unknown) {
  const response = await server.browser.get(`/api${path}`, {
    method,
    ...(body !== undefined && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const answer: unknown = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(answer));
  return computerListSchema.parse(answer).computers;
}

beforeEach(async () => {
  asked = [];
  server = await createSignedInApp({
    computerService: (db) => createComputers({ db, link, notify: () => {} }),
  });
  ({ ws, agentId } = await workspaceWithMoka(server));
});

afterEach(() => server.cleanup());

test("adds a computer for the agents chosen, changes it, deletes it", async () => {
  const [added] = await call("POST", `/workspaces/${ws}/computers`, {
    ...config,
    agentIds: [agentId],
  });
  expect(added).toMatchObject({
    name: "Bureau",
    memoryMb: 1024,
    sleepAfterMinutes: 5,
    state: "absent",
    agents: [{ agentId, state: "asleep", activity: null, asleepSince: null }],
  });

  const [changed] = await call("PUT", `/computers/${added?.id}`, {
    ...config,
    name: "Atelier",
    memoryMb: 4096,
    sleepAfterMinutes: null,
  });
  expect(changed).toMatchObject({
    name: "Atelier",
    memoryMb: 4096,
    sleepAfterMinutes: null,
    agents: [],
  });
  await expect(
    call("PUT", `/computers/${added?.id}`, { ...config, memoryMb: 1 }),
  ).rejects.toThrow();
  expect(await call("DELETE", `/computers/${added?.id}`)).toEqual([]);
});

test("wakes one agent, gives a running computer more room, puts all to sleep", async () => {
  const [added] = await call("POST", `/workspaces/${ws}/computers`, {
    ...config,
    agentIds: [agentId],
  });
  const at = `/computers/${added?.id}`;
  const [awake] = await call("POST", `${at}/agents/${agentId}/control`, {
    action: "wake",
  });
  expect(awake).toMatchObject({
    state: "running",
    asleepSince: null,
    agents: [{ state: "awake", activity: "terminal" }],
  });

  await call("PUT", at, { ...config, memoryMb: 2048, agentIds: [agentId] });
  expect(asked.at(-1)).toMatchObject({ memoryBytes: 2048 * 1024 * 1024 });

  const [asleep] = await call("POST", `${at}/sleep`);
  expect(asleep?.state).toBe("stopped");
  expect(asleep?.asleepSince).toEqual(expect.any(Number));
  expect(asleep?.agents[0]?.state).toBe("asleep");

  const [held] = await call("POST", `${at}/agents/${agentId}/control`, {
    action: "take",
  });
  expect(held?.agents[0]).toMatchObject({ state: "awake", takenOver: true });
});

test("an agent without the right cannot be woken there", async () => {
  const [added] = await call("POST", `/workspaces/${ws}/computers`, config);
  await expect(
    call("POST", `/computers/${added?.id}/agents/${agentId}/control`, {
      action: "wake",
    }),
  ).rejects.toThrow("NO_COMPUTER");
  expect(asked).toEqual([]);
});

test("a deleted agent can no longer be given a computer", async () => {
  server.db
    .update(agent)
    .set({ retiredAt: new Date() })
    .where(eq(agent.id, agentId))
    .run();
  const listed = await call("POST", `/workspaces/${ws}/computers`, {
    ...config,
    agentIds: [agentId],
  });
  expect(listed.flatMap((entry) => entry.agents)).toEqual([]);
});

test("agents of a computer from before the seats keep its sessions", async () => {
  const [added] = await call("POST", `/workspaces/${ws}/computers`, {
    ...config,
    agentIds: [agentId],
  });
  server.db.update(computer).set({ seatsPending: true }).run();
  await seatCurrentAgents(server.db, pino({ enabled: false }));
  const moka = server.db
    .select()
    .from(member)
    .all()
    .find((row) => row.agentId === agentId);
  expect(findSeat(server.db, added?.id ?? "", moka?.id ?? "")).toMatchObject({
    number: 1,
    name: "moka",
    inherits: true,
  });
});

test("usage starts empty, over four weeks", async () => {
  const response = await server.browser.get(
    `/api/workspaces/${ws}/computer-usage`,
  );
  const usage = computerUsageSchema.parse(await response.json());
  expect(usage.days).toHaveLength(28);
  expect(usage.entries).toEqual([]);
});
