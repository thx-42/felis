import type { SidebarMember } from "@felis/shared";
import { useSidebar } from "../app-views/queries.ts";
import { useMe } from "../onboarding/queries.ts";

export type PeopleLookup = {
  members: readonly SidebarMember[];
  /** The reader's own name, to sign what they enter. */
  selfName: string;
  nameOf: (memberId: string | null) => string | undefined;
};

/** Member names of a workspace, to sign notes and facts and resolve audiences. */
export function usePeopleLookup(workspaceId: string): PeopleLookup {
  const members = useSidebar(workspaceId).data?.members ?? [];
  const user = useMe().data?.user;
  const self = members.find(
    (member) => member.kind === "human" && member.handle === user?.handle,
  );
  return {
    members,
    selfName: self?.displayName ?? user?.displayName ?? "",
    nameOf: (memberId) =>
      memberId === null
        ? undefined
        : members.find((member) => member.id === memberId)?.displayName,
  };
}
