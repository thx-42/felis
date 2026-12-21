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
import { queryClient } from "../lib/query-client.ts";
import { router as appRouter } from "../router.tsx";

const start = new URLSearchParams(location.search).get("at") ?? "/";
const router = createRouter({
  routeTree: appRouter.routeTree,
  history: createMemoryHistory({ initialEntries: [start] }),
});
createRoot(document.getElementById("root") as HTMLElement).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
