import type { AgentChangeView, Org, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { MemberFace } from "./agent-face.tsx";
import { AgentPlace } from "./agent-place.tsx";
import { AgentRhythm } from "./agent-rhythm.tsx";
import { ChangeHistory } from "./change-history.tsx";
import { useHierarchies } from "./queries.ts";

/** One agent in the team: its place, its direct line, its rhythm, its history. */
export function AgentSheet({
  workspaceId,
  member,
  org,
  members,
  changes,
  onClose,
}: {
  workspaceId: string;
  member: SidebarMember;
  org: Org;
  members: readonly SidebarMember[];
  changes: readonly AgentChangeView[];
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const { agentId } = member;
  const hierarchy = useHierarchies(agentId ? [agentId] : []).get(agentId ?? "");
  return (
    <Sheet label={member.displayName} onClose={onClose}>
      <div className="m-crw">
        <MemberFace member={member} size={76} />
        <h2 className="m-0 text-xl font-semibold">{member.displayName}</h2>
        {member.title ? <p className="m-hint2 m-0">{member.title}</p> : null}
      </div>
      <AgentPlace
        workspaceId={workspaceId}
        member={member}
        org={org}
        members={members}
      />
      {hierarchy ? (
        <AgentRhythm
          key={member.id}
          member={member}
          hierarchy={hierarchy}
          humans={members.filter((one) => one.kind === "human")}
        />
      ) : null}
      {agentId ? (
        <div className="m-box">
          <Link
            to="/agents/$agentId"
            params={{ agentId }}
            className="m-row text-inherit no-underline"
          >
            <span className="m-tx">{t("team.profile")}</span>
            <Icon name="go" />
          </Link>
        </div>
      ) : null}
      <ChangeHistory
        workspaceId={workspaceId}
        changes={changes.filter(
          (one) =>
            one.chiefMemberId === member.id || one.agentId === member.agentId,
        )}
      />
    </Sheet>
  );
}
