import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { DriverError } from "./docker-runtime.ts";

const STATE_FILE = "state.json";

const projectStatesSchema = z.record(
  z.string(),
  z.enum(["running", "stopped"]),
);
export type ProjectStates = z.infer<typeof projectStatesSchema>;
export type ProjectState = ProjectStates[string];

export type StateStore = {
  read(): Promise<ProjectStates>;
  change(projectId: string, state: ProjectState | undefined): Promise<void>;
};

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function errorCodeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = error.code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function statePath(base: string): string {
  return join(base, STATE_FILE);
}

function stateFailure(base: string, detail: string): DriverError {
  return new DriverError(
    "DOCKER_FAILED",
    `Cannot use "${statePath(base)}": ${detail}. Fix or remove that file, then try again.`,
  );
}

async function readStates(base: string): Promise<ProjectStates> {
  let raw: string;
  try {
    raw = await readFile(statePath(base), "utf8");
  } catch (error) {
    if (errorCodeOf(error) === "ENOENT") return {};
    throw stateFailure(base, messageOf(error));
  }
  try {
    return projectStatesSchema.parse(JSON.parse(raw));
  } catch (error) {
    throw stateFailure(base, messageOf(error));
  }
}

async function writeStates(base: string, states: ProjectStates): Promise<void> {
  try {
    await mkdir(base, { recursive: true });
    const text = `${JSON.stringify(states, null, 2)}\n`;
    // Renamed into place: a reader never sees half a file.
    const temporary = `${statePath(base)}.tmp`;
    try {
      await writeFile(temporary, text, "utf8");
      await rename(temporary, statePath(base));
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  } catch (error) {
    throw stateFailure(base, messageOf(error));
  }
}

/** One writer at a time, so a start and a stop never drop each other's change. */
export function createStateStore(base: string): StateStore {
  let queue: Promise<void> = Promise.resolve();
  return {
    read: () => readStates(base),
    change: (projectId, state) => {
      const step = async () => {
        const states = await readStates(base);
        if (state === undefined) delete states[projectId];
        else states[projectId] = state;
        await writeStates(base, states);
      };
      const run = queue.then(step, step);
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
}
