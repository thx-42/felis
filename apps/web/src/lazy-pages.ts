import { lazy } from "react";
import { z } from "zod";

export const agentTalksSearchSchema = z.object({
  thread: z.string().optional().catch(undefined),
});
/** `role`: the one open in the roles' tab. */
export const teamSearchSchema = z.object({
  tab: z.enum(["roles"]).optional().catch(undefined),
  role: z.string().optional().catch(undefined),
});
export const workflowsSearchSchema = z.object({
  id: z.string().optional().catch(undefined),
});
export const librarySearchSchema = z.object({
  tab: z
    .enum([
      "notes",
      "files",
      "links",
      "dossiers",
      "memory",
      "skills",
      "sessions",
    ])
    .optional()
    .catch(undefined),
  note: z.string().optional().catch(undefined),
  file: z.string().optional().catch(undefined),
  agent: z.string().optional().catch(undefined),
  skill: z.string().optional().catch(undefined),
  q: z.string().optional().catch(undefined),
});

export const AgendaPage = lazy(() =>
  import("./agenda/agenda-page.tsx").then((m) => ({ default: m.AgendaPage })),
);
export const AgentTalksPage = lazy(() =>
  import("./agent-talks/agent-talks-page.tsx").then((m) => ({
    default: m.AgentTalksPage,
  })),
);
export const AgentPage = lazy(() =>
  import("./agents/agent-page.tsx").then((m) => ({ default: m.AgentPage })),
);
export const AgentEditPage = lazy(() =>
  import("./agents/agent-edit-page.tsx").then((m) => ({
    default: m.AgentEditPage,
  })),
);
export const TasksPage = lazy(() =>
  import("./board/tasks-page.tsx").then((m) => ({ default: m.TasksPage })),
);
export const GoalPage = lazy(() =>
  import("./goals/goal-page.tsx").then((m) => ({ default: m.GoalPage })),
);
export const InterfacesPage = lazy(() =>
  import("./interfaces/interfaces-page.tsx").then((m) => ({
    default: m.InterfacesPage,
  })),
);
export const LibraryPage = lazy(() =>
  import("./library/library-page.tsx").then((m) => ({
    default: m.LibraryPage,
  })),
);
export const PeoplePage = lazy(() =>
  import("./people/people-page.tsx").then((m) => ({
    default: m.PeoplePage,
  })),
);
export const TeamPage = lazy(() =>
  import("./org/team-page.tsx").then((m) => ({ default: m.TeamPage })),
);
export const SafePage = lazy(() =>
  import("./safe/safe-page.tsx").then((m) => ({ default: m.SafePage })),
);
export const SettingsScreen = lazy(() =>
  import("./settings/settings-screen.tsx").then((m) => ({
    default: m.SettingsScreen,
  })),
);
export const StatusPage = lazy(() =>
  import("./status/status-page.tsx").then((m) => ({ default: m.StatusPage })),
);
export const WorkflowsPage = lazy(() =>
  import("./workflows/workflows-page.tsx").then((m) => ({
    default: m.WorkflowsPage,
  })),
);
