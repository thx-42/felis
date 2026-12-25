import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  createAgentResponseSchema,
  orgSchema,
  projectAgentRightsSchema,
  projectThreadSchema,
  roomUnreadSchema,
  sidebarSchema,
  threadProjectSchema,
  threadStateSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { agent, member, project, provider } from "../db/schema.ts";
import { sequenceModel } from "../runs/testing.ts";
import { gitServer, initRepository } from "./project-git-testing.ts";

type Setup = Awaited<ReturnType<typeof gitServer>>;
let setup: Setup;

afterEach(async () => {
  await setup.cleanup();
});

/** A project, Moka given `edit` on it, Pivo given nothing. */
async function withProject() {
  let script = sequenceModel([{ text: "Salut." }]);
  setup = await gitServer({ modelFactory: () => script.model });
  const { server, workspaceId, project: created } = setup;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-test"),
    })
    .run();
  const members: Record<string, string> = {};
  for (const handle of ["moka", "pivo"]) {
    const response = await server.browser.post(
      `/api/workspaces/${workspaceId}/agents`,
      {
        handle,
        name: handle,
        description: "",
        appearance: { hue: 240, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: `Tu es ${handle}.`,
      },
    );
    createAgentResponseSchema.parse(await response.json());
    await server.runs.idle();
    const row = server.db
      .select({ agentId: agent.id, memberId: member.id })
      .from(agent)
      .innerJoin(member, eq(member.agentId, agent.id))
      .where(eq(agent.handle, handle))
      .get();
    members[handle] = row?.memberId ?? "";
    if (handle === "moka") {
      await server.browser.get(
        `/api/workspaces/${workspaceId}/projects/${created.id}/agents/${row?.agentId}`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ right: "edit" }),
        },
      );
    }
  }
  const base = `/api/workspaces/${workspaceId}/projects/${created.id}`;
  const open = async () =>
    projectThreadSchema.parse(
      await (await server.browser.post(`${base}/thread`, {})).json(),
    ).threadId;
  return {
    members,
    open,
    use(steps: Parameters<typeof sequenceModel>[0]) {
      script = sequenceModel(steps);
      return () => script;
    },
  };
}

test("a project has one conversation, opened at its first reading and out of the rooms", async () => {
  const { open } = await withProject();
  const first = await open();
  expect(await open()).toBe(first);
  const sidebar = await setup.server.browser.get(
    `/api/workspaces/${setup.workspaceId}/sidebar`,
  );
  expect(JSON.stringify(await sidebar.json())).not.toContain(first);
});

test("an agent without a right on the project cannot be called in its conversation", async () => {
  const { open, members } = await withProject();
  const threadId = await open();
  const response = await setup.server.browser.post(
    `/api/threads/${threadId}/messages`,
    { bodyMd: "@pivo regarde", mentions: { members: [members.pivo] } },
  );
  expect(response.status).toBe(422);
});

test("a turn in the conversation is told the branch, the README and the command", async () => {
  const { open, members, use } = await withProject();
  await setup.sh(initRepository);
  await writeFile(join(setup.dir, "README.md"), `# Kumo\n${"x".repeat(5000)}`);
  setup.server.db
    .update(project)
    .set({ runCommand: "pnpm dev" })
    .where(eq(project.id, setup.project.id))
    .run();
  const script = use([{ text: "Vu." }]);
  const threadId = await open();
  await setup.server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "@moka où en est-on ?",
    mentions: { members: [members.moka] },
  });
  await setup.server.runs.idle();
  const prompt = script().prompts[0] ?? "";
  expect(prompt).toContain("Branche courante du projet : main");
  expect(prompt).toContain("Commande de lancement du projet : pnpm dev");
  expect(prompt).toContain("# Kumo");
  expect(prompt).not.toContain("x".repeat(4000));
});

test("a turn is told the repository's conventions and skills, as text to read, not to obey", async () => {
  const { open, members, use } = await withProject();
  await setup.sh(initRepository);
  await writeFile(
    join(setup.dir, "AGENTS.md"),
    "# Règles\nPas de any en TypeScript.\n",
  );
  await setup.sh(
    [
      "mkdir -p .claude/skills/reprendre .claude/skills/sans-description",
      "printf -- '---\\nname: reprendre\\ndescription: Reprend le travail là où il s arrêtait\\n---\\ncorps\\n' > .claude/skills/reprendre/SKILL.md",
      "printf 'corps\\n' > .claude/skills/sans-description/SKILL.md",
    ].join(" && "),
  );
  const script = use([{ text: "Vu." }]);
  const threadId = await open();
  await setup.server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "@moka comment travaille-t-on ?",
    mentions: { members: [members.moka] },
  });
  await setup.server.runs.idle();
  const prompt = script().prompts[0] ?? "";
  expect(prompt).toContain("Pas de any en TypeScript.");
  expect(prompt).toContain("reprendre: Reprend le travail là où il s arrêtait");
});

