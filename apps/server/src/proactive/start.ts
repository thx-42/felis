import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { startIntake } from "../documents/intake-watch.ts";
import type { CodexPool } from "../providers/codex/pool.ts";
import type { AlertDeps } from "../representative/alert.ts";
import { createRepresentatives } from "../representative/watch.ts";
import type { ModelFactory } from "../runs/model.ts";
import type { RunService } from "../runs/service.ts";
import type { createVault } from "../vault/vault.ts";
import {
  createWakes,
  heartbeatReader,
  syncHeartbeats,
  type WakeDeps,
} from "./agent-wakes.ts";
import { createIdleReviewer } from "./idle-review.ts";
import { createScheduler } from "./scheduler.ts";
import { createSensorWatch } from "./sensor-watch.ts";
import type { WorkflowService } from "./workflows.ts";

export type ProactiveStartDeps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  modelFactory: ModelFactory;
  dataDir: string;
  codex: CodexPool;
  logger: Logger;
  runs: RunService;
  workflows: WorkflowService;
  remindEvent?: WakeDeps["remindEvent"];
  onPosted?: ((threadId: string, agentMemberId: string) => void) | undefined;
  onUrgent?: AlertDeps["onUrgent"];
  held: () => boolean;
};

/** Starts heartbeats, schedules, sensors, and idle session review. */
export function startProactive(deps: ProactiveStartDeps) {
  const { db, logger, runs, workflows } = deps;
  const wakes = createWakes({
    db,
    logger,
    runs,
    notify: runs.signals.notify,
    ...(deps.remindEvent && { remindEvent: deps.remindEvent }),
    ...(deps.onPosted && { onPosted: deps.onPosted }),
  });
  syncHeartbeats(db, logger, new Date());
  createScheduler({
    db,
    logger,
    onDue: async (due) => {
      if (due.kind === "workflow") await workflows.onDue(due);
      else void wakes.onDue(due);
    },
    heartbeatOf: heartbeatReader(db, logger),
    held: deps.held,
  }).start();
  createSensorWatch({ db, vault: deps.vault, workflows, logger }).start();
  const idleReviewer = createIdleReviewer({
    db,
    vault: deps.vault,
    modelFactory: deps.modelFactory,
    dataDir: deps.dataDir,
    codex: deps.codex,
    logger,
    runs,
    notify: runs.signals.notify,
    onPosted: deps.onPosted,
    held: deps.held,
  });
  idleReviewer.start();
  const representatives = createRepresentatives({
    db,
    vault: deps.vault,
    modelFactory: deps.modelFactory,
    dataDir: deps.dataDir,
    codex: deps.codex,
    logger,
    notify: runs.signals.notify,
    onPosted: deps.onPosted,
    onUrgent: deps.onUrgent,
    onAnswered: runs.respond,
    decide: runs.decide,
    held: deps.held,
  });
  representatives.start();
  const stopIntake = startIntake(deps);
  return {
    reviewing: idleReviewer.reviewing,
    stop: () => {
      stopIntake();
      representatives.stop();
      return idleReviewer.stop();
    },
  };
}
