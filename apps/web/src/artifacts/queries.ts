import {
  type ArtifactFile,
  type ArtifactVisibility,
  artifactFileSchema,
  artifactKindSchema,
  artifactListSchema,
  artifactSummarySchema,
  artifactVisibilitySchema,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

const viewSchema = z.object({
  artifact: artifactSummarySchema,
  version: z.number().int().positive(),
  versions: z.array(
    z.object({
      number: z.number().int().positive(),
      authorMemberId: z.string().nullable(),
      createdAt: z.number(),
    }),
  ),
  contentUrl: z.string(),
  /** Whether the reader may change it. */
  mayEdit: z.boolean(),
});
export type ArtifactView = z.infer<typeof viewSchema>;

/** What a preview needs: the panel's view and the public page's both fit. */
export type Previewable = {
  artifact: {
    id: string;
    slug: string;
    kind: "app" | "design";
    title: string;
    authorMemberId?: string | null;
  };
  contentUrl: string;
  /** The version shown, when the view knows it. */
  version?: number;
};

const publicSchema = z.object({
  artifact: z.object({
    id: z.string(),
    slug: z.string(),
    kind: artifactKindSchema,
    title: z.string(),
    version: z.number(),
    visibility: artifactVisibilitySchema,
  }),
  signedIn: z.boolean(),
  place: z
    .object({ workspaceId: z.string(), threadId: z.string().nullable() })
    .nullable(),
  contentUrl: z.string(),
});
export type PublicArtifact = z.infer<typeof publicSchema>;

const one = encodeURIComponent;

/** One artifact at a version (the latest without one), for its panel. */
export function useArtifact(id: string, version?: number | undefined) {
  return useQuery({
    queryKey: ["artifact", id, version ?? "latest"],
    queryFn: () =>
      api(
        `/api/artifacts/${one(id)}${version === undefined ? "" : `?version=${version}`}`,
        viewSchema,
      ),
  });
}

const dataRowSchema = z.object({
  scope: z.enum(["shared", "me"]),
  key: z.string(),
  value: z.json(),
});
export type ArtifactDataRow = z.infer<typeof dataRowSchema>;

/** What an app keeps with felis.storage: its shared shelf and the viewer's own. */
export function useArtifactData(id: string) {
  return useQuery({
    queryKey: ["artifact-data", id],
    queryFn: () =>
      api(
        `/api/artifacts/${encodeURIComponent(id)}/data`,
        z.object({ rows: z.array(dataRowSchema) }),
      ),
  });
}

/** A version's files with their text, for the code view. */
export function useArtifactFiles(id: string, version: number, enabled = true) {
  return useQuery({
    queryKey: ["artifact-files", id, version],
    enabled,
    queryFn: () =>
      api(
        `/api/artifacts/${one(id)}/files?version=${version}`,
        z.object({ files: z.array(artifactFileSchema) }),
      ),
  });
}

export function useArtifacts(
  workspaceId: string | undefined,
  /** Read again on arrival, however recent the last answer is. */
  { fresh = false } = {},
) {
  return useQuery({
    queryKey: ["artifacts", workspaceId],
    enabled: workspaceId !== undefined,
    refetchOnMount: fresh ? "always" : true,
    queryFn: () =>
      api(
        `/api/workspaces/${one(workspaceId ?? "")}/artifacts`,
        artifactListSchema,
      ),
    // One being made turns into an artifact without this page being told.
    refetchInterval: (query) =>
      query.state.data?.making.some((entry) => entry.working) ? 5_000 : false,
  });
}

/** What `/a/<slug>` shows: no session needed for a public artifact. */
export function usePublicArtifact(slug: string) {
  return useQuery({
    queryKey: ["public-artifact", slug],
    retry: false,
    queryFn: () => api(`/api/public/artifacts/${one(slug)}`, publicSchema),
  });
}

function useRefresh() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["artifact"] }),
      client.invalidateQueries({ queryKey: ["artifacts"] }),
      client.invalidateQueries({ queryKey: ["public-artifact"] }),
    ]);
}

export function useChangeArtifact(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (change: { visibility?: ArtifactVisibility; title?: string }) =>
      api(`/api/artifacts/${one(id)}`, z.unknown(), {
        method: "PATCH",
        body: change,
      }),
    onSuccess: refresh,
  });
}

export function useRestoreArtifact(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (version: number) =>
      api(`/api/artifacts/${one(id)}/restore`, z.unknown(), {
        body: { version },
      }),
    onSuccess: refresh,
  });
}

/** Saves files rewritten by hand: a version, like an agent's. */
export function useSaveFiles(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (change: { version: number; files: ArtifactFile[] }) =>
      api(`/api/artifacts/${one(id)}/files`, z.unknown(), { body: change }),
    onSuccess: refresh,
  });
}

export function useDeleteArtifact(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: () => apiVoid(`/api/artifacts/${one(id)}`),
    onSuccess: refresh,
  });
}

/** Reloads an artifact everywhere it shows, after an agent changed it. */
export function useArtifactChanged() {
  return useRefresh();
}
