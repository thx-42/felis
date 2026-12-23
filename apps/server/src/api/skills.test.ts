import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  skillHistorySchema,
  skillListSchema,
  skillSchema,
  skillsSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import {
  agent as agentTable,
  handle as handleTable,
  member as memberTable,
} from "../db/schema.ts";
import { parseSkillFile } from "../skills/skill-file.ts";
import { recordUse } from "../skills/skill-history.ts";
import { skillFilePath } from "../skills/skill-store.ts";
import { createSignedInApp } from "./testing.ts";

const description = "Résumé de la réunion d'équipe";
const body = "# Réunion\n\n- Décisions : livrer vendredi\n- Accents : éàü\n";
let server: Awaited<ReturnType<typeof createSignedInApp>>;
let workspaceId: string;

beforeAll(async () => {
  server = await createSignedInApp();
  const response = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  workspaceId = workspaceSchema.parse(await response.json()).id;
});

afterAll(async () => {
  await server.cleanup();
});

function skillUrl(name: string): string {
  return `/api/workspaces/${workspaceId}/skills/${encodeURIComponent(name)}`;
}

function saveSkill(name: string, input: { description: string; body: string }) {
  return server.browser.get(skillUrl(name), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

async function listedSkills() {
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/skills`,
  );
  return skillListSchema.parse(await response.json());
}

function postJson(url: string, body: unknown) {
  return server.browser.get(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("creates, lists, reads and updates a skill on disk", async () => {
  const created = await saveSkill("resume-reunion", { description, body });
  expect(created.status).toBe(200);
  expect(skillSchema.parse(await created.json())).toEqual({
    name: "resume-reunion",
    description,
    body,
  });

  const listed = await server.browser.get(
    `/api/workspaces/${workspaceId}/skills`,
  );
  expect(skillsSchema.parse(await listed.json())).toEqual({
    skills: [{ name: "resume-reunion", description }],
  });

  const read = await server.browser.get(skillUrl("resume-reunion"));
  expect(skillSchema.parse(await read.json())).toEqual({
    name: "resume-reunion",
    description,
    body,
  });

  const file = await readFile(
    skillFilePath(server.dataDir, workspaceId, "resume-reunion"),
    "utf8",
  );
  expect(
    file.startsWith(
      `---\nname: resume-reunion\ndescription: ${description}\n---\n`,
    ),
  ).toBe(true);
  expect(file.endsWith(body)).toBe(true);

  const updated = await saveSkill("resume-reunion", {
    description: "Compte rendu de la réunion",
    body,
  });
  expect(skillSchema.parse(await updated.json())).toMatchObject({
    description: "Compte rendu de la réunion",
    body,
  });
});

test("still lists the other skills when one file is damaged", async () => {
  await saveSkill("saine", { description: "Lisible", body: "ok\n" });
  const damaged = skillFilePath(server.dataDir, workspaceId, "abimee");
  await mkdir(dirname(damaged), { recursive: true });
  await writeFile(damaged, "---\nname: [\n");
  const names = (await listedSkills()).skills.map((skill) => skill.name);
  await rm(dirname(damaged), { recursive: true });
  expect(names).toContain("saine");
  expect(names).not.toContain("abimee");
});

test("deletes the whole skill folder, then answers 404", async () => {
  await saveSkill("notes", { description: "Notes", body: "à retenir" });
  const removed = await server.browser.get(skillUrl("notes"), {
    method: "DELETE",
  });
  expect(removed.status).toBe(204);
  expect((await server.browser.get(skillUrl("notes"))).status).toBe(404);
});

test("restores a deleted skill from its delete revision", async () => {
  const name = "effacee";
  await saveSkill(name, { description: "À garder", body: "corps initial\n" });
  await server.browser.get(skillUrl(name), { method: "DELETE" });
  const history = skillHistorySchema.parse(
    await (await server.browser.get(`${skillUrl(name)}/history`)).json(),
  );
  const deleted = history.revisions.find(
    (revision) => revision.action === "delete",
  );
  expect(deleted).toBeDefined();
  const restored = await postJson(`${skillUrl(name)}/restore`, {
    revisionId: deleted?.id ?? "",
  });
  expect(restored.status).toBe(200);
  expect(skillSchema.parse(await restored.json())).toEqual({
    name,
    description: "À garder",
    body: "corps initial\n",
  });
  expect(
    skillSchema.parse(await (await server.browser.get(skillUrl(name))).json()),
  ).toEqual({ name, description: "À garder", body: "corps initial\n" });
});

test("rejects an invalid skill name", async () => {
  const response = await saveSkill("Mauvais Nom", {
    description,
    body: "",
  });
  expect(response.status).toBe(400);
});

test("answers 404 for an unknown workspace", async () => {
  const response = await server.browser.get("/api/workspaces/inconnu/skills");
  expect(response.status).toBe(404);
});

test("refuses an unclosed skill header", () => {
  expect(() =>
    parseSkillFile("---\nname: essai\ndescription: Essai\n"),
  ).toThrow(expect.objectContaining({ code: "SKILL_FILE_INVALID" }));
});

test("records the human author, revisions, restore and agent uses", async () => {
  const name = "historique";
  await saveSkill(name, { description: "Version une", body: "corps v1\n" });
  let item = (await listedSkills()).skills.find((skill) => skill.name === name);
  expect(item?.meta.createdBy).toMatchObject({ name: "Teo", agentId: null });
  expect(item?.meta.uses).toBe(0);

  await saveSkill(name, { description: "Version deux", body: "corps v2\n" });
  const history = skillHistorySchema.parse(
    await (await server.browser.get(`${skillUrl(name)}/history`)).json(),
  );
  expect(history.revisions.map((revision) => revision.action)).toEqual([
    "update",
    "create",
  ]);
  expect(history.revisions[1]?.body).toBe("corps v1\n");
  item = (await listedSkills()).skills.find((skill) => skill.name === name);
  expect(item?.meta.updatedAt).toEqual(expect.any(Number));

  const first = history.revisions.find(
    (revision) => revision.action === "create",
  );
  expect(first).toBeDefined();
  const restored = await postJson(`${skillUrl(name)}/restore`, {
    revisionId: first?.id ?? "",
  });
  expect(restored.status).toBe(200);
  expect(skillSchema.parse(await restored.json())).toMatchObject({
    description: "Version une",
    body: "corps v1\n",
  });
  const after = skillHistorySchema.parse(
    await (await server.browser.get(`${skillUrl(name)}/history`)).json(),
  );
  expect(after.revisions).toHaveLength(3);
  expect(after.revisions[0]).toMatchObject({
    action: "restore",
    body: "corps v1\n",
  });

  const agentId = newId();
  const agentHandle = "moka-history";
  server.db.insert(handleTable).values({ handle: agentHandle, agentId }).run();
  server.db
    .insert(agentTable)
    .values({
      id: agentId,
      workspaceId,
      handle: agentHandle,
      filePath: `/tmp/${agentHandle}.md`,
    })
    .run();
  const agentMemberId = newId();
  server.db
    .insert(memberTable)
    .values({ id: agentMemberId, workspaceId, agentId, role: "agent" })
    .run();
  recordUse(server.db, { workspaceId, name, agentMemberId, threadId: null });

  item = (await listedSkills()).skills.find((skill) => skill.name === name);
  expect(item?.meta.uses).toBe(1);
  expect(item?.meta.usedBy).toEqual([
    { agentId, name: agentHandle, uses: 1, lastUsedAt: expect.any(Number) },
  ]);
});
