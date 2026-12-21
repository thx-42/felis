import type { GmailSensorConfig, ImapSensorConfig } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { sensor } from "../db/schema.ts";
import { ingestMail } from "../documents/intake.ts";
import { backfillMail } from "../documents/mail-backfill.ts";
import type { createVault } from "../vault/vault.ts";
import { listEvents } from "./caldav.ts";
import {
  type CalendarWatchDeps,
  checkCalendarSensor,
  fireDueEvents,
  isCaldav,
} from "./calendar-watch.ts";
import { fetchNewGmail } from "./gmail.ts";
import type { fetchOldGmail } from "./gmail-backfill.ts";
import {
  fetchNewMail,
  type ImapState,
  imapConnection,
  type Mail,
} from "./imap.ts";
import type { fetchOldMail } from "./imap-backfill.ts";
import {
  errorCode,
  isSensorDue,
  recordSensorFailure,
  sensorTimeoutMs,
  withTimeout,
} from "./sensor-check.ts";
import { sensorListeners } from "./sensor-listeners.ts";
import type { SensorRow } from "./sensor-store.ts";
import type { WorkflowService } from "./workflows.ts";

type Vault = ReturnType<typeof createVault>;

export type SensorWatchDeps = {
  db: Database;
  vault: Vault;
  workflows: Pick<WorkflowService, "begin">;
  logger: Pick<Logger, "error" | "warn">;
  now?: () => Date;
  /** The IMAP reader; tests replace it. */
  fetchMail?: typeof fetchNewMail;
  /** The Gmail reader; tests replace it. */
  fetchGmail?: typeof fetchNewGmail;
  /** The older-IMAP reader; tests replace it. */
  fetchOldMail?: typeof fetchOldMail;
  /** The older-Gmail reader; tests replace it. */
  fetchOldGmail?: typeof fetchOldGmail;
  /** The CalDAV reader; tests replace it. */
  listCalendar?: typeof listEvents;
  /** Per-sensor deadline; defaults to 30 seconds. */
  sensorTimeoutMs?: number;
  /** How many sensors may be read at once; defaults to 4. */
  concurrency?: number;
};

type ImapRow = SensorRow & { config: ImapSensorConfig };
type MailRow = SensorRow & { config: ImapSensorConfig | GmailSensorConfig };

const everyMs = 60_000;
const defaultConcurrency = 4;

/** The stored JSON state as the IMAP reader expects it. */
function imapStateOf(state: Record<string, string> | null): ImapState | null {
  if (!state) return null;
  const lastUid = Number(state.lastUid);
  if (typeof state.uidValidity !== "string" || !Number.isFinite(lastUid)) {
    return null;
  }
  return { uidValidity: state.uidValidity, lastUid };
}

function storedState(state: ImapState): Record<string, string> {
  return { uidValidity: state.uidValidity, lastUid: String(state.lastUid) };
}

function isMail(row: SensorRow): row is MailRow {
  return row.config.kind === "imap" || row.config.kind === "gmail";
}

/** What a mail sensor read, and the state to keep for its next check. */
type MailRead = { state: Record<string, string>; mails: Mail[] };

async function readImap(
  deps: SensorWatchDeps,
  row: ImapRow,
): Promise<MailRead> {
  const fetchMail = deps.fetchMail ?? fetchNewMail;
  const password = deps.vault.resolve(row.workspaceId, row.config.password);
  const result = await fetchMail(
    imapConnection(row.config, password),
    imapStateOf(row.state),
  );
  return { state: storedState(result.state), mails: result.mails };
}

async function readGmail(
  deps: SensorWatchDeps,
  row: SensorRow & { config: GmailSensorConfig },
): Promise<MailRead> {
  const fetchGmail = deps.fetchGmail ?? fetchNewGmail;
  const { workspaceId, config } = row;
  const historyId = row.state?.historyId;
  const result = await fetchGmail(
    {
      clientId: config.google.clientId,
      clientSecret: deps.vault.resolve(workspaceId, config.google.clientSecret),
      refreshToken: deps.vault.resolve(workspaceId, config.password),
    },
    historyId ? { historyId } : null,
  );
  return { state: { historyId: result.state.historyId }, mails: result.mails };
}

