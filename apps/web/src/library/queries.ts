import {
  libraryGraphSchema,
  librarySearchHitSchema,
  noteSchema,
  noteSummarySchema,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

export const notesSchema = z.object({ notes: z.array(noteSummarySchema) });
const hitsSchema = z.object({ hits: z.array(librarySearchHitSchema) });

const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/library`;

const noteUrl = (workspaceId: string, path: string) =>
  `${base(workspaceId)}/note?path=${encodeURIComponent(path)}`;

/** Every note of the library, as a flat list. */
export function useNotes(workspaceId: string) {
  return useQuery({
    queryKey: ["library", workspaceId, "notes"],
    queryFn: () => api(`${base(workspaceId)}/notes`, notesSchema),
  });
}

/**
 * The notes the # menu offers. Its own query, kept briefly: an agent writes
 * notes while a conversation is open, and the Library's own list (kept 30 s)
 * must not be the one that goes stale for it.
 */
export function useNoteChoices(workspaceId: string) {
  return useQuery({
    queryKey: ["library", workspaceId, "note-choices"],
    queryFn: () => api(`${base(workspaceId)}/notes`, notesSchema),
    staleTime: 5_000,
  });
}

/** One note, with its body, backlinks and resolved links. */
export function useNote(workspaceId: string, path: string | undefined) {
  return useQuery({
    queryKey: ["library", workspaceId, "note", path],
    queryFn: () => api(noteUrl(workspaceId, path ?? ""), noteSchema),
    enabled: path !== undefined && path !== "",
  });
}

/** Full-text search; silent while the query is empty. */
export function useNoteSearch(workspaceId: string, query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["library", workspaceId, "search", trimmed],
    queryFn: () =>
      api(
        `${base(workspaceId)}/search?q=${encodeURIComponent(trimmed)}`,
        hitsSchema,
      ),
    enabled: trimmed !== "",
  });
}

/** The current note and its neighbours. */
export function useNoteGraph(workspaceId: string, path: string | undefined) {
  return useQuery({
    queryKey: ["library", workspaceId, "graph", path],
    queryFn: () =>
      api(
        `${base(workspaceId)}/graph?path=${encodeURIComponent(path ?? "")}`,
        libraryGraphSchema,
      ),
    enabled: path !== undefined && path !== "",
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({
      queryKey: ["library", workspaceId],
    });
  };
}

/** Creates or replaces a note, then refreshes every library view. */
export function useSaveNote(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (input: { path: string; body: string; create?: boolean }) =>
      api(noteUrl(workspaceId, input.path), noteSummarySchema, {
        method: "PUT",
        body: { body: input.body, ...(input.create && { create: true }) },
      }),
    onSettled: refresh,
  });
}

export function useRenameNote(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (input: { from: string; to: string }) =>
      apiVoid(`${base(workspaceId)}/rename`, {
        method: "POST",
        body: input,
      }),
    onSettled: refresh,
  });
}

/** Sends a note to the trash. */
export function useRemoveNote(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (path: string) =>
      apiVoid(noteUrl(workspaceId, path), { method: "DELETE" }),
    onSettled: refresh,
  });
}
