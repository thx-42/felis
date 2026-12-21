import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Rail } from "./rail.tsx";

test("shows the workspaces and marks only the active one", async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <Rail
          workspaces={[
            { id: "maison", name: "Maison", icon: "🏠" },
            { id: "boulot", name: "Boulot" },
          ]}
          activeWorkspaceId="boulot"
        />
      ),
    }),
  });
  await router.load();

  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  expect(html).toContain("🏠");
  expect(html).toContain('href="/w/maison"');
  expect(html).toContain('aria-label="Messages privés"');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  // One way to the private messages: no second button for the agents.
  expect(html).not.toContain('href="/agents"');
  // The "+" comes after the last workspace.
  expect(html.indexOf('aria-label="Nouvel espace de travail"')).toBeGreaterThan(
    html.indexOf('aria-label="Boulot"'),
  );
  expect(html).toMatch(/aria-label="Boulot"[^>]*aria-current="page"/);
  // Tiles scroll inside the rail, with no visible scrollbar.
  const scroll = html.indexOf("data-rail-scroll");
  const scrollTag = html.slice(scroll, html.indexOf(">", scroll));
  expect(scrollTag).toContain("overflow-y-auto");
  expect(scrollTag).toContain("[scrollbar-width:none]");
  expect(scroll).toBeLessThan(html.indexOf('href="/w/maison"'));
});
