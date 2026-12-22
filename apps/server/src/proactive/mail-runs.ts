import type { Mail } from "./imap.ts";
import { errorCode } from "./sensor-check.ts";
import { sensorListeners } from "./sensor-listeners.ts";
import type { SensorRow } from "./sensor-store.ts";
import type { SensorWatchDeps } from "./sensor-watch.ts";

/** Records one run per mail and listener; what fails to record is logged. */
export function beginRuns(
  deps: Pick<SensorWatchDeps, "db" | "workflows" | "logger">,
  row: SensorRow,
  mails: Mail[],
) {
  const starts: (() => void)[] = [];
  for (const mail of mails) {
    for (const listener of sensorListeners(
      deps.db,
      row.workspaceId,
      "mail",
      row.id,
    )) {
      try {
        starts.push(
          deps.workflows.begin({
            workspaceId: row.workspaceId,
            workflowId: listener.workflowId,
            nodeId: listener.nodeId,
            output: {
              from: mail.from,
              subject: mail.subject,
              content: mail.text,
            },
          }),
        );
      } catch (error) {
        deps.logger.error(
          {
            code: errorCode(error),
            sensorId: row.id,
            workflowId: listener.workflowId,
          },
          "workflow launch failed",
        );
      }
    }
  }
  return starts;
}
