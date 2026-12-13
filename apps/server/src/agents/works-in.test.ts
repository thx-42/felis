// A personal agent takes its tools and computers where its owner lets it, and
// only while it works for them (D-229).
import {
  agentDetailSchema,
  createAgentResponseSchema,
  sidebarSchema,
  workspaceSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import type { SpawnerLink } from "../computers/link.ts";
import { computerIds } from "../computers/rows.ts";
import { createComputers } from "../computers/service.ts";
import { newId } from "../db/id.ts";
import { agent, mcpServer, member, run, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { answerWaiting, decide } from "../runs/decisions.ts";
import type { ExecuteDeps } from "../runs/execute.ts";
import { createJob } from "../runs/job.ts";
import { offeredTools } from "../runs/mcp-catalog.ts";
import { sequenceModel } from "../runs/testing.ts";
import { recordCall } from "../runs/tool-calls.ts";
import { readAgentFile, writeAgentFile } from "./agent-store.ts";
import { maySteer, seatFileFor } from "./personal-guard.ts";
import { readSeatFile } from "./seat.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let home: string;
let office: string;
let pixel: string;
let owner: string;

beforeEach(async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  home = (await workspaceWithMoka(server)).ws;
  const made = await server.browser.post("/api/workspaces", {
    name: "Bureau",
    icon: "B",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  office = workspaceSchema.parse(await made.json()).id;
  const created = await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  pixel = createAgentResponseSchema.parse(await created.json()).id;
  await server.runs.idle();
  owner = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  const path =
    server.db.select().from(agent).where(eq(agent.id, pixel)).get()?.filePath ??
    "";
  const file = await readAgentFile(path);
  await writeAgentFile(path, {
    ...file,
    header: {
      ...file.header,
      computer: true,
      mcp: [{ server: "notes" }],
      reportsTo: "moka",
    },
  });
});
afterEach(() => server.cleanup());

const allow = (workspaceIds: string[]) =>
  server.browser.get(`/api/agents/${pixel}/works-in`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workspaceIds }),
  });

function seatIn(workspaceId: string): string {
  const row = server.db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.agentId, pixel), eq(member.workspaceId, workspaceId)))
    .get();
  if (!row) throw new Error("no seat");
  return row.id;
}

