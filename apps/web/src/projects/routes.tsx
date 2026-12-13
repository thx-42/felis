import {
  type AnyRoute,
  createRoute,
  Navigate,
  useParams,
} from "@tanstack/react-router";

/** The old Projects page: the code space holds it now (D-218). */
function ProjectsRoute() {
  const { workspaceId } = useParams({ strict: false });
  if (workspaceId === undefined) return null;
  return (
    <Navigate
      to="/w/$workspaceId/code"
      params={{ workspaceId }}
      search={{}}
      replace
    />
  );
}

/**
 * The old address of a project's IDE: the code space replaces it (D-185),
 * so links made before still lead somewhere.
 */
function IdeRoute() {
  const { workspaceId, projectId } = useParams({ strict: false });
  if (workspaceId === undefined || projectId === undefined) return null;
  return (
    <Navigate
      to="/w/$workspaceId/code"
      params={{ workspaceId }}
      search={{ project: projectId }}
      replace
    />
  );
}

/** Old addresses of the projects and of a project's IDE. */
export function projectsRoute<Parent extends AnyRoute>(parent: Parent) {
  const list = createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/projects",
    component: ProjectsRoute,
  });
  const ide = createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/projects/$projectId",
    component: IdeRoute,
  });
  return [list, ide] as const;
}
