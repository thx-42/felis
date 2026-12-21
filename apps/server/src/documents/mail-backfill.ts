import type { GmailSensorConfig, ImapSensorConfig } from "@felis/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { intakeBackfill } from "../db/intake.ts";
import { settings } from "../library/intake-settings.ts";
import { fetchOldGmail } from "../proactive/gmail-backfill.ts";
import { imapConnection, type Mail } from "../proactive/imap.ts";
import {
  type BackfillCursor,
  fetchOldMail,
} from "../proactive/imap-backfill.ts";
import {
  errorCode,
  sensorTimeoutMs,
  withTimeout,
} from "../proactive/sensor-check.ts";
import type { SensorRow } from "../proactive/sensor-store.ts";
import type { SensorWatchDeps } from "../proactive/sensor-watch.ts";
import { ingestMail } from "./intake.ts";

type MailRow = SensorRow & { config: ImapSensorConfig | GmailSensorConfig };
type Read = { cursor: string | null; mails: Mail[]; done: boolean };

const cursorSchema = z.object({ uidValidity: z.string(), before: z.number() });

function imapCursor(text: string | null): BackfillCursor | null {
  if (!text) return null;
  try {
    return cursorSchema.parse(JSON.parse(text));
  } catch {
    // A cursor from an older format: start again from the newest mail.
    return null;
  }
}

async function readOld(
  deps: SensorWatchDeps,
  row: MailRow,
  cursor: string | null,
  since: Date,
): Promise<Read> {
  const { config, workspaceId } = row;
  if (config.kind === "gmail") {
    const read = await (deps.fetchOldGmail ?? fetchOldGmail)(
      {
        clientId: config.google.clientId,
        clientSecret: deps.vault.resolve(
          workspaceId,
          config.google.clientSecret,
        ),
        refreshToken: deps.vault.resolve(workspaceId, config.password),
      },
      cursor,
      since,
    );
    return { cursor: read.page, mails: read.mails, done: read.done };
  }
  const read = await (deps.fetchOldMail ?? fetchOldMail)(
    imapConnection(config, deps.vault.resolve(workspaceId, config.password)),
    imapCursor(cursor),
    since,
  );
  return {
    cursor: JSON.stringify(read.cursor),
    mails: read.mails,
    done: read.done,
  };
}

/** The mailbox and day the workspace takes older mails back from, if any. */
function wanted(deps: SensorWatchDeps, row: MailRow) {
  const cfg = settings(deps.db, row.workspaceId)?.config;
  if (!cfg?.mailSince || cfg.paused || cfg.mail === "off") return;
  return cfg.sensorId === row.id ? cfg.mailSince : undefined;
}

/**
 * Takes back one batch of older mails into the workspace's intake. It never
 * starts a workflow: these mails are past, nobody waits on them.
 */
export async function backfillMail(deps: SensorWatchDeps, row: MailRow) {
  const { db, logger } = deps;
  const since = wanted(deps, row);
  if (!since) return;
  const where = eq(intakeBackfill.workspaceId, row.workspaceId);
  const saved = db.select().from(intakeBackfill).where(where).get();
  const current =
    saved?.sensorId === row.id && saved.since === since ? saved : null;
  if (current?.doneAt) return;
  try {
    const read = await withTimeout(
      readOld(
        deps,
        row,
        current?.cursor ?? null,
        new Date(`${since}T00:00:00Z`),
      ),
      deps.sensorTimeoutMs ?? sensorTimeoutMs,
    );
    await ingestMail(deps, row, read.mails);
    if (wanted(deps, row) !== since) return;
    // Only a fully handled batch moves the cursor; a failed mail keeps it.
    const values = {
      sensorId: row.id,
      since,
      cursor: read.cursor,
      seen: (current?.seen ?? 0) + read.mails.length,
      doneAt: read.done ? new Date() : null,
    };
    db.insert(intakeBackfill)
      .values({ workspaceId: row.workspaceId, ...values })
      .onConflictDoUpdate({ target: intakeBackfill.workspaceId, set: values })
      .run();
  } catch (error) {
    logger.warn(
      { code: errorCode(error), sensorId: row.id },
      "mail backfill failed",
    );
  }
}
