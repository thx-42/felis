import {
  type CreateProject,
  type Project,
  type ProjectResources,
  type ProjectSize,
  type ProjectSource,
  projectSchema,
  projectSizes,
  type UpdateProject,
} from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { machine, project } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { boatSizeFor } from "../machines/vm/boat.ts";
import {
  boatMachineOf,
  createBoatMachine,
} from "../machines/vm/boat-machine.ts";

type ProjectRow = typeof project.$inferSelect;

export function toProject(row: ProjectRow): Project {
  return projectSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    machineId: row.machineId,
    name: row.name,
    source: row.source,
    size: row.size,
    cpus: row.cpus,
    memoryBytes: row.memoryBytes,
    diskBytes: row.diskBytes,
    idleMinutes: row.idleMinutes,
    lastActiveAt: row.lastActiveAt?.toISOString() ?? null,
    localNetwork: row.localNetwork,
    variables: row.variables,
    runCommand: row.runCommand,
    checkCommand: row.checkCommand,
    state: row.state,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

/** A machine a project may be put on: a boat VM belongs to its own project only. */
function requireMachine(db: Database, machineId: string): void {
  const found = db
    .select({ id: machine.id })
    .from(machine)
    .where(eq(machine.id, machineId))
    .get();
  if (!found || boatMachineOf(db, machineId)) {
    throw new AppError("MACHINE_NOT_FOUND", "projects:errors.noMachine");
  }
}

function ensureNameFree(
  db: Database,
  workspaceId: string,
  name: string,
  exceptId?: string,
): void {
  const found = db
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.name, name)))
    .get();
  if (found && found.id !== exceptId) {
    throw new AppError("PROJECT_NAME_TAKEN", "projects:errors.nameTaken");
  }
}

function resourcesOf(
  size: ProjectSize,
  custom: ProjectResources | undefined,
): ProjectResources {
  if (size !== "custom") return projectSizes[size];
  if (!custom) {
    throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
  }
  return custom;
}

function requireProjectRow(
  db: Database,
  workspaceId: string,
  projectId: string,
): ProjectRow {
  const row = db
    .select()
    .from(project)
    .where(and(eq(project.id, projectId), eq(project.workspaceId, workspaceId)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return row;
}

export function projectsOf(db: Database, workspaceId: string): Project[] {
  return db
    .select()
    .from(project)
    .where(eq(project.workspaceId, workspaceId))
    .orderBy(asc(project.createdAt), asc(project.id))
    .all()
    .map(toProject);
}

export function projectOf(
  db: Database,
  workspaceId: string,
  projectId: string,
): Project {
  return toProject(requireProjectRow(db, workspaceId, projectId));
}

export function createProject(
  db: Database,
  workspaceId: string,
  input: CreateProject,
): Project {
  if (input.machineId !== undefined) requireMachine(db, input.machineId);
  ensureNameFree(db, workspaceId, input.name);
  const resources = resourcesOf(input.size, input.custom);
  // On boat, the project gets a VM of its own at its size (D-149).
  if (input.vm) boatSizeFor(resources.cpus, resources.memoryBytes);
  const now = new Date();
  const id = newId();
  db.transaction(() => {
    const machineId = input.vm
      ? createBoatMachine(db, { workspaceId, name: input.name, vm: input.vm })
      : input.machineId;
    if (machineId === undefined) {
      throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
    }
    db.insert(project)
      .values({
        id,
        workspaceId,
        machineId,
        name: input.name,
        source: input.source,
        size: input.size,
        ...resources,
        idleMinutes: input.idleMinutes,
        localNetwork: false,
        variables: {},
        state: "stopped",
        createdAt: now,
        updatedAt: now,
      })
      .run();
  });
  return projectOf(db, workspaceId, id);
}

/** The source with its Git key set, or taken away by null. */
function withCredential(
  source: ProjectSource,
  credential: string | null,
): ProjectSource {
  const { credential: _old, ...rest } = source;
  return credential === null ? rest : { ...rest, credential };
}

/** The bridge is chosen when the network is made: a running project keeps its own (D-156). */
function ensureNetworkChangeable(
  row: ProjectRow,
  localNetwork: boolean | undefined,
): void {
  if (localNetwork === undefined || localNetwork === row.localNetwork) return;
  if (["running", "starting", "stopping"].includes(row.state)) {
    throw new AppError("PROJECT_RUNNING", "projects:errors.running");
  }
}

export function updateProject(
  db: Database,
  workspaceId: string,
  projectId: string,
  input: UpdateProject,
): Project {
  const row = requireProjectRow(db, workspaceId, projectId);
  if (row.state === "archived") {
    throw new AppError("PROJECT_ARCHIVED", "projects:errors.archived");
  }
  if (input.name !== undefined) {
    ensureNameFree(db, workspaceId, input.name, row.id);
  }
  ensureNetworkChangeable(row, input.localNetwork);
  const size = input.size ?? row.size;
  const custom =
    size === "custom"
      ? (input.custom ?? {
          cpus: row.cpus,
          memoryBytes: row.memoryBytes,
          diskBytes: row.diskBytes,
        })
      : undefined;
  const resources = resourcesOf(size, custom);
  db.update(project)
    .set({
      ...(input.name !== undefined && { name: input.name }),
      size,
      ...resources,
      ...(input.idleMinutes !== undefined && {
        idleMinutes: input.idleMinutes,
      }),
      ...(input.localNetwork !== undefined && {
        localNetwork: input.localNetwork,
      }),
      ...(input.variables !== undefined && { variables: input.variables }),
      ...(input.runCommand !== undefined && { runCommand: input.runCommand }),
      ...(input.checkCommand !== undefined && {
        checkCommand: input.checkCommand,
      }),
      ...(input.credential !== undefined && {
        source: withCredential(row.source, input.credential),
      }),
      updatedAt: new Date(),
    })
    .where(eq(project.id, row.id))
    .run();
  return projectOf(db, workspaceId, row.id);
}
