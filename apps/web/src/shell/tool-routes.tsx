import {
  type AnyRoute,
  createRoute,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import { ComputersPage } from "../settings/computers-page.tsx";
import { ToolsPage } from "./tools-page.tsx";

function Tools() {
  const { workspaceId } = useParams({ strict: false });
  return workspaceId === undefined ? null : (
    <ToolsPage workspaceId={workspaceId} />
  );
}

function Computers() {
  const { workspaceId } = useParams({ strict: false });
  const navigate = useNavigate();
  return workspaceId === undefined ? null : (
    <ComputersPage
      workspaceId={workspaceId}
      onBack={() =>
        void navigate({ to: "/w/$workspaceId/tools", params: { workspaceId } })
      }
    />
  );
}

/** `/w/…/tools`, every tool of a space, and `/w/…/computers`, its agents' computers. */
export const toolRoutes = <Parent extends AnyRoute>(parent: Parent) =>
  [
    createRoute({
      getParentRoute: () => parent,
      path: "/w/$workspaceId/tools",
      component: Tools,
    }),
    createRoute({
      getParentRoute: () => parent,
      path: "/w/$workspaceId/computers",
      component: Computers,
    }),
  ] as const;
