import type { Project } from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { Logger } from "pino";
import type { SpawnerLink } from "../computers/link.ts";
import type { Database } from "../db/database.ts";
import { project, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import { boatMachineOf } from "../machines/vm/boat-machine.ts";
import { type BoatDeps, stopBoat } from "../machines/vm/boat-project.ts";
import { stopProject } from "./project-power.ts";
import { toProject } from "./project-store.ts";
import { threadsOf } from "./project-threads.ts";

type Link = Pick<SpawnerLink, "request" | "connected">;
type Links = Pick<MachineLinks, "of">;
type ProjectRow = typeof project.$inferSelect;

const minuteMs = 60_000;

function requireRow(db: Database, projectId: string): ProjectRow {
  const row = db.select().from(project).where(eq(project.id, projectId)).get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return row;
}

function isLive(state: ProjectRow["state"]): boolean {
  return state === "running" || state === "starting" || state === "stopping";
}

/**
 * Archiving keeps the files only: the container is gone and the project
 * reserves nothing, so it can no longer be changed. D-137's tar.zst packing
 * of the volumes waits for later; the volumes simply stay for now.
 */
export async function archiveProject(
  db: Database,
  link: Link,
  projectId: string,
): Promise<Project> {
  const row = requireRow(db, projectId);
  if (row.state === "archived") return toProject(row);
  if (isLive(row.state)) await stopProject(db, link, projectId);
  await link.request({
    type: "project.remove",
    projectId: row.id,
    keepFiles: true,
  });
  db.update(project)
    .set({ state: "archived", updatedAt: new Date() })
    .where(eq(project.id, row.id))
    .run();
  return toProject(requireRow(db, row.id));
}

/**
 * Archiving a project on boat (D-164): the project stops, then its VM, and
 * the stopped VM keeps the files; no spawner is asked, its VM being off.
 * Undefined for a project on any other machine.
 */
export async function archiveBoatProject(
  deps: BoatDeps,
  projectId: string,
  userId: string,
): Promise<Project | undefined> {
  const row = requireRow(deps.db, projectId);
  const found = boatMachineOf(deps.db, row.machineId);
  if (!found) return undefined;
  if (row.state === "archived") return toProject(row);
  if (isLive(row.state)) {
    await stopProject(deps.db, deps.links.of(row.machineId), projectId);
  }
  if (found.machine.state === "online") {
    await stopBoat(deps, row.machineId, userId);
  }
  deps.db
    .update(project)
    .set({ state: "archived", updatedAt: new Date() })
    .where(eq(project.id, row.id))
    .run();
  return toProject(requireRow(deps.db, row.id));
}

/** Back to "stopped", ready to start again. */
export function restoreProject(db: Database, projectId: string): Project {
  const row = requireRow(db, projectId);
  if (row.state === "archived") {
    db.update(project)
      .set({ state: "stopped", updatedAt: new Date() })
      .where(eq(project.id, row.id))
      .run();
  }
  return toProject(requireRow(db, row.id));
}

/**
 * Everything goes: container, volumes, network and the row. `confirm` must
 * equal the name, and the spawner must be there so no orphan volumes stay.
 */
export async function deleteProject(
  db: Database,
  link: Link,
  projectId: string,
  confirm: string,
): Promise<void> {
  const row = requireRow(db, projectId);
  if (confirm !== row.name) {
    throw new AppError("PROJECT_CONFIRM", "projects:errors.confirm");
  }
  if (!link.connected()) {
    throw new AppError("MACHINE_OFFLINE", "projects:errors.machineOffline");
  }
  await link.request({
    type: "project.remove",
    projectId: row.id,
    keepFiles: false,
  });
  db.delete(project).where(eq(project.id, row.id)).run();
}

/** Marks activity now (start, command, file). */
export function touchProject(db: Database, projectId: string): void {
  db.update(project)
    .set({ lastActiveAt: new Date() })
    .where(eq(project.id, projectId))
    .run();
}

function isIdle(row: ProjectRow, now: Date): boolean {
  if (row.state !== "running") return false;
  if (row.idleMinutes === null || row.lastActiveAt === null) return false;
  return (
    now.getTime() - row.lastActiveAt.getTime() >= row.idleMinutes * minuteMs
  );
}

/** A model may think longer than the delay between two commands. */
function agentAtWork(db: Database, projectId: string): boolean {
  const threads = threadsOf(db, projectId);
  if (threads.length === 0) return false;
  return (
    db
      .select({ id: run.id })
      .from(run)
      .where(and(inArray(run.threadId, threads), eq(run.status, "running")))
      .get() !== undefined
  );
}

class IdleStopError extends Error {
  readonly projectId: string;

  constructor(projectId: string, cause: unknown) {
    super(`Idle project ${projectId} could not be stopped`, { cause });
    this.name = "IdleStopError";
    this.projectId = projectId;
  }
}

/** Stops every running project whose idleMinutes have passed since lastActiveAt (null: never). */
export async function stopIdleProjects(
  db: Database,
  links: Links,
  now: Date,
  /** Runs once a project is stopped: its boat VM stops too (D-149). */
  afterStop?: (row: ProjectRow) => Promise<void>,
): Promise<string[]> {
  const running = db
    .select()
    .from(project)
    .where(eq(project.state, "running"))
    .all();
  const stopped: string[] = [];
  const failures: IdleStopError[] = [];
  for (const row of running) {
    if (!isIdle(row, now) || agentAtWork(db, row.id)) continue;
    try {
      await stopProject(db, links.of(row.machineId), row.id);
      await afterStop?.(row);
      stopped.push(row.id);
    } catch (error) {
      failures.push(new IdleStopError(row.id, error));
    }
  }
  const [first] = failures;
  if (first && failures.length === 1) throw first;
  if (first) {
    throw new AggregateError(
      failures,
      "Some idle projects could not be stopped",
    );
  }
  return stopped;
}

function idleFailuresOf(error: unknown): IdleStopError[] {
  if (error instanceof AggregateError) {
    return error.errors.filter(
      (inner): inner is IdleStopError => inner instanceof IdleStopError,
    );
  }
  return error instanceof IdleStopError ? [error] : [];
}

/** Runs stopIdleProjects every minute; the timer does not keep the process alive. */
export function watchIdleProjects(
  db: Database,
  links: Links,
  logger: Logger,
  afterStop?: (row: ProjectRow) => Promise<void>,
): () => void {
  const tick = () => {
    stopIdleProjects(db, links, new Date(), afterStop).catch(
      (error: unknown) => {
        const failures = idleFailuresOf(error);
        if (failures.length === 0) {
          logger.warn({ err: error }, "Idle project check failed");
          return;
        }
        for (const failure of failures) {
          logger.warn(
            { err: failure.cause ?? failure, projectId: failure.projectId },
            "Idle project stop failed",
          );
        }
      },
    );
  };
  tick();
  const timer = setInterval(tick, minuteMs);
  timer.unref();
  return () => clearInterval(timer);
}
