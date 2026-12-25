import type { AgentChangeView, SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { MemberFace } from "./agent-face.tsx";
import { ChangeHistory } from "./change-history.tsx";
import { useHierarchies } from "./queries.ts";

/** Whom each agent calls in an emergency, and what the chiefs changed. */
export function WorkTogether({
  workspaceId,
  agents,
  members,
  changes,
  onAgent,
  onClose,
}: {
  workspaceId: string;
  agents: readonly SidebarMember[];
  members: readonly SidebarMember[];
  changes: readonly AgentChangeView[];
  onAgent: (memberId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const known = useHierarchies(agents.flatMap((one) => one.agentId ?? []));
  const lineOf = (agent: SidebarMember) => {
    const handle = known.get(agent.agentId ?? "")?.directLine;
    const human = members.find((one) => one.handle === handle);
    return human
      ? t("team.callsIn", { name: human.displayName })
      : t("team.callsNobody");
  };
  return (
    <Sheet title={t("team.together")} onClose={onClose}>
      <h3 className="m-sub">{t("team.directLines")}</h3>
      <div className="m-box">
        {agents.map((agent) => (
          <button
            key={agent.id}
            type="button"
            className="m-row"
            onClick={() => onAgent(agent.id)}
          >
            <MemberFace member={agent} size={36} />
            <span className="m-tx">
              {agent.displayName}
              <p>{lineOf(agent)}</p>
            </span>
            <Icon name="go" />
          </button>
        ))}
      </div>
      <ChangeHistory workspaceId={workspaceId} changes={changes} />
      {changes.length === 0 ? (
        <p className="m-hint2">{t("team.noChange")}</p>
      ) : null}
    </Sheet>
  );
}
