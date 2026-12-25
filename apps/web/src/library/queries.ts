import {
  libraryGraphSchema,
  librarySearchHitSchema,
  noteSchema,
  noteSummarySchema,
  notesGraphSchema,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

export const notesSchema = z.object({ notes: z.array(noteSummarySchema) });
const hitsSchema = z.object({ hits: z.array(librarySearchHitSchema) });

/** Whose library a query reads: a workspace's, or a personal agent's. */
export type LibraryScope =
  | string
  | { kind: "workspace"; id: string }
  | { kind: "agent"; id: string };

export function scopeKey(scope: LibraryScope): readonly string[] {
  if (typeof scope === "string") return [scope];
  return scope.kind === "agent" ? ["agent", scope.id] : [scope.id];
}

export const base = (scope: LibraryScope): string => {
  const agent = typeof scope !== "string" && scope.kind === "agent";
  const id = typeof scope === "string" ? scope : scope.id;
  const kind = agent ? "agents" : "workspaces";
  return `/api/${kind}/${encodeURIComponent(id)}/library`;
};

const noteUrl = (scope: LibraryScope, path: string) =>
  `${base(scope)}/note?path=${encodeURIComponent(path)}`;

/** Every note of the library, as a flat list. */
export function useNotes(scope: LibraryScope) {
  return useQuery({
    queryKey: ["library", ...scopeKey(scope), "notes"],
    queryFn: () => api(`${base(scope)}/notes`, notesSchema),
  });
}

/**
 * The notes the # menu offers. Its own query, kept briefly: an agent writes
 * notes while a conversation is open, and the Library's own list (kept 30 s)
 * must not be the one that goes stale for it.
 */
export function useNoteChoices(scope: LibraryScope) {
  return useQuery({
    queryKey: ["library", ...scopeKey(scope), "note-choices"],
    queryFn: () => api(`${base(scope)}/notes`, notesSchema),
    staleTime: 5_000,
  });
}

/** One note, with its body, backlinks and resolved links. */
export function useNote(scope: LibraryScope, path: string | undefined) {
  return useQuery({
    queryKey: ["library", ...scopeKey(scope), "note", path],
    queryFn: () => api(noteUrl(scope, path ?? ""), noteSchema),
    enabled: path !== undefined && path !== "",
  });
}

/** Every note of the library, and the links between them. */
export function useNotesGraph(scope: LibraryScope) {
  return useQuery({
    queryKey: ["library", ...scopeKey(scope), "notes-graph"],
    queryFn: () => api(`${base(scope)}/notes/graph`, notesGraphSchema),
  });
}

/** Full-text search; silent while the query is empty. */
export function useNoteSearch(scope: LibraryScope, query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["library", ...scopeKey(scope), "search", trimmed],
    queryFn: () =>
      api(`${base(scope)}/search?q=${encodeURIComponent(trimmed)}`, hitsSchema),
    enabled: trimmed !== "",
  });
}

/** The current note and its neighbours. */
export function useNoteGraph(scope: LibraryScope, path: string | undefined) {
  return useQuery({
    queryKey: ["library", ...scopeKey(scope), "graph", path],
    queryFn: () =>
      api(
        `${base(scope)}/graph?path=${encodeURIComponent(path ?? "")}`,
        libraryGraphSchema,
      ),
    enabled: path !== undefined && path !== "",
  });
}

function useRefresh(scope: LibraryScope) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({
      queryKey: ["library", ...scopeKey(scope)],
    });
  };
}

/** Creates or replaces a note, then refreshes every library view. */
export function useSaveNote(scope: LibraryScope) {
  const refresh = useRefresh(scope);
  return useMutation({
    mutationFn: ({
      path,
      ...body
    }: {
      path: string;
      body: string;
      create?: boolean;
      /** The version the text was edited from. */
      unchangedSince?: string;
    }) => api(noteUrl(scope, path), noteSummarySchema, { method: "PUT", body }),
    onSettled: refresh,
  });
}

export function useRenameNote(scope: LibraryScope) {
  const refresh = useRefresh(scope);
  return useMutation({
    mutationFn: (input: { from: string; to: string }) =>
      apiVoid(`${base(scope)}/rename`, {
        method: "POST",
        body: input,
      }),
    onSettled: refresh,
  });
}

/** Sends a note to the trash. */
export function useRemoveNote(scope: LibraryScope) {
  const refresh = useRefresh(scope);
  return useMutation({
    mutationFn: (path: string) =>
      apiVoid(noteUrl(scope, path), { method: "DELETE" }),
    onSettled: refresh,
  });
}
