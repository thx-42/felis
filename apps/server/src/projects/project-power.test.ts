// Starting and stopping a project at the same time: what was asked last holds.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SpawnerRequest } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type Database, openDatabase } from "../db/database.ts";
import { machine, project, workspace } from "../db/schema.ts";
import { startProject, stopProject } from "./project-power.ts";

let dir: string;
let db: Database;
let close: () => void;
let answers: Map<string, (state: string) => void>;
let asked: string[];

/** A machine that answers each request when the test says so. */
const link = {
  connected: () => true,
  request: (message: SpawnerRequest) => {
    asked.push(message.type);
    if (message.type !== "project.start" && message.type !== "project.stop") {
      return Promise.resolve({ exitCode: 0, stdout: "", stderr: "" });
    }
    return new Promise((resolve) => {
      answers.set(message.type, (state) => resolve({ state }));
    });
  },
  // biome-ignore lint/suspicious/noExplicitAny: a test double for the spawner link
} as any;

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const state = () =>
  db.select().from(project).where(eq(project.id, "p")).get()?.state;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-power-"));
  ({ db, close } = openDatabase(join(dir, "felis.db")));
  answers = new Map();
  asked = [];
  const now = new Date();
  const dates = { createdAt: now, updatedAt: now };
  db.insert(workspace)
    .values({
      id: "w",
      name: "Home",
      icon: "home",
      locale: "fr",
      timezone: "Europe/Paris",
      ...dates,
    })
    .run();
  db.insert(machine)
    .values({ id: "m", name: "Mac", kind: "local", state: "online", ...dates })
    .run();
  db.insert(project)
    .values({
      id: "p",
      workspaceId: "w",
      machineId: "m",
      name: "site",
      state: "running",
      source: { kind: "empty" },
      size: "small",
      memoryBytes: 1,
      diskBytes: 1,
      cpus: 1,
      variables: {},
      ...dates,
    })
    .run();
  db.update(machine)
    .set({
      description: {
        memoryBytes: 8 * 1024 ** 3,
        gvisor: false,
      } as never,
      reservedMemoryBytes: 0,
    })
    .run();
});
afterEach(async () => {
  close();
  await rm(dir, { recursive: true, force: true });
});

test("a start asked during a stop comes after it", async () => {
  const stop = stopProject(db, link, "p");
  await settle();
  const start = startProject(db, link, "p");
  await settle();
  expect(asked).toEqual(["project.stop"]);
  answers.get("project.stop")?.("stopped");
  await stop;
  await settle();
  answers.get("project.start")?.("running");
  expect((await start).state).toBe("running");
  expect(state()).toBe("running");
});

test("a project stopped while it starts ends stopped, on the machine too", async () => {
  db.update(project).set({ state: "stopped" }).run();
  const start = startProject(db, link, "p");
  await settle();
  const stop = stopProject(db, link, "p");
  await settle();
  answers.get("project.stop")?.("stopped");
  await stop;
  answers.get("project.start")?.("running");
  await settle();
  // The machine had started it after the stop: it is stopped again.
  expect(asked.filter((type) => type === "project.stop")).toHaveLength(2);
  answers.get("project.stop")?.("stopped");
  await start;
  expect(state()).toBe("stopped");
});
