import { readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { channelOf } from "@felis/shared";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { computer, project } from "../db/schema.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import { type ParentPort, parentPort } from "../updates/app-source.ts";

/** Left in the data folder by a reset: the next start-up empties the folder. */
const markerName = "reset.requested";

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

/**
 * At start-up, before anything opens it: empties the data folder when a reset
 * was asked. The marker goes last, so a reset cut short starts over.
 */
export async function resetIfAsked(
  dataDir: string,
  logger: Pick<Logger, "warn">,
): Promise<boolean> {
  const marker = join(dataDir, markerName);
  if (!(await exists(marker))) return false;
  const names = (await readdir(dataDir)).filter((name) => name !== markerName);
  await Promise.all(
    names.map((name) =>
      rm(join(dataDir, name), { recursive: true, force: true }),
    ),
  );
  await rm(marker, { force: true });
  logger.warn({ removed: names.length }, "Instance reset: data folder emptied");
  return true;
}

type Deps = {
  db: Database;
  dataDir: string;
  links: Pick<MachineLinks, "of"> | undefined;
  logger: Pick<Logger, "warn">;
  /** The Mac app that runs this server: it empties everything itself. */
  parent: Pick<ParentPort, "postMessage"> | undefined;
  /** Closes the database and ends the process; Docker or the app restarts it. */
  stop: () => void;
};

/** Containers and volumes live outside the data folder: they go first. */
async function removeContainers({ db, links, logger }: Deps): Promise<void> {
  if (links === undefined) return;
  const local = links.of("local");
  const asks = [
    ...db
      .select({ id: computer.id })
      .from(computer)
      .all()
      .map(({ id }) =>
        local.request({
          type: "computer.remove",
          computerId: id,
          keepFiles: false,
        }),
      ),
    ...db
      .select({ id: project.id, machineId: project.machineId })
      .from(project)
      .all()
      .map(({ id, machineId }) =>
        links.of(machineId).request({
          type: "project.remove",
          projectId: id,
          keepFiles: false,
        }),
      ),
  ];
  const results = await Promise.allSettled(asks);
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length > 0) {
    logger.warn(
      { failed: failed.length, err: failed[0]?.reason },
      "Instance reset: some containers could not be removed; remove them with docker rm",
    );
  }
}

/** Erases the whole instance, the nightly's only (asked by its administrator). */
export function createReset(deps: Deps) {
  let started = false;
  return {
    /** Answered before it runs: this process ends once it is done. */
    start(): void {
      if (started) return;
      started = true;
      void removeContainers(deps)
        .then(async () => {
          if (deps.parent !== undefined) {
            deps.parent.postMessage({ ask: "reset" });
            return;
          }
          await writeFile(join(deps.dataDir, markerName), "");
          deps.stop();
        })
        .catch((error: unknown) => {
          started = false;
          deps.logger.warn({ err: error }, "Instance reset failed: try again");
        });
    },
  };
}

export type InstanceReset = ReturnType<typeof createReset>;

/** Only a nightly offers it: its data is meant to be thrown away (D-259). */
export function nightlyReset(
  { version, dataDir }: { version: string; dataDir: string },
  deps: Omit<Deps, "parent" | "stop" | "dataDir">,
): InstanceReset | undefined {
  if (channelOf(version) !== "nightly") return undefined;
  return createReset({
    ...deps,
    dataDir,
    parent: parentPort(),
    // The usual shutdown, then Docker or the Mac app starts it again.
    stop: () => process.kill(process.pid, "SIGTERM"),
  });
}
