import {
  type Project,
  projectSetupSchema,
  projectsSchema,
} from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { useStartProject } from "../projects/queries.ts";
import { awake } from "./awake.ts";

/**
 * Before a message leaves: its project is turned on if it sleeps (slice 33).
 * `waking` while it is so; a failure is an error that says so.
 */
export function useAwake(workspaceId: string) {
  const { t } = useTranslation("projects");
  const client = useQueryClient();
  const start = useStartProject(workspaceId);
  const [waking, setWaking] = useState(false);
  /** `repository`: what follows needs it, as a branch of its own does. */
  const wake = async (
    project: Project,
    needs?: "repository",
  ): Promise<void> => {
    const base = `/api/workspaces/${encodeURIComponent(workspaceId)}/projects`;
    try {
      const outcome = await awake({
        read: async () => {
          const { projects } = await client.fetchQuery({
            queryKey: ["projects", workspaceId],
            queryFn: () => api(base, projectsSchema),
            staleTime: 0,
          });
          // Read anew each time: a page left open does not see its project doze off.
          const state =
            projects.find((entry) => entry.id === project.id)?.state ??
            "archived";
          setWaking(state !== "running");
          return state;
        },
        start: () => start.mutateAsync(project.id),
        prepared:
          needs &&
          (async () => {
            const setup = await api(
              `${base}/${encodeURIComponent(project.id)}/setup`,
              projectSetupSchema,
            );
            setWaking(setup.state === "preparing");
            return setup.state !== "preparing";
          }),
      });
      if (outcome !== "ready") {
        throw new Error(t(`code.wake.${outcome}`, { name: project.name }));
      }
    } finally {
      setWaking(false);
    }
  };
  return { waking, wake };
}
