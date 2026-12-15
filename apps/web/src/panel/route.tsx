import { type AnyRoute, createRoute } from "@tanstack/react-router";
import { requireSession } from "../auth/require-session.ts";
import { PanelPage } from "./panel-page.tsx";

/** The Mac app's menu-bar panel: signed in, without the app around it (D-253). */
export function panelRoute<T extends AnyRoute>(rootRoute: T) {
  return createRoute({
    getParentRoute: () => rootRoute,
    path: "/panel",
    beforeLoad: requireSession,
    component: PanelPage,
  });
}
