import {
  type CreateGoal,
  type GoalDetail,
  goalDetailSchema,
  goalDraftSchema,
  type UpdateGoal,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const root = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/goals`;
const goalKey = (workspaceId: string, goalId: string) => [
  "goal",
  workspaceId,
  goalId,
];

const over = ["done", "refused", "stopped"];

/** A goal, read often while it goes on: its agents work without any click. */
export function useGoal(workspaceId: string, goalId: string) {
  return useQuery({
    queryKey: goalKey(workspaceId, goalId),
    queryFn: () =>
      api(
        `${root(workspaceId)}/${encodeURIComponent(goalId)}`,
        goalDetailSchema,
      ),
    refetchInterval: ({ state }) =>
      over.includes(state.data?.parts[0]?.status ?? "") ? 15_000 : 3_000,
  });
}

/** The goal's name, for the tab that shows it. */
export function useGoalTitle(
  place: { workspaceId: string; goalId: string } | undefined,
): string | undefined {
  return useQuery({
    queryKey: goalKey(place?.workspaceId ?? "", place?.goalId ?? ""),
    queryFn: () =>
      api(
        `${root(place?.workspaceId ?? "")}/${encodeURIComponent(place?.goalId ?? "")}`,
        goalDetailSchema,
      ),
    enabled: place !== undefined,
    select: (goal) => goal.parts[0]?.title,
  }).data;
}

export type GoalAction =
  | { kind: "change"; body: UpdateGoal }
  | { kind: "launch"; always: boolean }
  | { kind: "refuse" | "pause" | "stop" }
  | { kind: "resume"; addTurns?: number }
  | { kind: "say" | "reopen"; body: string };

function request(path: string, action: GoalAction): Promise<GoalDetail> {
  const send = (step: string, body: unknown = {}) =>
    api(`${path}/${step}`, goalDetailSchema, { body });
  switch (action.kind) {
    case "change":
      return api(path, goalDetailSchema, {
        method: "PATCH",
        body: action.body,
      });
    case "launch":
      return send("launch", { always: action.always });
    case "resume":
      return send(
        "resume",
        action.addTurns === undefined ? {} : { addTurns: action.addTurns },
      );
    case "say":
      return send("messages", { body: action.body });
    case "reopen":
      return send("reopen", { body: action.body });
    default:
      return send(action.kind);
  }
}

/** What a human does to a goal; the answer is the goal as it is now. */
export function useGoalAction(workspaceId: string, goalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: GoalAction) =>
      request(`${root(workspaceId)}/${encodeURIComponent(goalId)}`, action),
    onSuccess: (goal) => {
      queryClient.setQueryData(goalKey(workspaceId, goalId), goal);
      return Promise.all(
        ["board", "board-card"].map((name) =>
          queryClient.invalidateQueries({ queryKey: [name, workspaceId] }),
        ),
      );
    },
  });
}

/** Criteria written by the agent's model, from what the card says. */
export function useDraftGoal(workspaceId: string) {
  return useMutation({
    mutationFn: (body: { text: string; agentMemberId: string }) =>
      api(`${root(workspaceId)}/draft`, goalDraftSchema, { body }),
  });
}

export function useCreateGoal(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateGoal) =>
      api(root(workspaceId), goalDetailSchema, { body }),
    onSuccess: () =>
      Promise.all(
        ["board", "board-card"].map((name) =>
          queryClient.invalidateQueries({ queryKey: [name, workspaceId] }),
        ),
      ),
  });
}
