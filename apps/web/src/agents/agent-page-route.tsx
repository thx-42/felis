import { type AnyRoute, createRoute, useParams } from "@tanstack/react-router";
import { AgentPage } from "../lazy-pages.ts";

/** `/agents/:id/page`: what the agent draws, its numbers and the way to ask it. */
export function agentPageRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/agents/$agentId/page",
    component: function AgentPageRoute() {
      const { agentId } = useParams({ strict: false });
      return agentId === undefined ? null : <AgentPage agentId={agentId} />;
    },
  });
}
