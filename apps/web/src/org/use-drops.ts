import type { Org } from "@felis/shared";
import type { Dragged } from "./org-drag.ts";
import { useChangeOrg } from "./org-queries.ts";

export type DropTarget =
  | { kind: "member"; id: string }
  | { kind: "group"; id: string }
  | { kind: "loose" };

/** What a drop means: a place for an agent, or someone above a group (D-131). */
export function useDrops(workspaceId: string, org: Org) {
  const change = useChangeOrg(workspaceId);
  const placeOf = (id: string) => org.places.find((p) => p.memberId === id);
  const chiefOf = (id: string) =>
    org.groups.find((group) => group.id === id)?.chiefMemberId;
  const dropAgent = (target: DropTarget, id: string) => {
    if (target.kind === "member" && target.id === id) return;
    if (target.kind === "group" && placeOf(id)?.groupId === target.id) return;
    change.mutate({
      kind: "place",
      memberId: id,
      body: {
        reportsTo: target.kind === "member" ? target.id : null,
        groupId: target.kind === "group" ? target.id : null,
      },
    });
  };
  const dropGroup = (target: DropTarget, groupId: string) => {
    if (target.kind === "loose" || target.id === groupId) return;
    const boss = target.kind === "member" ? target.id : chiefOf(target.id);
    if (!boss || placeOf(boss)?.groupId === groupId) return;
    change.mutate({ kind: "update", groupId, body: { reportsTo: boss } });
  };
  const onDrop = (target: DropTarget, dragged: Dragged) =>
    dragged.kind === "agent"
      ? dropAgent(target, dragged.id)
      : dropGroup(target, dragged.id);
  return { error: change.error, onDrop };
}
