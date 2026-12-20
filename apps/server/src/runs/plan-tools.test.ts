// Plan mode refuses write and management tools that do not go through
// authorize() with the thread's planning state (D-050).
import {
  createAgentResponseSchema,
  dmResponseSchema,
  roleBookSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { readAgentFile } from "../agents/agent-store.ts";
import { createAgentTool } from "../agents/chief-tools.ts";
import { editSelfTool } from "../agents/edit-self.ts";
import { createSignedInApp } from "../api/testing.ts";
import { createArtifact } from "../artifacts/artifact-store.ts";
import { artifactTool } from "../artifacts/artifact-tools.ts";
import { boardTool } from "../board/board-tools.ts";
import { postMessage } from "../chat/post-message.ts";
import { roomTool } from "../chat/room-tools.ts";
import { agent, member } from "../db/schema.ts";
import { libraryTool } from "../library/library-tools.ts";
import { memoryTool } from "../memory/memory-tools.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { roleTool } from "../roles/role-tools.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { writeSkillTool } from "../skills/write-skill.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

function roleCall(ws: string, path: string, method: string, body?: unknown) {
  return server.browser.get(`/api/workspaces/${ws}/roles${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

async function setUpRoles(ws: string, moka: string) {
  const first = await roleCall(ws, "", "POST", {
    name: "Chefs",
    color: "green",
    memberIds: [moka],
  });
  expect(first.status).toBe(200);
  const chefs = roleBookSchema
    .parse(await first.json())
    .roles.find((role) => role.name === "Chefs");
  expect(chefs).toBeTruthy();
  const rights = await roleCall(ws, `/${chefs?.id}`, "PATCH", {
    rights: { agents: true, roles: true },
  });
  expect(rights.status).toBe(200);
  const second = await roleCall(ws, "", "POST", {
    name: "Dev",
    color: "blue",
    memberIds: [],
  });
  expect(second.status).toBe(200);
  return (
    roleBookSchema
      .parse(await second.json())
      .roles.find((role) => role.name === "Dev")?.id ?? ""
  );
}

async function scene() {
  server = await createSignedInApp();
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const soraId = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        handle: "sora",
        name: "Sora",
        description: "",
        appearance: { hue: 30, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Sora.",
      })
    ).json(),
  ).id;
  await server.runs.idle();
  const seatOf = (id: string) =>
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, id))
      .get()?.id ?? "";
  const moka = seatOf(agentId);
  const sora = seatOf(soraId);
  const dev = await setUpRoles(ws, moka);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "/plan Range le fil.",
  });
  const made = createArtifact(server.db, {
    workspaceId: ws,
    kind: "app",
    title: "Plan",
    authorMemberId: moka,
    threadId: dm.threadId,
    visibility: "workspace",
    ownerUserId: null,
    files: [
      {
        path: "index.html",
        content: "<!doctype html><html><body><p>Avant</p></body></html>",
      },
    ],
  });
  const where = {
    db: server.db,
    registry: createSecretRegistry(),
    workspaceId: ws,
    agentMemberId: moka,
    threadId: dm.threadId,
    dataDir: server.dataDir,
    runId: "none",
  };
  return { ws, humanId, moka, sora, dev, dm, made, where };
}

type Scene = Awaited<ReturnType<typeof scene>>;

const failedOf = <T extends Record<string, { failed: boolean }>>(results: T) =>
  Object.fromEntries(
    Object.entries(results).map(([name, answer]) => [name, answer.failed]),
  );

async function attemptWrites({ where, made }: Scene) {
  return {
    chief: await createAgentTool(where, {
      handle: "planagent",
      name: "Plan",
      description: "",
      body: "Tu es un agent de plan.",
    }),
    role: roleTool(where, { who: "@sora", role: "Dev", held: true }),
    self: await editSelfTool(where, { name: "Moka Plan" }),
    memory: memoryTool(where, "remember", {
      scope: "shared",
      type: "permanent",
      text: "Note de plan",
    }),
    library: await libraryTool(where, "write_note", {
      path: "plan",
      content: "secret",
    }),
    board: boardTool(where, "create_card", {
      column: "À faire",
      title: "Plan",
    }),
    room: roomTool(where, "create_room", { name: "plan-room" }),
    artifact: await artifactTool(where, "edit_artifact", {
      artifact: made.id,
      base_version: 1,
      edits: [{ path: "index.html", old_text: "Avant", new_text: "Après" }],
    }),
    skill: await writeSkillTool(where, {
      name: "plan-skill",
      description: "Plan",
      body: "corps",
    }),
  };
}

test("plan mode refuses writes through every lookup tool", async () => {
  const context = await scene();
  const results = await attemptWrites(context);
  expect(failedOf(results)).toEqual({
    chief: true,
    role: true,
    self: true,
    memory: true,
    library: true,
    board: true,
    room: true,
    artifact: true,
    skill: true,
  });
  const book = readRoleBook(server.db, context.ws);
  expect(book.roles.find((role) => role.id === context.dev)?.memberIds).toEqual(
    [],
  );
  const created = server.db
    .select({ id: agent.id })
    .from(agent)
    .where(eq(agent.handle, "planagent"))
    .get();
  expect(created).toBeUndefined();
  const row = server.db
    .select({ filePath: agent.filePath })
    .from(agent)
    .where(eq(agent.handle, "moka"))
    .get();
  expect((await readAgentFile(row?.filePath ?? "")).header.name).toBe("Moka");
});

test("outside plan mode the same writes go through", async () => {
  const context = await scene();
  postMessage(server.db, {
    threadId: context.dm.threadId,
    authorMemberId: context.humanId,
    bodyMd: "Vas-y.",
  });
  const results = await attemptWrites(context);
  expect(failedOf(results)).toEqual({
    chief: false,
    role: false,
    self: false,
    memory: false,
    library: false,
    board: false,
    room: false,
    artifact: false,
    skill: false,
  });
});
