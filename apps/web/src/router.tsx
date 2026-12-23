import { agentsSchema, meSchema } from "@felis/shared";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useParams,
} from "@tanstack/react-router";
import { type ReactNode, Suspense } from "react";
import { z } from "zod";
import { agentSearchSchema } from "./agents/agent-tabs.tsx";
import { AppLayout } from "./app-views/app-layout.tsx";
import { NotFoundScreen, RouteErrorScreen } from "./app-views/error-screen.tsx";
import { ThreadView, threadSearchSchema } from "./app-views/thread-view.tsx";
import { WorkspaceHome } from "./app-views/workspace-home.tsx";
import {
  artifactsRoute,
  makingRoute,
  publicArtifactRoute,
} from "./artifacts/routes.tsx";
import { deviceRoute } from "./auth/device-page.tsx";
import { tokenFromHash } from "./auth/hash-token.ts";
import { InstallPage } from "./auth/install-page.tsx";
import { loginRoute } from "./auth/login-page.tsx";
import { RecoveryPage } from "./auth/recovery-page.tsx";
import { requireSession } from "./auth/require-session.ts";
import { boardSearchSchema } from "./board/board-search.ts";
import { codeRoute } from "./code/routes.tsx";
import {
  AgendaPage,
  AgentEditPage,
  AgentTalksPage,
  agentTalksSearchSchema,
  GoalPage,
  LibraryPage,
  librarySearchSchema,
  SafePage,
  SettingsScreen,
  TasksPage,
  TeamFrame,
  TeamOrgPage,
  WorkflowsPage,
  workflowsSearchSchema,
} from "./lazy-pages.ts";
import { api } from "./lib/api.ts";
import { queryClient } from "./lib/query-client.ts";
import {
  manageRoutes,
  movedSearchSchema,
  toWorkspaceSettings,
} from "./manage/routes.tsx";
import { onboardingRoutes } from "./onboarding/routes.tsx";
import { panelRoute } from "./panel/route.tsx";
import { peopleRoute } from "./people/routes.tsx";
import { projectsRoute } from "./projects/routes.tsx";
import { meSearchSchema } from "./settings/settings-sections.ts";
import {
  agentsListRoute,
  messagesRoute,
  todayRoute,
} from "./shell/list-routes.tsx";
import { toolRoutes } from "./shell/tool-routes.tsx";
import { statusRoute } from "./status/routes.tsx";

function AgentDetailRoute() {
  const { agentId } = useParams({ strict: false });
  const { tab, note } = agentDetailRoute.useSearch();
  if (agentId === undefined) return null;
  return <AgentEditPage agentId={agentId} tab={tab ?? "profile"} note={note} />;
}

function ThreadRoute() {
  const { workspaceId, threadId } = useParams({ strict: false });
  if (workspaceId === undefined || threadId === undefined) return null;
  return <ThreadView workspaceId={workspaceId} threadId={threadId} />;
}

function AgentTalksRoute() {
  const { workspaceId } = useParams({ strict: false });
  const { thread } = agentTalksRoute.useSearch();
  if (workspaceId === undefined) return null;
  return (
    <TeamFrame workspaceId={workspaceId}>
      <AgentTalksPage workspaceId={workspaceId} thread={thread} />
    </TeamFrame>
  );
}

function LibraryRoute() {
  const { workspaceId } = useParams({ strict: false });
  const { tab, note, file, agent, skill, q } = libraryRoute.useSearch();
  return workspaceId === undefined ? null : (
    <LibraryPage
      workspaceId={workspaceId}
      tab={tab ?? (note ? "notes" : skill ? "skills" : "files")}
      note={note}
      file={file}
      agent={agent}
      skill={skill}
      q={q}
    />
  );
}

/** A page that needs only its workspace from the address. */
function inWorkspace(Page: (props: { workspaceId: string }) => ReactNode) {
  return function WorkspacePageRoute() {
    const { workspaceId } = useParams({ strict: false });
    return workspaceId === undefined ? null : (
      <Page workspaceId={workspaceId} />
    );
  };
}

/** A workspace page; its own search parameters, if any, it reads itself. */
function workspacePage<T extends string>(
  path: T,
  Page: (props: { workspaceId: string }) => ReactNode,
  search?: { parse: (value: unknown) => object },
) {
  return createRoute({
    getParentRoute: () => appRoute,
    path,
    ...(search && { validateSearch: (value) => search.parse(value) }),
    component: inWorkspace(Page),
  });
}

