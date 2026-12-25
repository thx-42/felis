import type { Project, ProjectState } from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { Logger } from "pino";
import type { SpawnerLink } from "../computers/link.ts";
import type { Database } from "../db/database.ts";
import { machine, project } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { boatMachineOf } from "../machines/vm/boat-machine.ts";
import { cloneIfNeeded } from "./project-clone.ts";
import { touchProject } from "./project-life.ts";
import { noteSetup } from "./project-setup.ts";
import { toProject } from "./project-store.ts";
import { installToolchain } from "./project-toolchain.ts";
import { requireWorkspaceRoom } from "./workspace-limits.ts";

type ProjectRow = typeof project.$inferSelect;
type Link = Pick<SpawnerLink, "request" | "connected">;

const gibibyte = 1024 ** 3;

function offline(): AppError {
  return new AppError("MACHINE_OFFLINE", "projects:errors.machineOffline");
}

function requireRow(db: Database, projectId: string): ProjectRow {
  const row = db.select().from(project).where(eq(project.id, projectId)).get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return row;
}

function setState(db: Database, projectId: string, state: ProjectState): void {
  db.update(project)
    .set({ state, updatedAt: new Date() })
    .where(eq(project.id, projectId))
    .run();
}

/** Changes the state only if nothing else changed it meanwhile. */
function moveState(
  db: Database,
  projectId: string,
  from: ProjectState,
  to: ProjectState,
): boolean {
  return (
    db
      .update(project)
      .set({ state: to, updatedAt: new Date() })
      .where(and(eq(project.id, projectId), eq(project.state, from)))
      .run().changes > 0
  );
}

/** The stops under way: a start asked meanwhile comes after, not between. */
const stopping = new Map<string, Promise<unknown>>();

/** What the machine has left for this project: memory minus felis's share and every started project's. */
export function roomOn(
  db: Database,
  machineId: string,
): { free: number; gvisor: boolean } {
  const row = db.select().from(machine).where(eq(machine.id, machineId)).get();
  if (!row) throw offline();
  if (row.state !== "online" || row.description === null) {
    throw offline();
  }
  return {
    free:
      row.description.memoryBytes -
      row.reservedMemoryBytes -
      reservedOn(db, machineId),
    gvisor: row.description.gvisor,
  };
}

export function noRoom(freeBytes: number, neededBytes: number): AppError {
  const gigabytes = (bytes: number) =>
    (Math.max(0, bytes) / gibibyte).toFixed(1);
  return new AppError("PROJECT_NO_ROOM", "projects:errors.noRoom", {
    params: {
      free: gigabytes(freeBytes),
      needed: gigabytes(neededBytes),
    },
  });
}

/** Memory taken on a machine by its running or starting projects. */
export function reservedOn(db: Database, machineId: string): number {
  return db
    .select({ memoryBytes: project.memoryBytes })
    .from(project)
    .where(
      and(
        eq(project.machineId, machineId),
        inArray(project.state, ["running", "starting"]),
      ),
    )
    .all()
    .reduce((total, row) => total + row.memoryBytes, 0);
}

/** Who starts a project: their variables, opened only once it may start, and the log. */
export type Starter = {
  env: (variables: Record<string, string>) => Record<string, string>;
  logger?: Logger | undefined;
};

/** Starts a project's environment; refused when the machine or the workspace lacks room (D-138). */
export async function startProject(
  db: Database,
  link: Link,
  projectId: string,
  starter?: Starter,
): Promise<Project> {
  await stopping.get(projectId)?.catch(() => undefined);
  const row = requireRow(db, projectId);
  if (row.state === "archived") {
    throw new AppError("PROJECT_ARCHIVED", "projects:errors.archived");
  }
  if (row.state === "running" || row.state === "starting") {
    return toProject(row);
  }
  if (!link.connected()) throw offline();
  const { free, gvisor } = roomOn(db, row.machineId);
  // A boat VM is the project's own, sized for it: its memory is all the project's.
  const dedicated = boatMachineOf(db, row.machineId) !== undefined;
  if (!dedicated && row.memoryBytes > free) throw noRoom(free, row.memoryBytes);
  requireWorkspaceRoom(db, row.workspaceId, row);
  const env = starter?.env(row.variables);
  setState(db, row.id, "starting");
  let started = false;
  try {
    const result = await link.request({
      type: "project.start",
      projectId: row.id,
      image: "felis-dev",
      cpus: row.cpus,
      memoryBytes: row.memoryBytes,
      pids: 4096,
      gvisor,
      localNetwork: row.localNetwork,
      ...(env && { env }),
    });
    // Names only: the values never reach a log (rule 3).
    starter?.logger?.info(
      { projectId: row.id, variables: Object.keys(env ?? {}) },
      "Project started",
    );
    started = result.state === "running";
    if (!moveState(db, row.id, "starting", started ? "running" : "error")) {
      // Stopped while it was starting: that is what the person asked last.
      if (started) {
        await link.request({ type: "project.stop", projectId: row.id });
      }
      setState(db, row.id, "stopped");
      return toProject(requireRow(db, row.id));
    }
    if (started) {
      touchProject(db, row.id);
      await noteSetup(link, row.id, "preparing", "", starter?.logger);
      await cloneIfNeeded(link, toProject(row), starter?.logger);
      await installToolchain(link, row.id, starter?.logger);
    }
  } catch (error) {
    if (started) {
      await link
        .request({ type: "project.stop", projectId: row.id })
        .catch(() => undefined);
    }
    // Stopped by the person meanwhile is no failure to show on the project.
    if (!moveState(db, row.id, "running", "error")) {
      moveState(db, row.id, "starting", "error");
    }
    throw error;
  }
  return toProject(requireRow(db, row.id));
}

/** Stops a project's environment, keeping its files. */
export function stopProject(
  db: Database,
  link: Link,
  projectId: string,
): Promise<Project> {
  const underway = stopping.get(projectId);
  if (underway)
    return underway.then(() => toProject(requireRow(db, projectId)));
  const stop = stopOnce(db, link, projectId).finally(() => {
    stopping.delete(projectId);
  });
  stopping.set(projectId, stop);
  return stop;
}

async function stopOnce(
  db: Database,
  link: Link,
  projectId: string,
): Promise<Project> {
  const row = requireRow(db, projectId);
  if (row.state === "archived") {
    throw new AppError("PROJECT_ARCHIVED", "projects:errors.archived");
  }
  setState(db, row.id, "stopping");
  try {
    await link.request({ type: "project.stop", projectId: row.id });
    setState(db, row.id, "stopped");
  } catch (error) {
    setState(db, row.id, "error");
    throw error;
  }
  return toProject(requireRow(db, row.id));
}
