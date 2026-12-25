import { type AnyRoute, createRoute, useParams } from "@tanstack/react-router";
import { InterfacesPage } from "../lazy-pages.ts";

function InterfacesRoute() {
  const { workspaceId } = useParams({ strict: false });
  return workspaceId === undefined ? null : (
    <InterfacesPage workspaceId={workspaceId} />
  );
}

/** `/w/<workspace>/interfaces`: what agents may draw, by example, and the ten rules. */
export function interfacesRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/interfaces",
    component: InterfacesRoute,
  });
}
