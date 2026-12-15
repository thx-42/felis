import { pino } from "pino";
import { createWorkflowService } from "../proactive/workflows.ts";
import { createRunService } from "../runs/service.ts";
import { createHold } from "../updates/hold.ts";
import { createUpdates } from "../updates/service.ts";
import { noUpdates, type UpdateSource } from "../updates/source.ts";

/** The runs, the workflows and the updates of a test server. */
export function testServices(
  deps: Parameters<typeof createRunService>[0] & { dataDir: string },
  source: UpdateSource = noUpdates,
) {
  const hold = createHold();
  const { db, dataDir } = deps;
  const updates = createUpdates({
    db,
    dataDir,
    current: "1.0.0",
    source,
    hold,
  });
  const runs = createRunService({
    ...deps,
    held: hold.held,
    onRunEnded: (agentMemberId) => deps.projects?.turnEnded(agentMemberId),
  });
  const workflows = createWorkflowService({
    ...deps,
    runs,
    logger: pino({ level: "silent" }),
  });
  return { runs, workflows, updates, codex: deps.codex };
}
