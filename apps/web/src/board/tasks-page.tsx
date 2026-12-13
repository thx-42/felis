import { GoalsPage } from "../goals/goals-page.tsx";
import { BoardPage } from "./board-page.tsx";
import { useTasksView } from "./board-search.ts";

/** What the agents are after, and the humans' own board beside it (D-233). */
export function TasksPage({ workspaceId }: { workspaceId: string }) {
  return useTasksView() === "goals" ? (
    <GoalsPage workspaceId={workspaceId} />
  ) : (
    <BoardPage workspaceId={workspaceId} />
  );
}
