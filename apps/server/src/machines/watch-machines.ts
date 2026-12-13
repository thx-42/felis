import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { watchIdleProjects } from "../projects/project-life.ts";
import { watchProjectSamples } from "../projects/project-sample.ts";
import type { createVault } from "../vault/vault.ts";
import { instanceAdminId } from "./admin.ts";
import { watchLocalMachine, watchRemoteMachines } from "./local-machine.ts";
import type { MachineLinks } from "./machine-links.ts";
import { stopBoat } from "./vm/boat-project.ts";
import { watchSleepingMachines } from "./vm/vm-sleep.ts";

/** Follows every machine and what runs on it, until the returned function runs. */
export function watchMachines(input: {
  db: Database;
  vault: ReturnType<typeof createVault>;
  logger: Logger;
  links: MachineLinks;
  install: Parameters<typeof watchSleepingMachines>[0]["install"];
}): () => void {
  const { db, logger, links } = input;
  const stops = [
    watchLocalMachine(db, links.of("local"), logger),
    watchRemoteMachines(db, links, logger),
    // No one clicks an idle stop: the boat VM stops as the administrator (D-155).
    watchIdleProjects(db, links, logger, (row) =>
      stopBoat(input, row.machineId, instanceAdminId(db) ?? ""),
    ),
    watchProjectSamples(db, links, logger),
    // A rented server with nothing started sleeps after its account's delay (D-149).
    watchSleepingMachines(input),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
