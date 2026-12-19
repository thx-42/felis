import { type AnyRoute, createRoute } from "@tanstack/react-router";
import { AgentsPage } from "../agents/agents-page.tsx";
import { MessagesPage } from "../dms/messages-page.tsx";

/** `/messages`: the private conversations, inside the app. */
export function messagesRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/messages",
    component: MessagesPage,
  });
}

/** `/agents`: one's agents, inside the app. */
export function agentsListRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/agents",
    component: AgentsPage,
  });
}
