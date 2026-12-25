import type { WorkflowProposalView } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { useDecideProposal } from "./queries.ts";

/** Over the automation as it would become: keep it, or go back to what it is. */
export function ProposalBar({
  workspaceId,
  proposal,
}: {
  workspaceId: string;
  proposal: WorkflowProposalView;
}) {
  const { t } = useTranslation(["workflows", "chat"]);
  const decide = useDecideProposal(workspaceId, proposal.id);
  return (
    <section className="wf-proposal" aria-label={t("ask.proposal")}>
      <p>{decide.error ? errorText(decide.error) : t("ask.proposal")}</p>
      <button
        type="button"
        className="m-bt m-sm"
        disabled={decide.isPending}
        onClick={() => decide.mutate("decline")}
      >
        {t("ask.decline")}
      </button>
      <button
        type="button"
        className="m-bt m-go m-sm"
        disabled={decide.isPending}
        onClick={() => decide.mutate("accept")}
      >
        {t("ask.accept")}
      </button>
    </section>
  );
}
