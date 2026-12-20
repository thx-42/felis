import {
  type FollowUp,
  type FollowUpDecide,
  followUpDecideSchema,
  followUpSchema,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const listUrl = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/follow-ups`;
const key = (workspaceId: string) => ["follow-ups", workspaceId] as const;

/** Follow-ups proposed after reading documents, waiting for this person. */
export function useFollowUps(workspaceId: string) {
  return useQuery({
    queryKey: key(workspaceId),
    queryFn: () => api(listUrl(workspaceId), z.array(followUpSchema)),
    refetchInterval: 30_000,
  });
}

export function useDecideFollowUp(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; input: FollowUpDecide }) =>
      api(
        `/api/follow-ups/${encodeURIComponent(input.id)}/decide`,
        followUpSchema,
        {
          method: "POST",
          body: followUpDecideSchema.parse(input.input),
        },
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData<FollowUp[]>(key(workspaceId), (list) =>
        list?.filter((item) => item.id !== updated.id),
      );
    },
  });
}
