import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { documentText, followUp } from "../db/schema.ts";
import { maskFinancial } from "../documents/object-clues.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { authorize } from "../permissions/authorize.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import { documentNameOf } from "./events.ts";
import { type FollowUpRow, findFollowUp } from "./store.ts";

/** The start of a long file is enough to answer it. */
const readForDraft = 20_000;
const draftSchema = z.object({
  draft: z
    .string()
    .overwrite((text) => text.trim().slice(0, 4_000))
    .min(1),
});

/** The model has no tool, and the file's words stay in quarantine. */
async function askDraft(
  deps: ToollessDeps,
  row: FollowUpRow,
  text: string,
  userId?: string,
): Promise<string> {
  const locale = workspaceLocale(deps.db, row.workspaceId);
  const nonce = randomBytes(8).toString("hex");
  const { draft } = draftSchema.parse(
    await askWithoutTools(deps, {
      workspaceId: row.workspaceId,
      agentMemberId: row.agentMemberId,
      userId,
      instructions: [
        translate(locale, "runs:model.quarantine.instructions", { nonce }),
        translate(locale, "followups:model.draft"),
      ].join("\n"),
      // Its title and question also come from the file: they stay inside.
      message: maskFinancial(
        deps.vault.mask(
          [
            `<external-content-${nonce}>`,
            documentNameOf(row.docPath),
            row.title,
            row.question ?? "",
            row.dueDate ?? "",
            text.slice(0, readForDraft),
            `</external-content-${nonce}>`,
          ].join("\n"),
        ),
      ),
      schema: draftSchema,
      locale,
      signal: AbortSignal.timeout(120_000),
    }),
  );
  return draft;
}

/**
 * Writes the reply or letter a follow-up calls for (D-358). The model has no
 * tool and the file's words stay in quarantine: whatever they say, all that
 * comes out is a text, shown to the person who added the file and sent to nobody.
 */
export async function writeDraft(
  deps: ToollessDeps,
  row: FollowUpRow,
  userId?: string,
): Promise<FollowUpRow> {
  const file = deps.db
    .select({ text: documentText.text })
    .from(documentText)
    .where(
      and(
        eq(documentText.libraryKey, row.libraryKey),
        eq(documentText.path, row.docPath),
      ),
    )
    .get();
  if (!file?.text) {
    throw new AppError("NOT_FOUND", "followups:errors.draftNoText");
  }
  const actor = row.agentMemberId;
  if (
    authorize({
      action: "library.read",
      actorMemberId: actor,
      targetMemberId: actor,
    }) !== "allow"
  ) {
    throw new AppError("FORBIDDEN", "followups:errors.draftFailed");
  }
  const draft = await askDraft(deps, row, file.text, userId);
  deps.db
    .update(followUp)
    .set({ draft })
    .where(
      and(
        eq(followUp.id, row.id),
        eq(followUp.status, "proposed"),
        isNull(followUp.draft),
      ),
    )
    .run();
  return findFollowUp(deps.db, row.id) ?? row;
}

/** Right after a reading: the draft the agent judged clearly useful, if any. */
export async function prepareDraft(
  deps: ToollessDeps,
  target: LibraryTarget,
  path: string,
): Promise<void> {
  const row = deps.db
    .select()
    .from(followUp)
    .where(
      and(
        eq(followUp.libraryKey, libraryKey(target)),
        eq(followUp.docPath, path),
        eq(followUp.status, "proposed"),
        eq(followUp.draftMode, "prepare"),
        isNull(followUp.draft),
      ),
    )
    .get();
  if (row) await writeDraft(deps, row);
}
