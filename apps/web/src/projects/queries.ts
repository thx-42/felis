import {
  type CreateProject,
  type Machine,
  machinesSchema,
  type Project,
  type ProjectSampleRange,
  projectActivitySchema,
  projectSamplesSchema,
  projectSchema,
  projectsSchema,
  type UpdateProject,
  z,
} from "@felis/shared";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ApiError, api, apiVoid } from "../lib/api.ts";

const powerReplySchema = z.object({ project: projectSchema });

const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects`;

const projectsQuery = (workspaceId: string) => ({
  queryKey: ["projects", workspaceId],
  queryFn: () => api(base(workspaceId), projectsSchema),
  enabled: workspaceId !== "",
});

export function useProjects(workspaceId: string) {
  return useQuery(projectsQuery(workspaceId));
}

/** The projects of several workspaces, once each list is there. */
export function useProjectsOf(workspaceIds: readonly string[]): Project[] {
  const results = useQueries({ queries: workspaceIds.map(projectsQuery) });
  return results.flatMap((result) => result.data?.projects ?? []);
}

/** The same changes as the hooks below, the workspace known only on asking. */
export const projectRequests = {
  create: (workspaceId: string, body: CreateProject) =>
    api(base(workspaceId), projectSchema, { method: "POST", body }),
  power: (workspaceId: string, projectId: string, action: "start" | "stop") =>
    api(
      `${base(workspaceId)}/${encodeURIComponent(projectId)}/${action}`,
      powerReplySchema,
      { method: "POST", body: {} },
    ),
  remove: (workspaceId: string, project: { id: string; name: string }) =>
    apiVoid(`${base(workspaceId)}/${encodeURIComponent(project.id)}`, {
      method: "DELETE",
      body: { confirm: project.name },
    }),
};

/** The environment's readings of a range; a running project adds one a minute. */
export function useProjectSamples(
  workspaceId: string,
  projectId: string,
  range: ProjectSampleRange,
) {
  return useQuery({
    queryKey: ["projects", workspaceId, projectId, "samples", range],
    queryFn: () =>
      api(
        `${base(workspaceId)}/${encodeURIComponent(projectId)}/samples?range=${range}`,
        projectSamplesSchema,
      ),
    refetchInterval: 60_000,
  });
}

/** Day by day, six months: messages, turns, tokens, work and lines of code. */
export function useProjectActivity(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: ["projects", workspaceId, projectId, "activity"],
    queryFn: () =>
      api(
        `${base(workspaceId)}/${encodeURIComponent(projectId)}/activity`,
        projectActivitySchema,
      ),
    refetchInterval: 120_000,
  });
}

/**
 * The machines of the instance. Only an administrator may list them: for
 * anyone else the list is empty, and projects run on this server.
 */
type MachineList = z.infer<typeof machinesSchema>;

const machinesOf = (list: MachineList): Machine[] => list.machines;
const hostOf = (list: MachineList): string | null => list.hostDeviceId;

function useMachineReport<T>(select: (list: MachineList) => T) {
  return useQuery({
    queryKey: ["machines"],
    queryFn: async (): Promise<MachineList> => {
      try {
        return await api("/api/instance/machines", machinesSchema);
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          return { machines: [], hostDeviceId: null };
        }
        throw error;
      }
    },
    select,
  });
}

export function useMachines() {
  return useMachineReport(machinesOf);
}

/** The paired computer this server runs on, on the Mac app (D-289). */
export function useHostDeviceId(): string | null {
  return useMachineReport(hostOf).data ?? null;
}

export function useCreateProject(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProject) =>
      projectRequests.create(workspaceId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["projects", workspaceId],
      });
    },
  });
}

function useInvalidate(workspaceId: string) {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: ["projects", workspaceId] });
}

function usePower(workspaceId: string, action: "start" | "stop") {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (projectId: string) =>
      projectRequests.power(workspaceId, projectId, action),
    onSettled: invalidate,
  });
}

export const useStartProject = (workspaceId: string) =>
  usePower(workspaceId, "start");

export const useStopProject = (workspaceId: string) =>
  usePower(workspaceId, "stop");

export function useUpdateProject(workspaceId: string, projectId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (body: UpdateProject) =>
      api(
        `${base(workspaceId)}/${encodeURIComponent(projectId)}`,
        projectSchema,
        {
          method: "PATCH",
          body,
        },
      ),
    onSuccess: invalidate,
  });
}

function useLifecycle(workspaceId: string, action: "archive" | "restore") {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (projectId: string) =>
      api(
        `${base(workspaceId)}/${encodeURIComponent(projectId)}/${action}`,
        powerReplySchema,
        { method: "POST", body: {} },
      ),
    onSuccess: invalidate,
  });
}

export const useArchiveProject = (workspaceId: string) =>
  useLifecycle(workspaceId, "archive");

export const useRestoreProject = (workspaceId: string) =>
  useLifecycle(workspaceId, "restore");

/** Deletes a project; the server wants its exact name as confirmation. */
export function useDeleteProject(workspaceId: string) {
  const invalidate = useInvalidate(workspaceId);
  return useMutation({
    mutationFn: (project: { id: string; name: string }) =>
      projectRequests.remove(workspaceId, project),
    onSuccess: invalidate,
  });
}
