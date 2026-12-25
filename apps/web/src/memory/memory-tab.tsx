import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { OwnerChips } from "../library/owner-chips.tsx";
import { useSpace } from "../space/queries.ts";
import { MemoryList } from "./memory-list.tsx";

/** The workspace's memories: the shared one and each agent's. */
export function MemoryTab({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const own = useSpace()?.id === workspaceId;
  const members = useSidebar(workspaceId).data?.members ?? [];
  const agents = stillHere(members).filter((member) => member.kind === "agent");
  const [owner, setOwner] = useState<string | null>(null);
  const current = agents.find((member) => member.id === owner);
  const allAgents = useAgents().data?.agents ?? [];
  const personalAgentId = own ? current?.agentId : undefined;
  const homeWorkspaceId = allAgents.find(
    (agent) => agent.id === personalAgentId,
  )?.workspaceId;
  const homeMembers =
    useSidebar(personalAgentId === undefined ? undefined : homeWorkspaceId).data
      ?.members ?? members;
  const listWorkspaceId =
    personalAgentId === undefined
      ? workspaceId
      : (homeWorkspaceId ?? workspaceId);
  return (
    <>
      <OwnerChips
        label={t("memory.scopes")}
        own={t("memory.shared")}
        agents={agents.map((member) => ({ id: member.id, member }))}
        current={owner ?? undefined}
        onPick={(id) => setOwner(id ?? null)}
      />
      <MemoryList
        key={owner ?? "shared"}
        workspaceId={listWorkspaceId}
        agentId={personalAgentId}
        owner={owner}
        members={homeMembers}
      />
    </>
  );
}
