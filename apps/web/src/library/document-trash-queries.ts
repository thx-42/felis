import {
  documentRemovalSchema,
  documentTrashSchema,
  removedDocumentSchema,
  restoredDocumentSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";
import { base, type LibraryScope, scopeKey } from "./queries.ts";

const libraryKey = (scope: LibraryScope) =>
  ["library", ...scopeKey(scope)] as const;

const one = (path: string) => `path=${encodeURIComponent(path)}`;

/** What deleting this file would take with it, asked as the question opens. */
export function useRemoval(scope: LibraryScope, path: string) {
  return useQuery({
    queryKey: [...libraryKey(scope), "removal", path],
    queryFn: () =>
      api(
        `${base(scope)}/documents/removal?${one(path)}`,
        documentRemovalSchema,
      ),
    gcTime: 0,
  });
}

export function useRemoveDocument(scope: LibraryScope, path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reminders: boolean) =>
      api(
        `${base(scope)}/documents/one?${one(path)}&reminders=${reminders ? 1 : 0}`,
        removedDocumentSchema,
        { method: "DELETE" },
      ),
    onSuccess: () => {
      // Its sheet is gone: asking for it again would only answer "not found".
      queryClient.removeQueries({
        queryKey: [...libraryKey(scope), "documents", "detail", path],
      });
      return queryClient.invalidateQueries({ queryKey: libraryKey(scope) });
    },
  });
}

export function useTrash(scope: LibraryScope) {
  return useQuery({
    queryKey: [...libraryKey(scope), "documents", "trash"],
    queryFn: () => api(`${base(scope)}/documents/trash`, documentTrashSchema),
  });
}

/** Puts a file back, or erases it for good. */
export function useTrashActions(scope: LibraryScope) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: libraryKey(scope) });
  const restore = useMutation({
    mutationFn: (id: string) =>
      api(
        `${base(scope)}/documents/trash/${id}/restore`,
        restoredDocumentSchema,
        {
          method: "POST",
        },
      ),
    onSettled: refresh,
  });
  const purge = useMutation({
    mutationFn: (id: string) =>
      apiVoid(`${base(scope)}/documents/trash/${id}`, { method: "DELETE" }),
    onSettled: refresh,
  });
  return { restore, purge };
}
