import type { BoardFormat } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { Models } from "./artifact-models.tsx";
import { NoAgentPanel, useArtifactAgents } from "./create-artifact.tsx";
import { useBlankDesign } from "./use-create-artifact.ts";

/** Named designs to start from, each on its own format. */
export function TemplatesSheet({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const { members, agents } = useArtifactAgents(workspaceId);
  const blank = useBlankDesign(workspaceId);
  const agent = agents[0];
  const busy = blank.isPending;
  const onFormat = (format: BoardFormat, title: string) => {
    if (agent === undefined) return;
    blank.mutate({ agentId: agent.agentId, format, title });
  };
  return (
    <Sheet title={t("list.templatesTitle")} onClose={onClose} wide>
      {members !== undefined && agents.length === 0 ? (
        <NoAgentPanel workspaceId={workspaceId} />
      ) : null}
      <Models disabled={agent === undefined || busy} onFormat={onFormat} />
      {blank.error ? (
        <p role="alert" className="m-err-text">
          {errorText(blank.error)}
        </p>
      ) : null}
    </Sheet>
  );
}
