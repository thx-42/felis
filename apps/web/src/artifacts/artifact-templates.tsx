import type { BoardFormat } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { Models } from "./artifact-models.tsx";
import { AppIdeas, BlankBoards } from "./artifact-starters.tsx";
import { NoAgentPanel, useArtifactAgents } from "./create-artifact.tsx";
import { useBlankDesign } from "./use-create-artifact.ts";

/** "Partir d'un modèle": an app idea or an empty design, from the gallery. */
export function TemplatesSheet({
  workspaceId,
  onClose,
  onIdea,
}: {
  workspaceId: string;
  onClose: () => void;
  onIdea: (text: string) => void;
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
      <h3 className="m-sub">{t("list.templatesApps")}</h3>
      <AppIdeas onIdea={onIdea} />
      <h3 className="m-sub">{t("list.templatesDesigns")}</h3>
      <Models disabled={agent === undefined || busy} onFormat={onFormat} />
      <h3 className="m-sub">{t("list.templatesBlank")}</h3>
      <BlankBoards disabled={agent === undefined || busy} onFormat={onFormat} />
      {blank.error ? (
        <p role="alert" className="m-err-text">
          {errorText(blank.error)}
        </p>
      ) : null}
    </Sheet>
  );
}
