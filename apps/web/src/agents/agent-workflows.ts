import type { WorkflowDetail, WorkflowGraph } from "@felis/shared";
import { workflowDetailSchema, workflowsSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/workflows`;

/** The steps an agent does itself, or that run on its computer. */
const roles = ["agent", "computer"] as const;

function usesAgent(graph: WorkflowGraph, handle: string): boolean {
  return graph.nodes.some(({ config }) =>
    roles.some((role) => Reflect.get(config, role) === handle),
  );
}

/** The same graph, with another agent wherever this one was. */
export function handOver(
  graph: WorkflowGraph,
  from: string,
  to: string,
): WorkflowGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      const config = { ...node.config };
      for (const role of roles) {
        if (Reflect.get(config, role) === from) Reflect.set(config, role, to);
      }
      return { ...node, config } as typeof node;
    }),
  };
}

/** The automations of a space that need this agent. */
export function useAgentWorkflows(workspaceId: string, handle: string) {
  return useQuery({
    queryKey: ["workflows", workspaceId, "of-agent", handle],
    queryFn: async () => {
      const { workflows } = await api(base(workspaceId), workflowsSchema);
      const all = await Promise.all(
        workflows.map(({ id }) =>
          api(
            `${base(workspaceId)}/${encodeURIComponent(id)}`,
            workflowDetailSchema,
          ),
        ),
      );
      return all.filter(({ graph }) => usesAgent(graph, handle));
    },
  });
}

/** Gives them to another agent, one after the other: trying again is safe. */
export function useHandOver(workspaceId: string, from: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      workflows: readonly WorkflowDetail[];
      to: string;
    }) => {
      for (const one of input.workflows) {
        await api(
          `${base(workspaceId)}/${encodeURIComponent(one.id)}`,
          workflowDetailSchema,
          {
            method: "PUT",
            body: {
              name: one.name,
              description: one.description,
              active: one.active,
              baseUpdatedAt: one.updatedAt,
              graph: handOver(one.graph, from, input.to),
            },
          },
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["workflow"] });
      return queryClient.invalidateQueries({ queryKey: ["workflows"] });
    },
  });
}