/** A run of Pixel in the office's general room, asked for by `requester`. */
async function runInOffice(requester: string | null) {
  const sidebar = sidebarSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${office}/sidebar`)
    ).json(),
  );
  const threadId = sidebar.rooms[0]?.mainThreadId ?? "";
  return createJob(server.db, threadId, seatIn(office), requester);
}

test("its tools follow it where its owner allows, for its owner alone", async () => {
  const header = async (requester: string | null) =>
    (await seatFileFor(server.db, await runInOffice(requester))).header;
  expect((await header(owner)).computer).toBeUndefined();

  expect((await allow([office])).status).toBe(204);
  const mine = await header(owner);
  expect(mine).toMatchObject({ computer: true, mcp: [{ server: "notes" }] });
  expect(mine).not.toHaveProperty("reportsTo");
  expect((await header("stranger")).computer).toBeUndefined();
  expect((await header(null)).computer).toBeUndefined();
  // What has no requester to check, as a workflow's node, sees a visitor.
  const seen = await readSeatFile(server.db, seatIn(office));
  expect(seen.header.computer).toBeUndefined();

  await allow([]);
  expect((await header(owner)).computer).toBeUndefined();
});

test("its settings list its workspaces, and only those can be chosen", async () => {
  const places = async () => {
    const detail = await server.browser.get(`/api/agents/${pixel}`);
    return agentDetailSchema
      .parse(await detail.json())
      .personal?.places.map(({ id, home, allowed }) => ({ id, home, allowed }));
  };
  expect(await places()).toEqual([
    { id: home, home: true, allowed: true },
    { id: office, home: false, allowed: false },
  ]);
  expect((await allow([office, "elsewhere"])).status).toBe(404);
  await allow([office]);
  expect(await places()).toContainEqual({
    id: office,
    home: false,
    allowed: true,
  });
});

test("the sidebar says where its tools stay behind", async () => {
  const seen = async () => {
    const response = await server.browser.get(
      `/api/workspaces/${office}/sidebar`,
    );
    return sidebarSchema
      .parse(await response.json())
      .members.find((entry) => entry.handle === "pixel");
  };
  expect(await seen()).toMatchObject({ away: true, toolsOff: true });
  await allow([office]);
  expect(await seen()).not.toHaveProperty("toolsOff");
});

test("it uses its own servers, never one of the same name where it works", async () => {
  const server_ = (workspaceId: string, tool: string) => ({
    id: newId(),
    workspaceId,
    name: "notes",
    title: "Notes",
    config: {
      kind: "remote" as const,
      url: "https://notes.test/mcp",
      headers: {},
    },
    tools: [{ name: tool, description: "", inputSchema: {}, readOnly: true }],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  server.db
    .insert(mcpServer)
    .values([server_(home, "mine"), server_(office, "theirs")])
    .run();
  await allow([office]);
  const job = await runInOffice(owner);
  const { header } = await seatFileFor(server.db, job);
  const names = offeredTools(server.db, { ...job, header }).map(
    ({ tool }) => tool.name,
  );
  expect(names).toEqual(["mine"]);
});

test("it works on its own computer everywhere, one at a time", async () => {
  const link = {
    request: async (asked: { type: string; computerId: string }) =>
      asked.type === "exec"
        ? { exitCode: 0, stdout: asked.computerId }
        : { state: "running" },
  } as unknown as SpawnerLink;
  const computers = createComputers({
    db: server.db,
    link,
    notify: () => {},
    graceMs: 0,
  });
  const exec = async (seat: string) =>
    (await computers.access.exec(seat, { command: "ls", timeoutMs: 1000 }))
      .stdout;
  const own = await exec(seatIn(home));
  await expect(exec(seatIn(office))).rejects.toThrow();

  await allow([office]);
  expect(await exec(seatIn(office))).toBe(own);
  expect(computerIds(server.db, office)).toEqual([]);
  expect(computers.leases.heldBy(seatIn(home))).toBe(own);

  // A turn that ends at home leaves the computer to the one going on here.
  const job = await runInOffice(owner);
  computers.turnEnded(seatIn(home));
  expect(computers.leases.heldBy(seatIn(home))).toBe(own);
  server.db
    .update(run)
    .set({ status: "done" })
    .where(eq(run.id, job.runId))
    .run();
  computers.turnEnded(seatIn(office));
  expect(computers.leases.heldBy(seatIn(home))).toBeUndefined();
});

test("nobody but its owner directs a run that has its owner's powers", async () => {
  server.db
    .insert(user)
    .values({
      id: "lea",
      name: "Léa",
      email: "lea@example.test",
      handle: "lea",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();
  server.db
    .insert(member)
    .values({
      id: "lea-seat",
      workspaceId: office,
      userId: "lea",
      role: "member",
    })
    .run();
  await allow([office]);
  const job = await runInOffice(owner);
  expect(maySteer(server.db, job.runId, owner)).toBe(true);
  expect(maySteer(server.db, job.runId, "lea")).toBe(false);
  expect(maySteer(server.db, (await runInOffice("lea")).runId, "lea")).toBe(
    true,
  );

  const call = recordCall(server.db, {
    runId: job.runId,
    threadId: job.threadId,
    callId: "c1",
    toolName: "bash",
    input: { command: "ls" },
    summary: "ls",
    verdict: "ask",
  });
  const deps = { db: server.db } as ExecuteDeps;
  await expect(
    decide(
      deps,
      { userId: "lea", toolCallId: call.id, decision: { decision: "always" } },
      () => {},
    ),
  ).rejects.toMatchObject({ code: "AGENT_OWNER_ONLY" });
  // Her message does not answer it either: it gets its own answer.
  server.db
    .update(run)
    .set({ status: "waiting" })
    .where(eq(run.id, job.runId))
    .run();
  const resumed: string[] = [];
  const answer = (userId: string) =>
    answerWaiting(
      server.db,
      { threadId: job.threadId, messageId: "m1", bodyMd: "Oui", userId },
      (runId) => resumed.push(runId),
    );
  expect(answer("lea")).toBe(false);
  expect(resumed).toEqual([]);
  expect(answer(owner)).toBe(true);
  expect(resumed).toEqual([job.runId]);
});
