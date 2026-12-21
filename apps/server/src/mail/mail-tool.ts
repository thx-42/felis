import type { Locale } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { recordAgentChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { sensor } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { perLocale, translate } from "../i18n/i18n.ts";
import { docScopeNow, mayOpenDocument } from "../library/doc-scope.ts";
import { readDocumentFile } from "../library/document-store.ts";
import { libraryTargetOf } from "../library/library-tools.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";
import type { ToolOutcome } from "../runs/tool-outcome.ts";
import { type OutgoingMail, sendMail } from "./send-mail.ts";

export const mailToolName = "mail_send";

const mailSpecs = perLocale((locale: Locale) => {
  const say = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return {
    description: say("runs:tools.mailSend"),
    inputSchema: z.strictObject({
      to: z.email().describe(say("runs:tools.mailTo")),
      subject: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .describe(say("runs:tools.mailSubject")),
      body: z
        .string()
        .trim()
        .min(1)
        .max(20_000)
        .describe(say("runs:tools.mailBody")),
      attachments: z
        .array(z.string().min(1).max(807))
        .max(5)
        .default([])
        .describe(say("runs:tools.mailAttachments")),
    }),
  };
});

export const mailToolSpec = (locale: Locale) => ({
  [mailToolName]: mailSpecs[locale],
});

type MailInput = z.infer<(typeof mailSpecs)["fr"]["inputSchema"]>;

/** What the decider reads before saying yes: who, what, and which files. */
export function mailSummary(input: unknown, locale: Locale): string {
  const parsed = mailSpecs[locale].inputSchema.safeParse(input);
  if (!parsed.success) return mailToolName;
  return translate(locale, "runs:model.mail.summary", {
    to: parsed.data.to,
    subject: parsed.data.subject,
    files: parsed.data.attachments.join(", ") || "—",
  });
}

/** The workspace's first account that can send: Gmail, or IMAP with SMTP. */
function sendingAccount(db: Database, workspaceId: string) {
  for (const row of db
    .select()
    .from(sensor)
    .where(and(eq(sensor.workspaceId, workspaceId)))
    .orderBy(asc(sensor.createdAt), asc(sensor.id))
    .all()) {
    const { config } = row;
    if (config.kind === "gmail") return config;
    if (config.kind === "imap" && config.smtp) return config;
  }
  throw new AppError("MAIL_CANNOT_SEND", "runs:model.mail.noAccount");
}

/** All files of one mail: they grow by a third on the way, and Gmail stops at 25 MB. */
const MAX_ATTACHMENTS_MB = 15;

async function attachmentsOf(
  deps: ExecuteDeps,
  job: Job,
  paths: readonly string[],
): Promise<OutgoingMail["attachments"]> {
  if (paths.length === 0) return [];
  if (!deps.dataDir) throw new AppError("NOT_FOUND", "runs:model.mail.noFile");
  const where = { db: deps.db, dataDir: deps.dataDir };
  const target = libraryTargetOf({ ...job, db: deps.db });
  const scope = docScopeNow();
  const files: OutgoingMail["attachments"] = [];
  let totalBytes = 0;
  for (const path of paths) {
    if (!(await mayOpenDocument({ ...where, target }, scope, path))) {
      throw new AppError("FORBIDDEN", "runs:model.mail.noFile", {
        params: { path },
      });
    }
    const file = await readDocumentFile(where, target, path);
    totalBytes += file.bytes.byteLength;
    if (totalBytes > MAX_ATTACHMENTS_MB * 1024 * 1024) {
      throw new AppError("DOCUMENT_TOO_LARGE", "runs:model.mail.tooHeavy", {
        params: { limit: MAX_ATTACHMENTS_MB },
      });
    }
    files.push({
      filename: file.name,
      content: file.bytes,
      contentType: file.mediaType,
    });
  }
  return files;
}

/** Sends an allowed mail; the secrets are resolved only by sendMail. */
export async function performMail(
  deps: ExecuteDeps,
  job: Job,
  raw: unknown,
  locale: Locale,
): Promise<ToolOutcome> {
  const input: MailInput = mailSpecs[locale].inputSchema.parse(raw);
  const account = sendingAccount(deps.db, job.workspaceId);
  await sendMail(
    account,
    (reference) => deps.vault.resolve(job.workspaceId, reference),
    {
      to: input.to,
      subject: input.subject,
      text: input.body,
      attachments: await attachmentsOf(deps, job, input.attachments),
    },
  );
  recordAgentChange(
    { ...job, db: deps.db, registry: deps.registry },
    {
      kind: "mail",
      objectType: "mail",
      objectId: input.to,
      summaryKey: "mailSent",
      summaryParams: { to: input.to, subject: input.subject },
      after: { ...input, from: account.user },
    },
  );
  const text = translate(locale, "runs:model.mail.sent", { to: input.to });
  return { forModel: text, display: text, exitCode: null, failed: false };
}
