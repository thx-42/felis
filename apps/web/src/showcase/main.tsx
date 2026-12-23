import "./install.ts";
import "../theme/app.css";
import "../i18n/i18n.ts";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { watchDevice } from "../kit/device.ts";
import { queryClient } from "../lib/query-client.ts";
import { router as appRouter } from "../router.tsx";
import { applyTextSize, readTextSize } from "../theme/text-size.ts";
import { applyThemeChoice, readThemeChoice } from "../theme/theme.ts";
import { announceBlocked, ShowcaseNotice } from "./notice.tsx";

watchDevice(document.documentElement);
applyThemeChoice(
  readThemeChoice(localStorage),
  document.documentElement,
  localStorage,
);
applyTextSize(
  readTextSize(localStorage),
  document.documentElement,
  localStorage,
);
const start = new URLSearchParams(location.search).get("at") ?? "/";
const router = createRouter({
  routeTree: appRouter.routeTree,
  history: createMemoryHistory({ initialEntries: [start] }),
});
// Settings change real things: the demo shows a notice and stays where it was.
router.history.block({
  enableBeforeUnload: false,
  blockerFn: ({ nextLocation }) => {
    if (!/\/settings(\/|$)/.test(nextLocation.pathname)) return false;
    announceBlocked();
    return true;
  },
});
createRoot(document.getElementById("root") as HTMLElement).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
    <ShowcaseNotice />
  </QueryClientProvider>,
);
