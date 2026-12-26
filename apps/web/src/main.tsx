import "./lib/zod-csp.ts";
import "./theme/app.css";
import "./i18n/i18n.ts";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { AppErrorBoundary } from "./app-views/error-screen.tsx";
import { watchDevice } from "./kit/device.ts";
import { queryClient } from "./lib/query-client.ts";
import { watchStaleFiles } from "./lib/stale-app.ts";
import { router } from "./router.tsx";
import { applyTextSize, readTextSize } from "./theme/text-size.ts";
import { applyThemeChoice, readThemeChoice } from "./theme/theme.ts";

// iOS can still magnify a focused field at 16px. Safari keeps pinch zoom
// available with this limit, unlike browsers on other platforms.
if (
  CSS.supports("-webkit-touch-callout", "none") &&
  navigator.maxTouchPoints > 0
) {
  const viewport = document.querySelector<HTMLMetaElement>(
    'meta[name="viewport"]',
  );
  if (viewport) viewport.content += ", maximum-scale=1";
}

watchStaleFiles();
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

const root = document.getElementById("root");
if (!root) throw new Error("Add the #root element to index.html.");
createRoot(root).render(
  <AppErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </AppErrorBoundary>,
);
