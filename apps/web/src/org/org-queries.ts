import {
  type CreateGroup,
  orgSchema,
  type SetPlace,
  type UpdateGroup,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const orgKey = (workspaceId: string) => ["org", workspaceId];
const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/org`;

/** Where each agent stands in the workspace, and its groups (D-131). */
export function useOrg(workspaceId: string | undefined) {
  return useQuery({
    queryKey: orgKey(workspaceId ?? ""),
    queryFn: () => api(base(workspaceId ?? ""), orgSchema),
    enabled: workspaceId !== undefined,
  });
}

type Change =
  | { kind: "place"; memberId: string; body: SetPlace }
  | { kind: "create"; body: CreateGroup }
  | { kind: "update"; groupId: string; body: UpdateGroup }
  | { kind: "delete"; groupId: string };

function request(workspaceId: string, change: Change) {
  const root = base(workspaceId);
  switch (change.kind) {
    case "place":
      return api(
        `${root}/places/${encodeURIComponent(change.memberId)}`,
        orgSchema,
        { method: "PUT", body: change.body },
      );
    case "create":
      return api(`${root}/groups`, orgSchema, {
        method: "POST",
        body: change.body,
      });
    case "update":
      return api(
        `${root}/groups/${encodeURIComponent(change.groupId)}`,
        orgSchema,
        { method: "PATCH", body: change.body },
      );
    case "delete":
      return api(
        `${root}/groups/${encodeURIComponent(change.groupId)}`,
        orgSchema,
        { method: "DELETE" },
      );
  }
}

/** Any change to the chart; the server answers with the whole chart. */
export function useChangeOrg(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: Change) => request(workspaceId, change),
    onSuccess: async (org) => {
      queryClient.setQueryData(orgKey(workspaceId), org);
      // A group is a role too, its members and its chief with it (D-244).
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["roles", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["sidebar", workspaceId] }),
      ]);
    },
  });
}
