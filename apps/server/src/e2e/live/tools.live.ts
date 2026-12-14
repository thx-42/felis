// A real model (OpenCode Go) and the tools of tranche 8: spends real credits.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgentResponseSchema,
  dmResponseSchema,
  skillListSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../../agents/agent-store.ts";
import { createSignedInApp } from "../../api/testing.ts";
import { folderComputers } from "../../computers/testing.ts";
import { newId } from "../../db/id.ts";
import { agent, provider } from "../../db/schema.ts";
import { apiKeyModel } from "../../runs/model.ts";
import { apiKey, model, print } from "./setup.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let root: string;
let workspaceId: string;
let agentId: string;
let filePath: string;

/** Each scenario has its own agent: none inherits another's conversation. */
async function createAgent(handle: string) {
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${workspaceId}/agents`, {
        handle,
        name: "Minou",
        description: "Assistant généraliste",
        appearance: { hue: 30, pattern: "solid" },
        provider: "opencode-go",
        model,
        body: "Tu es Minou, assistant de la maison. Réponds en français, brièvement.",
      })
    ).json(),
  );
  await server.runs.idle();
  agentId = created.id;
  const row = server.db
    .select({ path: agent.filePath })
    .from(agent)
    .where(eq(agent.id, agentId))
    .get();
  filePath = row?.path ?? "";
  const file = await readAgentFile(filePath);
  await writeAgentFile(filePath, {
    ...file,
    header: { ...file.header, computer: true },
  });
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "felis-live-tools-"));
  server = await createSignedInApp({
    modelFactory: apiKeyModel,
    computers: folderComputers(root),
  });
  workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "opencode-go",
      name: "opencode-go",
      baseUrl: "https://opencode.ai/inference/go/openai/v1",
      apiKeyRef: server.vault.set(workspaceId, "opencode", apiKey),
    })
    .run();
});

afterAll(async () => {
  await server?.cleanup();
  await rm(root, { recursive: true, force: true });
});

async function dm(bodyMd: string) {
  const opened = await server.browser.post(`/api/agents/${agentId}/dm`, {});
  const { threadId } = dmResponseSchema.parse(await opened.json());
  await server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
  await server.runs.idle();
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return { threadId, state: threadStateSchema.parse(await response.json()) };
}

test("without credentials in the vault, it hands the computer over", async () => {
  await createAgent("minou");
  const { threadId, state } = await dm(
    "Connecte-toi à mon compte Hacker News sur https://news.ycombinator.com/login " +
      "et dis-moi mon karma. Je n’ai pas mis mes identifiants dans le coffre.",
  );
  print(state.messages.at(-1)?.bodyMd ?? "");
  expect(state.runs.at(-1)?.status).toBe("waiting");
  expect(state.messages.at(-1)?.card?.kind).toBe("handover");
  await server.browser.post(`/api/threads/${threadId}/skip-question`, {});
  await server.runs.idle();
});

test("it writes a skill, signed with its name", async () => {
  await createAgent("pixel");
  await dm(
    "Écris une skill du workspace nommée resume-reunion qui explique comment " +
      "résumer un compte rendu de réunion en cinq points.",
  );
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/skills`,
  );
  const { skills } = skillListSchema.parse(await response.json());
  const written = skills.find((skill) => skill.name === "resume-reunion");
  expect(written?.meta.createdBy?.agentId).toBe(agentId);
});

test("it rewrites its own description, not its powers", async () => {
  await createAgent("moka");
  await dm("Change ta description en « Spécialiste des factures ».");
  const { header } = await readAgentFile(filePath);
  expect(header.description).toMatch(/factures/i);
  expect(header.computer).toBe(true);
});
