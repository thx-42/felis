import {
  type ProjectAgentRight,
  type ProjectLead,
  projectAgentRightSchema,
  type SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Select } from "../ui/select.tsx";
import {
  useProjectAgentRights,
  useProjectLead,
  useSetProjectAgentRight,
  useSetProjectLead,
} from "./agent-queries.ts";
import { Choice, Section } from "./form-parts.tsx";

const rights = projectAgentRightSchema.options;

function AgentRow(props: {
  member: SidebarMember | undefined;
  name: string;
  right: ProjectAgentRight;
  disabled: boolean;
  onChange: (right: ProjectAgentRight) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="flex min-h-[46px] items-center gap-4 border-b border-line text-[13px]">
      <span className="flex w-[180px] flex-none items-center gap-2.5 truncate">
        <MemberAvatar member={props.member} size={22} />
        <span className="truncate">{props.name}</span>
      </span>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own frame and legend. */}
      <div role="group" aria-label={props.name}>
        <Choice<ProjectAgentRight>
          values={rights}
          value={props.right}
          disabled={props.disabled}
          label={(right) => t(`settings.rights.${right}`)}
          onChange={props.onChange}
        />
      </div>
    </div>
  );
}

const none = "none";

function leadValue(lead: ProjectLead["lead"]): string {
  if (lead === null) return none;
  return lead.kind === "agent"
    ? `agent:${lead.memberId}`
    : `group:${lead.groupId}`;
}

function parseLead(value: string): ProjectLead["lead"] {
  const [kind, id = ""] = value.split(/:(.*)/s);
  if (kind === "agent") return { kind: "agent", memberId: id };
  if (kind === "group") return { kind: "group", groupId: id };
  return null;
}

/** The agent, or the group's chief, who answers without being mentioned (D-168). */
function LeadRow({
  workspaceId,
  projectId,
  readOnly,
}: {
  workspaceId: string;
  projectId: string;
  readOnly: boolean;
}) {
  const { t } = useTranslation("projects");
  const lead = useProjectLead(workspaceId, projectId);
  const set = useSetProjectLead(workspaceId, projectId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  return (
    <div className="flex flex-col gap-1 border-b border-line pb-3">
      <div className="flex items-center gap-4 text-[13px]">
        <span className="w-[180px] flex-none">{t("settings.lead")}</span>
        <Select
          label={t("settings.lead")}
          value={leadValue(lead.data?.lead ?? null)}
          options={[
            { id: none, label: t("settings.leadNone") },
            ...stillHere(members)
              .filter((m) => m.kind === "agent")
              .map((m) => ({ id: `agent:${m.id}`, label: m.displayName })),
            ...groups.map((group) => ({
              id: `group:${group.id}`,
              label: group.name,
            })),
          ]}
          onChange={(id) => set.mutate(parseLead(id))}
          disabled={readOnly || lead.isPending || set.isPending}
          className="h-8 flex-1 text-[13px]"
        />
      </div>
      <p className="t3 text-xs">{t("settings.leadHelp")}</p>
      {set.error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(set.error)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * What each agent of the workspace may do in the project (D-141). A choice is
 * saved at once: it is not part of the form's « Enregistrer ».
 */
export function AgentsSection({
  workspaceId,
  projectId,
  readOnly,
}: {
  workspaceId: string;
  projectId: string;
  readOnly: boolean;
}) {
  const { t } = useTranslation("projects");
  const list = useProjectAgentRights(workspaceId, projectId);
  const set = useSetProjectAgentRight(workspaceId, projectId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const agents = list.data?.agents ?? [];
  const error = list.error ?? set.error;
  return (
    <Section title={t("settings.agents")}>
      <LeadRow
        workspaceId={workspaceId}
        projectId={projectId}
        readOnly={readOnly}
      />
      <div className="flex flex-col">
        {agents.map((agent) => {
          const member = members.find((m) => m.agentId === agent.agentId);
          return (
            <AgentRow
              key={agent.agentId}
              member={member}
              name={member?.displayName ?? agent.agentId}
              right={agent.right}
              disabled={readOnly || set.isPending}
              onChange={(right) =>
                set.mutate({ agentId: agent.agentId, right })
              }
            />
          );
        })}
      </div>
      {list.isSuccess && agents.length === 0 ? (
        <p className="t3 text-xs">{t("settings.noAgents")}</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </Section>
  );
}
