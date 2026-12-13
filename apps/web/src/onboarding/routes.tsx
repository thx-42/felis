import {
  type AnyRoute,
  createRoute,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { authClient } from "../auth/client.ts";
import { BirthPage } from "../birth/birth-page.tsx";
import { AgentPage } from "./agent-page.tsx";
import { ProfilePage } from "./profile-page.tsx";
import { FirstProvidersPage, ProvidersPage } from "./providers-page.tsx";
import { WorkspacePage } from "./workspace-page.tsx";

/** First-run screens: session required, but no app shell around them. */
export function onboardingRoutes<Parent extends AnyRoute>(parent: Parent) {
  const layout = createRoute({
    getParentRoute: () => parent,
    id: "onboarding",
    beforeLoad: async () => {
      const session = await authClient.getSession();
      if (!session.data) throw redirect({ to: "/login" });
    },
    component: () => <Outlet />,
  });
  const page = <Path extends string>(path: Path, component: () => ReactNode) =>
    createRoute({
      getParentRoute: () => layout,
      path,
      component,
    });
  return layout.addChildren([
    page("/welcome", FirstProvidersPage),
    page("/welcome/me", ProfilePage),
    page("/welcome/workspace", WorkspacePage),
    page("/welcome/$workspaceId/providers", ProvidersPage),
    page("/welcome/$workspaceId/agent", AgentPage),
    page("/welcome/$workspaceId/birth/$threadId", BirthPage),
  ]);
}
