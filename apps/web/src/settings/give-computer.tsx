import type { AgentSummary, WorkspaceComputer } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { useNewAgent } from "../birth/new-agent.tsx";
import { useConfigureComputer } from "../computer/queries.ts";
import { Icon } from "../kit/icon.tsx";
import { draftOf } from "./computer-dialog.tsx";
import { errorText } from "./errors.ts";

function NewAgentButton({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("computer");
  const newAgent = useNewAgent();
  return (
    <button type="button" onClick={() => newAgent(workspaceId)}>
      <Icon name="plus" />
      {t("computers.newAgent")}
    </button>
  );
}

/** A computer no agent has: it is of no use until one is picked, right here. */
export function GiveComputer({
  workspaceId,
  computer,
  agents,
}: {
  workspaceId: string;
  computer: WorkspaceComputer;
  agents: readonly AgentSummary[];
}) {
  const { t } = useTranslation("computer");
  const configure = useConfigureComputer(computer.id);
  return (
    <div className="m-pcgive">
      <b>{t("computers.who")}</b>
      <p>
        {agents.length === 0 ? t("computers.noOne") : t("computers.whoHint")}
      </p>
      <div>
        {agents.map((agent) => (
          <button
            key={agent.id}
            type="button"
            disabled={configure.isPending}
            onClick={() =>
              configure.mutate({
                ...draftOf(computer),
                name: computer.name,
                agentIds: [agent.id],
              })
            }
          >
            <AgentCat agent={agent} size={22} />
            {agent.name}
          </button>
        ))}
        {agents.length === 0 ? (
          <NewAgentButton workspaceId={workspaceId} />
        ) : null}
      </div>
      {configure.error ? (
        <p role="alert" className="m-err">
          {errorText(configure.error)}
        </p>
      ) : null}
    </div>
  );
}
