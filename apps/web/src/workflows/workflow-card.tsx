import type { WorkflowCard } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { CardError, CardPan } from "../chat/card-pan.tsx";
import { useOnStage } from "./proposal-stage.tsx";
import { useDecideProposal, useProposal } from "./queries.ts";
import { WorkflowPreview } from "./workflow-preview.tsx";

/** A workflow an agent built: its name, what it does, preview and accept. */
export function WorkflowCardView({
  card,
  workspaceId,
}: {
  card: WorkflowCard;
  workspaceId: string;
}) {
  const { t, i18n } = useTranslation("chat");
  const proposal = useProposal(workspaceId, card.proposalId);
  const decide = useDecideProposal(workspaceId, card.proposalId);
  const [previewing, setPreviewing] = useState(false);
  const members = useSidebar(workspaceId).data?.members;
  const data = proposal.data;
  // Beside its automation, the change shows and is decided on there.
  const onStage = useOnStage(data);
  if (!data) {
    return <CardError error={proposal.error} />;
  }
  const pending = data.status === "pending";
  const accept = () => decide.mutate("accept");
  return (
    <CardPan
      icon="bolt"
      label={t("workflowCard.label")}
      title={data.name}
      text={data.description}
    >
      <p className="text-[13px]! text-ink-3!">
        {t("workflowCard.steps", { count: data.graph.nodes.length })}
      </p>
      <CardError error={decide.error} />
      {pending && onStage ? null : pending ? (
        <div className="m-two">
          <button
            type="button"
            className="m-bt"
            onClick={() => setPreviewing(true)}
          >
            {t("workflowCard.preview")}
          </button>
          <button
            type="button"
            className="m-bt m-go"
            onClick={accept}
            disabled={decide.isPending}
          >
            {decide.isPending
              ? t("workflowCard.accepting")
              : t("workflowCard.accept")}
          </button>
        </div>
      ) : (
        <p role="status">
          {t(
            data.status === "accepted"
              ? "workflowCard.acceptedBy"
              : "workflowCard.declinedBy",
            {
              name:
                members?.find((m) => m.id === data.decidedByMemberId)
                  ?.displayName ?? t("workflowCard.someone"),
              when: data.decidedAt
                ? new Date(data.decidedAt).toLocaleString(i18n.language, {
                    dateStyle: "long",
                    timeStyle: "short",
                  })
                : "",
            },
          )}
        </p>
      )}
      {previewing ? (
        <WorkflowPreview
          proposal={data}
          accepting={decide.isPending}
          onAccept={pending ? accept : undefined}
          onClose={() => setPreviewing(false)}
        />
      ) : null}
    </CardPan>
  );
}
