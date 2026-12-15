import "./lib/zod-csp.ts";
import "./theme/app.css";
import "./i18n/i18n.ts";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { AppErrorBoundary } from "./app-views/error-screen.tsx";
import { queryClient } from "./lib/query-client.ts";
import { router } from "./router.tsx";
import { applyThemeChoice, readThemeChoice } from "./theme/theme.ts";

applyThemeChoice(
  readThemeChoice(localStorage),
  document.documentElement,
  localStorage,
);

const root = document.getElementById("root");
if (!root) throw new Error("Add the #root element to index.html.");
createRoot(root).render(
  <AppErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </AppErrorBoundary>,
);
