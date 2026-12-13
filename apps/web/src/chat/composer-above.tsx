import type { ReactNode } from "react";
import { Attachments } from "./attachments.tsx";
import { ComposerChips } from "./composer-chips.tsx";
import { SkipHint } from "./skip-hint.tsx";
import type { useDraft } from "./use-draft.ts";

/** Above the field: what explains the draft and what arrives with it. */
export function ComposerAbove({
  draft,
  approval,
  skip,
  panel,
}: {
  draft: ReturnType<typeof useDraft>;
  approval: ReactNode;
  skip: (() => Promise<void>) | undefined;
  panel: ReactNode;
}) {
  return (
    <>
      {draft.error === undefined ? null : (
        <p role="alert" className="text-xs text-danger">
          {draft.error}
        </p>
      )}
      {approval}
      {skip === undefined || approval ? null : <SkipHint onSkip={skip} />}
      <ComposerChips chips={draft.chips} onRemove={draft.removeChip} />
      <Attachments files={draft.files.attached} onRemove={draft.files.remove} />
      {panel}
    </>
  );
}
