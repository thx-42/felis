import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { locales } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { member, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { builtinSkills, readBuiltinSkill } from "./builtin-skills.ts";
import { writeSkill } from "./skill-store.ts";
import { listSkillsTool, useSkill } from "./use-skill.ts";

let db: Database;
let cleanup: () => Promise<void>;

beforeEach(async () => {
  ({ db, cleanup } = await createTestDatabase());
});

afterEach(async () => {
  await cleanup();
});

test("lists the built-in felis skill in the requested locale", async () => {
  const skills = await builtinSkills("fr");
  expect(skills).toContainEqual(
    expect.objectContaining({
      name: "felis",
      description: expect.stringContaining("Felis"),
    }),
  );
});

test("has the built-in felis skill in every locale", async () => {
  for (const locale of locales) {
    const skill = await readBuiltinSkill("felis", locale);
    expect(skill).not.toBeNull();
    expect(skill?.name).toBe("felis");
    expect(skill?.body.trim()).not.toBe("");
  }
  const japanese = await readBuiltinSkill("felis", "ja");
  const french = await readBuiltinSkill("felis", "fr");
  expect(japanese?.body).not.toBe(french?.body);
});

test("returns null for a name that is not built-in", async () => {
  expect(await readBuiltinSkill("autre", "fr")).toBeNull();
});

test("refuses to write a workspace skill with a built-in name", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "felis-skills-"));
  try {
    await expect(
      writeSkill(dataDir, randomUUID(), {
        name: "felis",
        description: "Autre chose",
        body: "Corps",
      }),
    ).rejects.toMatchObject({ code: "SKILL_NAME_RESERVED" });
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

test("an agent sees and loads the built-in felis skill without dataDir", async () => {
  const workspaceId = randomUUID();
  db.insert(workspace)
    .values({
      id: workspaceId,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: new Date(),
    })
    .run();
  const agentMemberId = randomUUID();
  db.insert(member)
    .values({
      id: agentMemberId,
      workspaceId,
      agentId: randomUUID(),
      role: "agent",
    })
    .run();
  const where = { db, workspaceId, agentMemberId };
  const listed = await listSkillsTool(where);
  expect(listed.failed).toBe(false);
  expect(listed.text).toContain("- felis :");
  const used = await useSkill(where, { name: "felis" });
  expect(used.failed).toBe(false);
  expect(used.text).toContain("# Felis");
  expect(used.text).toContain("## Bien configurer Felis");
});