function WorkflowsRoute() {
  const { workspaceId } = useParams({ strict: false });
  const { id } = workflowsRoute.useSearch();
  if (workspaceId === undefined) return null;
  return <WorkflowsPage workspaceId={workspaceId} id={id} />;
}

const rootRoute = createRootRoute({
  component: () => (
    <Suspense fallback={null}>
      <Outlet />
    </Suspense>
  ),
});

/** Every app route requires a session; install, login and recovery do not. */
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: requireSession,
  component: AppLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/",
  beforeLoad: async () => {
    const me = await queryClient.ensureQueryData({
      queryKey: ["me"],
      queryFn: () => api("/api/me", meSchema),
    });
    const first = me.workspaces[0];
    if (first === undefined) {
      // Without a workspace: the first run, unless it ended without one.
      const { agents } = await api("/api/agents", agentsSchema);
      throw redirect({ to: agents.length > 0 ? "/messages" : "/welcome/me" });
    }
    throw redirect({
      to: "/w/$workspaceId",
      params: { workspaceId: first.id },
    });
  },
});

const workspaceRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/w/$workspaceId",
  component: inWorkspace(WorkspaceHome),
});

const threadRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/w/$workspaceId/t/$threadId",
  validateSearch: (search) => threadSearchSchema.parse(search),
  component: ThreadRoute,
});

const workflowsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/w/$workspaceId/workflows",
  validateSearch: (search) => workflowsSearchSchema.parse(search),
  component: WorkflowsRoute,
});

function GoalRoute() {
  const { workspaceId, goalId } = useParams({ strict: false });
  if (workspaceId === undefined || goalId === undefined) return null;
  return <GoalPage key={goalId} workspaceId={workspaceId} goalId={goalId} />;
}

const goalRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/w/$workspaceId/goals/$goalId",
  component: GoalRoute,
});

const agentTalksRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/w/$workspaceId/agent-talks",
  validateSearch: (search) => agentTalksSearchSchema.parse(search),
  component: AgentTalksRoute,
});

const libraryRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/w/$workspaceId/library",
  validateSearch: (search) => librarySearchSchema.parse(search),
  component: LibraryRoute,
});

const boardRoute = workspacePage(
  "/w/$workspaceId/tasks",
  TasksPage,
  boardSearchSchema,
);
const safeRoute = workspacePage("/w/$workspaceId/safe", SafePage);
const agendaRoute = workspacePage("/w/$workspaceId/agenda", AgendaPage);
const orgRoute = workspacePage("/w/$workspaceId/org", TeamOrgPage);

const agentDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/agents/$agentId",
  validateSearch: (search) => agentSearchSchema.parse(search),
  component: AgentDetailRoute,
});

const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/settings",
  validateSearch: (search) =>
    z.union([movedSearchSchema, meSearchSchema]).parse(search),
  beforeLoad: ({ search, location }) =>
    toWorkspaceSettings(search, location.searchStr),
  component: SettingsScreen,
});

const installationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/setup",
  component: () => <InstallPage token={tokenFromHash(window.location.hash)} />,
});

const recoveryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/recovery",
  component: () => <RecoveryPage token={tokenFromHash(window.location.hash)} />,
});

const routeTree = rootRoute.addChildren([
  appRoute.addChildren([
    indexRoute,
    workspaceRoute,
    threadRoute,
    workflowsRoute,
    agentTalksRoute,
    orgRoute,
    agendaRoute,
    boardRoute,
    goalRoute,
    libraryRoute,
    peopleRoute(appRoute),
    ...toolRoutes(appRoute),
    statusRoute(appRoute),
    artifactsRoute(appRoute),
    makingRoute(appRoute),
    ...projectsRoute(appRoute),
    codeRoute(appRoute),
    safeRoute,
    messagesRoute(appRoute),
    todayRoute(appRoute),
    agentsListRoute(appRoute),
    agentDetailRoute,
    settingsRoute,
    ...manageRoutes(appRoute),
    deviceRoute(appRoute),
  ]),
  panelRoute(rootRoute),
  onboardingRoutes(rootRoute),
  publicArtifactRoute(rootRoute),
  installationRoute,
  recoveryRoute,
  loginRoute(rootRoute),
]);

export const router = createRouter({
  routeTree,
  defaultErrorComponent: RouteErrorScreen,
  defaultNotFoundComponent: NotFoundScreen,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
