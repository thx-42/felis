import type { Org, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { IconTile } from "../kit/bits.tsx";
import { Crown } from "../kit/crown.tsx";
import { Icon, type IconName } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { AgentsSheet } from "../shell/agents-sheet.tsx";
import { MemberFace } from "./agent-face.tsx";
import { AgentSheet } from "./agent-sheet.tsx";
import { GroupCard } from "./group-card.tsx";
import { GroupSheet } from "./group-sheet.tsx";
import { NewGroup } from "./new-group.tsx";
import { type Dragged, dragProps, useDropTarget } from "./org-drag.ts";
import { useOrg } from "./org-queries.ts";
import { Proposal } from "./proposals.tsx";
import { useAgentChanges } from "./queries.ts";
import { bossOf, teamShape } from "./team-shape.ts";
import { type DropTarget, useDrops } from "./use-drops.ts";
import { WorkTogether } from "./work-together.tsx";

type Open =
  | { kind: "agent" | "group"; id: string }
  | { kind: "new" | "together" | "search" };
type Drop = (target: DropTarget, dragged: Dragged) => void;

/** An agent outside the groups: at the top when others answer to it. */
function Free({
  member,
  top = false,
  onOpen,
  onDrop,
}: {
  member: SidebarMember;
  top?: boolean;
  onOpen: (open: Open) => void;
  onDrop: Drop;
}) {
  const { t } = useTranslation("rooms");
  const { id } = member;
  const { over, targetProps } = useDropTarget(["agent", "group"], (dragged) =>
    onDrop({ kind: "member", id }, dragged),
  );
  return (
    <button
      type="button"
      className={cn(top ? "m-top1" : "m-cw1", over && "m-over")}
      onClick={() => onOpen({ kind: "agent", id })}
      {...dragProps({ kind: "agent", id })}
      {...targetProps}
    >
      {top ? <Crown /> : null}
      <MemberFace member={member} />
      <span>{member.displayName}</span>
      {top ? <small className="m-tag">{t("team.top")}</small> : null}
    </button>
  );
}

/** The agents with no group; dropping one here takes it out of its own. */
function Loose({
  members,
  ...props
}: {
  members: readonly SidebarMember[];
  onOpen: (open: Open) => void;
  onDrop: Drop;
}) {
  const { t } = useTranslation("rooms");
  const { over, targetProps } = useDropTarget(["agent"], (dragged) =>
    props.onDrop({ kind: "loose" }, dragged),
  );
  if (members.length === 0) return null;
  return (
    <section
      aria-label={t("team.noGroup")}
      className={cn("m-loose", over && "m-over")}
      {...targetProps}
    >
      <h2 className="m-sub">{t("team.noGroup")}</h2>
      <div className="m-cwa">
        {members.map((one) => (
          <Free key={one.id} member={one} {...props} />
        ))}
      </div>
    </section>
  );
}

function More({ onOpen }: { onOpen: (open: Open) => void }) {
  const { t } = useTranslation("rooms");
  const rows: [IconName, "search" | "together"][] = [
    ["search", "search"],
    ["team", "together"],
  ];
  return (
    <div className="m-box">
      {rows.map(([icon, kind]) => (
        <button
          key={kind}
          type="button"
          className="m-row"
          onClick={() => onOpen({ kind })}
        >
          <IconTile name={icon} />
          <span className="m-tx">
            {t(`team.${kind}`)}
            <p>{t(`team.${kind}Hint`)}</p>
          </span>
          <Icon name="go" />
        </button>
      ))}
    </div>
  );
}

/** Over the page: an agent, a group, a new one, or what goes on between them. */
function Opened({
  open,
  onOpen,
  ...props
}: {
  open: Open;
  onOpen: (open: Open | undefined) => void;
  workspaceId: string;
  org: Org;
  members: readonly SidebarMember[];
}) {
  const { workspaceId, org, members } = props;
  const changes = useAgentChanges(workspaceId).data?.changes ?? [];
  const agents = members.filter((one) => one.kind === "agent" && !one.nascent);
  const onClose = () => onOpen(undefined);
  const onAgent = (id: string) => onOpen({ kind: "agent", id });
  switch (open.kind) {
    case "agent": {
      const member = members.find((one) => one.id === open.id);
      return member ? (
        <AgentSheet
          {...props}
          member={member}
          changes={changes}
          onClose={onClose}
        />
      ) : null;
    }
    case "group": {
      const group = org.groups.find((one) => one.id === open.id);
      return group ? (
        <GroupSheet
          {...props}
          group={group}
          onAgent={onAgent}
          onClose={onClose}
        />
      ) : null;
    }
    case "new":
      return (
        <NewGroup
          {...props}
          agents={agents.filter((one) => !one.personal)}
          onClose={onClose}
        />
      );
    case "together":
      return (
        <WorkTogether
          {...props}
          agents={agents}
          changes={changes}
          onAgent={onAgent}
          onClose={onClose}
        />
      );
    default:
      return <AgentsSheet workspaceId={workspaceId} onClose={onClose} />;
  }
}

/** The groups of agents, who leads them, and who has none (D-110, D-131). */
export function TeamAgents({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["rooms", "common"]);
  const members = stillHere(useSidebar(workspaceId).data?.members ?? []);
  const org = useOrg(workspaceId).data;
  const pending = useAgentChanges(workspaceId).data?.changes.filter(
    (one) => one.status === "pending",
  );
  const [open, setOpen] = useState<Open>();
  const { error, onDrop } = useDrops(
    workspaceId,
    org ?? { groups: [], places: [] },
  );
  if (!org) return <p className="m-hint2">{t("common:loading")}</p>;
  const { tops, teams, loose } = teamShape(members, org);
  const mine = loose.find((one) => one.personal && !one.theirs);
  const shared = { onOpen: setOpen, onDrop };
  return (
    <>
      {pending?.map((change) => (
        <Proposal
          key={change.id}
          workspaceId={workspaceId}
          change={change}
          chief={members.find((one) => one.id === change.chiefMemberId)}
        />
      ))}
      <div className="m-org">
        {tops.length > 0 ? (
          <div className="flex flex-wrap justify-center gap-[34px]">
            {tops.map((one) => (
              <Free key={one.id} top member={one} {...shared} />
            ))}
          </div>
        ) : null}
        <div className="m-tms">
          {teams.map((team) => {
            const boss = bossOf(members, org, team.group.chiefMemberId);
            return (
              <GroupCard
                key={team.group.id}
                team={team}
                boss={tops[0] === boss ? undefined : boss?.displayName}
                onOpen={() => setOpen({ kind: "group", id: team.group.id })}
                onDrop={(dragged) =>
                  onDrop({ kind: "group", id: team.group.id }, dragged)
                }
              />
            );
          })}
          <button
            type="button"
            className="m-tm1 m-nw"
            onClick={() => setOpen({ kind: "new" })}
          >
            <Icon name="plus" />
            <span>{t("org.newGroup")}</span>
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="m-formerr">
          {errorText(error)}
        </p>
      ) : null}
      <Loose members={loose.filter((one) => one !== mine)} {...shared} />
      {mine ? (
        <p className="m-hint2 m-alone">
          {t("team.personal", { name: mine.displayName })}
        </p>
      ) : null}
      <More onOpen={setOpen} />
      {open ? (
        <Opened
          open={open}
          onOpen={setOpen}
          workspaceId={workspaceId}
          org={org}
          members={members}
        />
      ) : null}
    </>
  );
}
