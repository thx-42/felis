import type { CreateProject, Project } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ApiError } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
import { projectRequests, useProjectsOf } from "../projects/queries.ts";

export type MacWorkspace = { id: string; name: string };

/** What the page does with the projects its folders are, wherever they live. */
export type MacProjects = {
  /** Where a folder can be opened: asked when there are several. */
  workspaces: readonly MacWorkspace[];
  /** The workspace of a folder's project; undefined once it is gone. */
  workspaceOf: (projectId: string) => MacWorkspace | undefined;
  createProject: (workspaceId: string, body: CreateProject) => Promise<Project>;
  deleteProject: (projectId: string) => Promise<void>;
  startProject: (workspaceId: string, projectId: string) => Promise<void>;
  onOpenProject: (workspaceId: string, projectId: string) => void;
};

export function useMacProjects(): MacProjects {
  const workspaces = useMe().data?.workspaces ?? [];
  const projects = useProjectsOf(workspaces.map(({ id }) => id));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const changed = () =>
    queryClient.invalidateQueries({ queryKey: ["projects"] });
  return {
    workspaces,
    workspaceOf: (projectId) => {
      const found = projects.find((project) => project.id === projectId);
      return workspaces.find(({ id }) => id === found?.workspaceId);
    },
    createProject: async (workspaceId, body) => {
      const project = await projectRequests.create(workspaceId, body);
      await changed();
      return project;
    },
    /** A project already gone from the instance only needs forgetting here. */
    deleteProject: async (projectId) => {
      const found = projects.find((project) => project.id === projectId);
      if (found === undefined) return;
      try {
        await projectRequests.remove(found.workspaceId, found);
      } catch (failure) {
        if (!(failure instanceof ApiError && failure.status === 404)) {
          throw failure;
        }
      }
      await changed();
    },
    startProject: async (workspaceId, projectId) => {
      try {
        await projectRequests.power(workspaceId, projectId, "start");
      } finally {
        await changed();
      }
    },
    onOpenProject: (workspaceId, projectId) =>
      void navigate({
        to: "/w/$workspaceId/code",
        params: { workspaceId },
        search: { project: projectId },
      }),
  };
}
