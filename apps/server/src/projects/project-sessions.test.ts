import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import {
  channel,
  machine,
  member,
  project,
  thread,
  workspace,
} from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { AppError } from "../errors.ts";
import {
  endSession,
  insertSession,
  sessionBranch,
  sessionOfThread,
  sessionPath,
  sessionsOf,
  worktreeScript,
} from "./project-sessions.ts";

let db: Database;
let cleanup: () => Promise<void>;

const ws = "ws";
const agent = "m-agent";
const projectId = "project-1";
const gibibyte = 1024 ** 3;
const older = new Date("2026-12-08T10:00:00Z");
const newer = new Date("2026-12-08T11:00:00Z");

beforeEach(async () => {
  ({ db, cleanup } = await createTestDatabase());
  const now = new Date();
  db.insert(workspace)
    .values({
      id: ws,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "UTC",
      createdAt: now,
    })
    .run();
  db.insert(machine)
    .values({
      id: "local",
      name: "Ce serveur",
      kind: "local",
      state: "online",
      updatedAt: now,
      createdAt: now,
    })
    .run();
  db.insert(member)
    .values({ id: agent, workspaceId: ws, agentId: "a1", role: "member" })
    .run();
  db.insert(project)
    .values({
      id: projectId,
      workspaceId: ws,
      machineId: "local",
      name: "kumo",
      source: { kind: "empty" },
      size: "small",
      cpus: 2,
      memoryBytes: 4 * gibibyte,
      diskBytes: 10 * gibibyte,
      localNetwork: false,
      variables: {},
      state: "stopped",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  db.insert(channel)
    .values({
      id: "ch",
      workspaceId: ws,
      kind: "room",
      name: "kumo",
      projectId,
    })
    .run();
});
afterEach(() => cleanup());

function addThread(id: string, title: string, at: Date): void {
  db.insert(thread)
    .values({
      id,
      channelId: "ch",
      title,
      isMain: false,
      createdByMemberId: agent,
      createdAt: at,
    })
    .run();
}

function addSession(id: string, threadId: string, at: Date): void {
  insertSession(db, {
    id,
    projectId,
    threadId,
    agentMemberId: agent,
    createdByMemberId: agent,
    branch: sessionBranch("Travail", id),
    baseBranch: "main",
    path: sessionPath(id),
    mode: "edits",
    now: at,
  });
}

test("a session's branch keeps a readable slug of its title", () => {
  expect(sessionBranch("Corriger le pied de page", "AbCd1234xyz")).toBe(
    "session/corriger-le-pied-de-page-abcd",
  );
  expect(sessionBranch("🎉🚀", "AbCd1234xyz")).toBe("session/travail-abcd");
  expect(sessionBranch("  Été — déjà vu  ", "zzzz")).toBe(
    "session/ete-deja-vu-zzzz",
  );
  expect(sessionPath("s1")).toBe("/workspace/.felis/sessions/s1");
});

test("the worktree script ignores .felis and quotes every value", () => {
  const script = worktreeScript({
    branch: "session/l'ete-abcd",
    path: "/workspace/.felis/sessions/s1",
    base: "main",
  });
  expect(script.startsWith("set -e")).toBe(true);
  expect(script).toContain('grep -qxF ".felis/" "$exclude"');
  expect(script).toContain(`'session/l'\\''ete-abcd'`);
  expect(script).toContain(`'.felis/sessions/s1'`);
  expect(script).not.toContain("/workspace");
  expect(script).toContain(`'main'`);
});

test("a session on an existing branch takes it instead of making one", () => {
  const script = worktreeScript({
    branch: "feature/menu",
    path: "/workspace/.felis/sessions/s2",
    base: "main",
    existing: true,
  });
  expect(script).toContain(
    "git worktree add '.felis/sessions/s2' 'feature/menu'",
  );
  expect(script).not.toContain("-b");
});

test("sessions of a project come newest first, with their thread's title", () => {
  addThread("t-old", "Ancienne", older);
  addThread("t-new", "Nouvelle", newer);
  addSession("s-old", "t-old", older);
  addSession("s-new", "t-new", newer);

  const sessions = sessionsOf(db, projectId);
  expect(sessions.map((session) => [session.id, session.title])).toEqual([
    ["s-new", "Nouvelle"],
    ["s-old", "Ancienne"],
  ]);
  expect(sessions[0]).toMatchObject({
    projectId,
    agentMemberId: agent,
    state: "active",
    baseBranch: "main",
    path: sessionPath("s-new"),
    createdAt: newer.toISOString(),
  });
  expect(sessionOfThread(db, "t-new")?.id).toBe("s-new");
  expect(sessionOfThread(db, "unknown")).toBeUndefined();
});

test("ending a session twice raises SESSION_ENDED", () => {
  addThread("t1", "Travail", older);
  addSession("s1", "t1", older);

  endSession(db, "s1", "merged", newer);
  expect(sessionOfThread(db, "t1")?.state).toBe("merged");

  let caught: unknown;
  try {
    endSession(db, "s1", "closed", newer);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppError);
  expect((caught as AppError).code).toBe("SESSION_ENDED");
});

test("deleting a project deletes its sessions", () => {
  addThread("t1", "Travail", older);
  addSession("s1", "t1", older);
  expect(sessionsOf(db, projectId)).toHaveLength(1);

  db.delete(project).where(eq(project.id, projectId)).run();

  expect(sessionsOf(db, projectId)).toEqual([]);
});