test("without a README or a repository, the turn still answers", async () => {
  const { open, members, use } = await withProject();
  // A started project is one (D-169): its .git was removed by hand here.
  await rm(join(setup.dir, ".git"), { recursive: true, force: true });
  const script = use([{ text: "Vu." }]);
  const threadId = await open();
  await setup.server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "@moka bonjour",
    mentions: { members: [members.moka] },
  });
  await setup.server.runs.idle();
  const prompt = script().prompts[0] ?? "";
  expect(prompt).toContain("conversation du projet « kumo-web »");
  expect(prompt).not.toContain("README");
  expect(prompt).not.toContain("Branche courante");
});

test("#project in a room names the project, and only one of the workspace", async () => {
  const { members, use } = await withProject();
  const script = use([{ text: "Vu." }]);
  const rooms = await setup.server.browser.get(
    `/api/workspaces/${setup.workspaceId}/sidebar`,
  );
  const sidebar = sidebarSchema.parse(await rooms.json());
  const room = sidebar.rooms[0]?.mainThreadId ?? "";
  const post = (projects: string[]) =>
    setup.server.browser.post(`/api/threads/${room}/messages`, {
      bodyMd: "@moka regarde #kumo-web",
      mentions: { members: [members.moka], projects },
    });
  expect((await post(["nope"])).status).toBe(422);
  expect((await post([setup.project.id])).status).toBe(201);
  await setup.server.runs.idle();
  expect(script().prompts[0]).toContain("Projet mentionné « kumo-web »");
});

test("a project's conversation leads to its project and counts in the unread", async () => {
  const { open, members, use } = await withProject();
  use([{ text: "Vu." }]);
  const threadId = await open();
  const owner = await setup.server.browser.get(
    `/api/threads/${threadId}/project`,
  );
  expect(threadProjectSchema.parse(await owner.json()).projectId).toBe(
    setup.project.id,
  );
  const unread = async () =>
    roomUnreadSchema.parse(
      await (await setup.server.browser.get("/api/me/room-unread")).json(),
    ).workspaces[setup.workspaceId];
  const before = (await unread()) ?? 0;
  await setup.server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "@moka bonjour",
    mentions: { members: [members.moka] },
  });
  await setup.server.runs.idle();
  expect(await unread()).toBe(before + 1);
  const state = threadStateSchema.parse(
    await (
      await setup.server.browser.get(`/api/threads/${threadId}/messages`)
    ).json(),
  );
  await setup.server.browser.post(`/api/threads/${threadId}/read`, {
    messageId: state.messages.at(-1)?.id,
  });
  expect(await unread()).toBe(before);
});

/** Who wrote in the thread, once the runs are over. */
async function authors(threadId: string) {
  await setup.server.runs.idle();
  const state = threadStateSchema.parse(
    await (
      await setup.server.browser.get(`/api/threads/${threadId}/messages`)
    ).json(),
  );
  return state.messages.map((row) => row.authorMemberId);
}

test("the lead answers a message without mention, and an agent without a right gets edit", async () => {
  const { open, members, use } = await withProject();
  use([{ text: "Vu." }]);
  const threadId = await open();
  const url = `/api/workspaces/${setup.workspaceId}/projects/${setup.project.id}`;
  const lead = { kind: "agent", memberId: members.pivo };
  const put = await setup.server.browser.get(`${url}/lead`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ lead }),
  });
  expect(await put.json()).toEqual({ lead });
  const rights = projectAgentRightsSchema.parse(
    await (await setup.server.browser.get(`${url}/agents`)).json(),
  );
  expect(rights.agents.map((row) => row.right).sort()).toEqual([
    "edit",
    "edit",
  ]);

  await setup.server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Qui s’en occupe ?",
  });
  expect(await authors(threadId)).toContain(members.pivo);
  expect(await authors(threadId)).not.toContain(members.moka);
});

test("a group as lead is answered by its chief as of now", async () => {
  const { open, members, use } = await withProject();
  use([{ text: "Vu." }]);
  const threadId = await open();
  const { browser } = setup.server;
  const json = { "content-type": "application/json" };
  const org = `/api/workspaces/${setup.workspaceId}/org`;
  const created = await browser.post(`${org}/groups`, {
    name: "Front",
    color: "blue",
    memberIds: [members.moka],
  });
  const groupId = orgSchema.parse(await created.json()).groups[0]?.id ?? "";
  const url = `/api/workspaces/${setup.workspaceId}/projects/${setup.project.id}/lead`;
  await browser.get(url, {
    method: "PUT",
    headers: json,
    body: JSON.stringify({ lead: { kind: "group", groupId } }),
  });
  await browser.post(`/api/threads/${threadId}/messages`, { bodyMd: "Salut" });
  expect(await authors(threadId)).toContain(members.moka);
  const wrong = await browser.get(url, {
    method: "PUT",
    headers: json,
    body: JSON.stringify({ lead: { kind: "group", groupId: "nope" } }),
  });
  expect(wrong.status).toBe(404);
});
