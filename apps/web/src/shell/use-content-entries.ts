import {
  artifactSummarySchema,
  cardIndexSchema,
  plannedEventsSchema,
  projectsSchema,
  sessionsSchema,
  z,
} from "@felis/shared";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { notesSchema } from "../library/queries.ts";
import {
  type Content,
  contentEntries,
  contentKinds,
} from "./content-entries.ts";
import type { SearchEntry } from "./search-entries.ts";

const artifactsSchema = z.object({
  artifacts: z.array(artifactSummarySchema),
});

/** One workspace's lists, under the keys its own pages use. */
function queriesOf(id: string, enabled: boolean) {
  const base = `/api/workspaces/${encodeURIComponent(id)}`;
  const read = <T>(key: unknown[], queryFn: () => Promise<T>) => ({
    queryKey: key,
    queryFn,
    enabled,
    staleTime: 30_000,
  });
  return [
    read(["sessions", id, "", "", ""], async () => ({
      sessions: (await api(`${base}/sessions?`, sessionsSchema)).sessions,
    })),
    read(["projects", id], () => api(`${base}/projects`, projectsSchema)),
    read(["card-index", id], () => api(`${base}/cards`, cardIndexSchema)),
    read(["agenda", id, "events"], () =>
      api(`${base}/planned-events`, plannedEventsSchema),
    ),
    read(["artifacts", id], () => api(`${base}/artifacts`, artifactsSchema)),
    read(["library", id, "notes"], () =>
      api(`${base}/library/notes`, notesSchema),
    ),
  ];
}

/** The lists the six queries of a workspace answered, in their order. */
function contentOf(data: unknown[]): Partial<Content> {
  const [sessions, projects, cards, events, artifacts, notes] = data as [
    z.infer<typeof sessionsSchema> | undefined,
    z.infer<typeof projectsSchema> | undefined,
    z.infer<typeof cardIndexSchema> | undefined,
    z.infer<typeof plannedEventsSchema> | undefined,
    z.infer<typeof artifactsSchema> | undefined,
    z.infer<typeof notesSchema> | undefined,
  ];
  return {
    sessions: sessions?.sessions ?? [],
    projects: projects?.projects ?? [],
    tasks: cards?.cards ?? [],
    agenda: events?.events ?? [],
    artifacts: artifacts?.artifacts ?? [],
    notes: notes?.notes ?? [],
  };
}

/** Everything the workspaces hold, read while the search is open. */
export function useContentEntries(
  workspaces: readonly { id: string; name: string }[],
  enabled: boolean,
): SearchEntry[] {
  const { t } = useTranslation("shell");
  const data = useQueries({
    queries: workspaces.flatMap((entry) => queriesOf(entry.id, enabled)),
    combine: (results) => results.map((result) => result.data),
  });
  const labels = Object.fromEntries(
    contentKinds.map((kind) => [kind, t(`search.groups.${kind}`)]),
  ) as Record<(typeof contentKinds)[number], string>;
  const each = data.length / Math.max(1, workspaces.length);
  return workspaces.flatMap((workspace, index) =>
    contentEntries(
      workspace,
      contentOf(data.slice(index * each, (index + 1) * each)),
      labels,
    ),
  );
}
