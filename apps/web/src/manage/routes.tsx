import { meSchema } from "@felis/shared";
import { type AnyRoute, createRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { api } from "../lib/api.ts";
import { queryClient } from "../lib/query-client.ts";
import { roomSettingsSearchSchema } from "./room-draft.ts";
import { RoomSettingsScreen } from "./room-screen.tsx";
import { WorkspaceSettingsScreen } from "./workspace-screen.tsx";
import {
  workspaceSettingsPath,
  workspaceSettingsSearchSchema,
} from "./workspace-sections.ts";

const readMe = () =>
  queryClient.ensureQueryData({
    queryKey: ["me"],
    queryFn: () => api("/api/me", meSchema),
  });

/** What moved from one's own settings to a workspace's (D-244). Kept whole: the
 *  router drops from the address what the page's own schema does not know. */
export const movedSearchSchema = workspaceSettingsSearchSchema.extend({
  // MCP stays: one's own space has its own servers, for personal agents.
  section: z.enum(["computers", "resources"]),
});

/** Older links to those pages open them in the first workspace. */
export async function toWorkspaceSettings(
  search: unknown,
  searchStr: string,
): Promise<void> {
  if (!movedSearchSchema.safeParse(search).success) return;
  const first = (await readMe()).workspaces[0];
  if (first === undefined) return;
  throw redirect({ href: `${workspaceSettingsPath(first.id)}${searchStr}` });
}

/** The settings of a workspace and of its rooms, each on the whole screen. */
export function manageRoutes<TParent extends AnyRoute>(parent: TParent) {
  const workspaceSettings = createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/settings",
    validateSearch: (search) => workspaceSettingsSearchSchema.parse(search),
    beforeLoad: async ({ params, location }) => {
      // One's own space has its pages in one's own settings.
      const { workspaceId } = params as { workspaceId: string };
      const { workspaces } = await readMe();
      if (workspaces.some((entry) => entry.id === workspaceId)) return;
      throw redirect({ href: `/settings${location.searchStr}` });
    },
    component: function WorkspaceSettingsRoute() {
      const { workspaceId } = workspaceSettings.useParams() as {
        workspaceId: string;
      };
      return (
        <WorkspaceSettingsScreen key={workspaceId} workspaceId={workspaceId} />
      );
    },
  });
  const roomSettings = createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/rooms/$roomId/settings",
    validateSearch: (search) => roomSettingsSearchSchema.parse(search),
    component: function RoomSettingsRoute() {
      const params = roomSettings.useParams() as {
        workspaceId: string;
        roomId: string;
      };
      return <RoomSettingsScreen {...params} />;
    },
  });
  return [workspaceSettings, roomSettings] as const;
}