function readMail(deps: SensorWatchDeps, row: MailRow): Promise<MailRead> {
  return row.config.kind === "gmail"
    ? readGmail(deps, { ...row, config: row.config })
    : readImap(deps, { ...row, config: row.config });
}

/** Records one run per mail and listener; what fails to record is logged. */
function beginRuns(deps: SensorWatchDeps, row: MailRow, mails: Mail[]) {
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

/**
 * Reads one mailbox. Where it stopped and the runs of its mails are recorded
 * together, so a restart neither loses a mail nor fires it twice; the runs
 * then go on in the background, without holding the other sensors.
 */
async function checkSensor(
  deps: SensorWatchDeps,
  row: MailRow,
  now: Date,
): Promise<void> {
  let result: MailRead;
  try {
    result = await withTimeout(
      readMail(deps, row),
      deps.sensorTimeoutMs ?? sensorTimeoutMs,
    );
  } catch (error) {
    recordSensorFailure(deps, row, now, error, "sensor check failed");
    return;
  }
  // A mail that could not be kept rejects before the cursor moves: the same
  // batch is read again and what was already kept is recognized.
  await ingestMail(deps, row, result.mails);
  const starts = deps.db.transaction(() => {
    const begun = beginRuns(deps, row, result.mails);
    deps.db
      .update(sensor)
      .set({ state: result.state, checkedAt: now, error: null })
      .where(eq(sensor.id, row.id))
      .run();
    return begun;
  });
  for (const start of starts) start();
  await backfillMail(deps, row);
}

function logFailure(
  deps: SensorWatchDeps,
  row: SensorRow,
  error: unknown,
): void {
  deps.logger.error(
    {
      code: errorCode(error),
      sensorId: row.id,
      workspaceId: row.workspaceId,
    },
    "sensor check failed",
  );
}

function calendarDeps(deps: SensorWatchDeps): CalendarWatchDeps {
  return {
    db: deps.db,
    vault: deps.vault,
    workflows: deps.workflows,
    logger: deps.logger,
    listCalendar: deps.listCalendar ?? listEvents,
    timeoutMs: deps.sensorTimeoutMs ?? sensorTimeoutMs,
  };
}

async function checkRow(
  deps: SensorWatchDeps,
  calendars: CalendarWatchDeps,
  row: SensorRow,
  now: Date,
): Promise<void> {
  if (isMail(row)) {
    if (!isSensorDue(row, now)) return;
    try {
      await checkSensor(deps, row, now);
    } catch (error) {
      logFailure(deps, row, error);
    }
    return;
  }
  if (!isCaldav(row)) return;
  try {
    if (isSensorDue(row, now)) {
      await checkCalendarSensor(calendars, row, now);
    }
    fireDueEvents(calendars, row, now);
  } catch (error) {
    logFailure(deps, row, error);
  }
}

/** Each sensor has its own bounded turn, so one stalled server holds no other. */
async function runTick(deps: SensorWatchDeps, now: Date): Promise<void> {
  const calendars = calendarDeps(deps);
  const rows = deps.db.select().from(sensor).all();
  const limit = Math.max(1, deps.concurrency ?? defaultConcurrency);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const row = rows[next];
      next += 1;
      if (!row) return;
      await checkRow(deps, calendars, row, now);
    }
  };
  const workers = Math.min(limit, rows.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
}

/** Polls IMAP sensors and launches the workflows that listen to them. */
export function createSensorWatch(deps: SensorWatchDeps): {
  tick(): Promise<void>;
  start(): void;
} {
  let running = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const tick = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      await runTick(deps, deps.now ? deps.now() : new Date());
    } finally {
      running = false;
    }
  };

  const start = (): void => {
    if (timer !== undefined) return;
    timer = setInterval(() => {
      void tick().catch((error: unknown) => {
        deps.logger.warn(
          { code: errorCode(error) },
          "sensor watch tick failed",
        );
      });
    }, everyMs);
    timer.unref();
  };

  return { tick, start };
}
