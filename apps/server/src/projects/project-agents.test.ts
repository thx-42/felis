import { type Project, spawnerRequestSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { createTestDatabase } from "../db/testing.ts";
import { createProjectAgents, type ProjectAgents } from "./project-agents.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let projects: ProjectAgents;

beforeEach(async () => {
  database = await createTestDatabase();
  const offline = { connected: () => false } as unknown as SpawnerLink;
  projects = createProjectAgents({
    db: database.db,
    links: { of: () => offline },
  });
});

afterEach(() => database.cleanup());

test("a second agent waits for the project until the first one's turn ends", async () => {
  await projects.take("kumo", "moka");
  let second = false;
  const waiting = projects.take("kumo", "pika").then(() => {
    second = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(second).toBe(false);
  expect(projects.holderOf("kumo")).toBe("moka");
  // Another project is free meanwhile.
  await projects.take("other", "pika");
  projects.turnEnded("moka");
  await waiting;
  expect(projects.holderOf("kumo")).toBe("pika");
});

test("an agent whose turn ends while waiting leaves the line with an error", async () => {
  await projects.take("kumo", "moka");
  const waiting = projects.take("kumo", "pika");
  projects.turnEnded("pika");
  await expect(waiting).rejects.toThrow();
  expect(projects.holderOf("kumo")).toBe("moka");
});

test("a write sends the spawner only what its request allows", async () => {
  const sent: unknown[] = [];
  const link = {
    connected: () => true,
    request: (request: object) => {
      sent.push(spawnerRequestSchema.parse({ ...request, id: "r1" }));
      return Promise.resolve({ bytes: 2 });
    },
  } as unknown as SpawnerLink;
  const agents = createProjectAgents({
    db: database.db,
    links: { of: () => link },
  });
  const target = { id: "kumo", machineId: "local" } as Project;
  // The tool's input also names the project: it must not reach the spawner.
  const input = { path: "package.json", content: "{}", project: "test" };
  await agents.computerOf(target).writeFile("", input);
  expect(sent).toEqual([
    {
      id: "r1",
      type: "project.file.write",
      projectId: "kumo",
      path: "package.json",
      content: "{}",
    },
  ]);
});
