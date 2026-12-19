import { useParams } from "@tanstack/react-router";
import { Today } from "./today.tsx";

export function TodayPage() {
  const { workspaceId } = useParams({ strict: false });
  return workspaceId ? <Today workspaceId={workspaceId} /> : null;
}
