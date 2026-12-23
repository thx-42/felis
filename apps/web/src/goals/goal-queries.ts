import {
  type CreateGoal,
  type GoalDetail,
  goalDetailSchema,
  goalDraftSchema,
  goalListSchema,
  type HandOverGoal,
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

/** Under « goal », so that whatever tells a goal changed refreshes it too. */
const listKey = (workspaceId: string) => ["goal", "list", workspaceId];

/** Every goal of the workspace, for its page and the count beside its name. */
export function useGoals(workspaceId: string, every = 3_000) {
  return useQuery({
    queryKey: listKey(workspaceId),
    queryFn: () => api(root(workspaceId), goalListSchema),
    refetchInterval: every,
  });
}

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

/** A goal launched or stopped takes its card, or gives it back. */
const touched = (workspaceId: string) => [
  listKey(workspaceId),
  ["board", workspaceId],
  ["board-card", workspaceId],
];

export type GoalAction =
  | { kind: "change"; body: UpdateGoal }
  | { kind: "handOver"; body: HandOverGoal }
  | { kind: "launch"; always: boolean }
  | { kind: "refuse" | "pause" | "stop" }
  | { kind: "resume"; addTurns?: number }
  | { kind: "say" | "reopen"; body: string }
  | { kind: "decide"; agreementId: string };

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
    case "handOver":
      return send("handover", action.body);
    case "say":
      return send("messages", { body: action.body });
    case "reopen":
      return send("reopen", { body: action.body });
    case "decide":
      return send(
        `agreements/${encodeURIComponent(action.agreementId)}`,
        "decide",
      );
    default:
      return send(action.kind);
  }
}

export type GoalActionHook = ReturnType<typeof useGoalAction>;

/** What a human does to a goal; the answer is the goal as it is now. */
export function useGoalAction(workspaceId: string, goalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: GoalAction) =>
      request(`${root(workspaceId)}/${encodeURIComponent(goalId)}`, action),
    onSuccess: (goal) => {
      queryClient.setQueryData(goalKey(workspaceId, goalId), goal);
      return Promise.all(
        touched(workspaceId).map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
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
        touched(workspaceId).map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
