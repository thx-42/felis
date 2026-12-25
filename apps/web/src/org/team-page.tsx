import { useNavigate, useSearch } from "@tanstack/react-router";
import { teamSearchSchema } from "../lazy-pages.ts";
import { usePeople } from "../manage/queries.ts";
import { RolesView } from "../manage/roles-view.tsx";
import { TeamAgents } from "./team-agents.tsx";
import { TeamFrame } from "./team-frame.tsx";

function TeamRoles({ workspaceId }: { workspaceId: string }) {
  const people = usePeople(workspaceId);
  const navigate = useNavigate();
  const { role } = teamSearchSchema.parse(useSearch({ strict: false }));
  if (!people) return null;
  return (
    <RolesView
      workspaceId={workspaceId}
      people={people}
      roleId={role}
      onChoose={(id) =>
        void navigate({
          to: "/w/$workspaceId/org",
          params: { workspaceId },
          search: { tab: "roles", ...(id && { role: id }) },
          replace: true,
        })
      }
    />
  );
}

export function TeamPage({ workspaceId }: { workspaceId: string }) {
  const { tab } = teamSearchSchema.parse(useSearch({ strict: false }));
  return (
    <TeamFrame workspaceId={workspaceId} tab={tab ?? "agents"}>
      {tab === "roles" ? (
        <TeamRoles workspaceId={workspaceId} />
      ) : (
        <TeamAgents workspaceId={workspaceId} />
      )}
    </TeamFrame>
  );
}
