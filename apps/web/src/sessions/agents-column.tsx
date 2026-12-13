import type { SidebarMember } from "@felis/shared";
import { MembersList } from "../app-views/members-list.tsx";
import { DmProfile } from "../dms/dm-profile.tsx";

/** Beside a conversation: who one talks with. */
export function AgentsColumn({
  workspaceId,
  agentId,
  members,
}: {
  workspaceId: string;
  /** In a private chat. */
  agentId?: string | undefined;
  /** In a room. */
  members: readonly SidebarMember[];
}) {
  return agentId === undefined ? (
    <MembersList members={members} workspaceId={workspaceId} />
  ) : (
    <DmProfile agentId={agentId} />
  );
}
