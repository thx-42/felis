import { trashSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";
import { base, type LibraryScope, scopeKey } from "./queries.ts";

/** The notes waiting in the library's trash. */
export function useTrashNotes(scope: LibraryScope) {
  return useQuery({
    queryKey: ["library", ...scopeKey(scope), "trash"],
    queryFn: () => api(`${base(scope)}/trash`, trashSchema),
  });
}

function useRefreshTrash(scope: LibraryScope) {
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({
      queryKey: ["library", ...scopeKey(scope)],
    });
}

export function useRestoreTrashNote(scope: LibraryScope) {
  const refresh = useRefreshTrash(scope);
  return useMutation({
    mutationFn: (id: string) =>
      apiVoid(`${base(scope)}/trash/restore`, {
        method: "POST",
        body: { id },
      }),
    onSettled: refresh,
  });
}

export function usePurgeTrashNote(scope: LibraryScope) {
  const refresh = useRefreshTrash(scope);
  return useMutation({
    mutationFn: (id: string) =>
      apiVoid(`${base(scope)}/trash/note?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    onSettled: refresh,
  });
}

export function useEmptyTrash(scope: LibraryScope) {
  const refresh = useRefreshTrash(scope);
  return useMutation({
    mutationFn: () => apiVoid(`${base(scope)}/trash`, { method: "DELETE" }),
    onSettled: refresh,
  });
}
