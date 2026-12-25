import type { WorkflowProposalView } from "@felis/shared";
import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { WorkflowCanvas } from "./workflow-canvas.tsx";

/** The proposed graph on the whole screen, before it is accepted. */
export function WorkflowPreview({
  proposal,
  accepting,
  onAccept,
  onClose,
}: {
  proposal: WorkflowProposalView;
  accepting: boolean;
  /** Absent once the proposal was decided. */
  onAccept: (() => void) | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={titleId}
      className="m-0 flex h-dvh max-h-none w-dvw max-w-none flex-col bg-bg text-ink backdrop:bg-ink/30"
    >
      <header className="flex flex-none items-center gap-[13px] border-b border-line px-[13px] py-2">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="truncate text-md font-semibold">
            {t("workflowCard.previewTitle", { name: proposal.name })}
          </h2>
          {proposal.description ? (
            <p className="truncate text-sm text-ink-3">
              {proposal.description}
            </p>
          ) : null}
        </div>
        <Button variant="secondary" onClick={onClose}>
          {t("workflowCard.close")}
        </Button>
        {onAccept ? (
          <Button onClick={onAccept} disabled={accepting}>
            {accepting ? t("workflowCard.accepting") : t("workflowCard.accept")}
          </Button>
        ) : null}
      </header>
      <WorkflowCanvas graph={proposal.graph} className="min-h-0 flex-1" />
    </dialog>
  );
}
