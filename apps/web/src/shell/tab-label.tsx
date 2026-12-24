import type { AgentSummary, Dm } from "@felis/shared";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { roomOf } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { useArtifacts } from "../artifacts/queries.ts";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { useDms } from "../dms/queries.ts";
import { FlagIcon } from "../goals/goal-bits.tsx";
import { useGoalTitle } from "../goals/goal-queries.ts";
import { Icon } from "../kit/icon.tsx";
import { menuSection } from "../settings/settings-sections.ts";
import { usePlaces } from "../space/places.ts";
import { Glyph } from "./glyphs.tsx";
import { type TabPlace, tabPlace } from "./tab-place.ts";

export type TabFace = {
  graphic: ReactNode;
  /** Where it lives, shown small before the name. */
  context?: string;
  name: string;
  unread: boolean;
};

function agentGraphic(agent: AgentSummary | undefined) {
  if (agent === undefined) return <Glyph name="agents" />;
  return <AgentCat agent={agent} size={16} />;
}

function useThreadFace(
  place: Extract<TabPlace, { type: "thread" }> | undefined,
  dms: readonly Dm[],
  agents: readonly AgentSummary[],
): TabFace | undefined {
  const { t } = useTranslation(["rooms", "shell"]);
  const sidebar = useSidebar(place?.workspaceId);
  const places = usePlaces();
  if (place === undefined) return undefined;
  const dm = dms.find((entry) =>
    entry.threads.some((thread) => thread.id === place.threadId),
  );
  if (dm !== undefined) {
    const agent = agents.find((entry) => entry.id === dm.agentId);
    const thread = dm.threads.find((entry) => entry.id === place.threadId);
    return {
      graphic: agentGraphic(agent),
      context:
        thread?.main === false
          ? `${t("shell:search.crumbs.dms")} › ${agent?.name ?? ""}`
          : t("shell:search.crumbs.dms"),
      name: thread?.main === false ? thread.title : (agent?.name ?? ""),
      unread: (thread?.unread ?? 0) > 0,
    };
  }
  const room = roomOf(sidebar.data, place.threadId);
  const workspace = places.find((entry) => entry.id === place.workspaceId);
  const roomName = `# ${room?.name ?? t("unnamed")}`;
  const thread = room?.threads.find((entry) => entry.id === place.threadId);
  return {
    graphic: <Glyph name="room" />,
    context:
      thread === undefined
        ? (workspace?.name ?? "")
        : `${workspace?.name ?? ""} › ${roomName}`,
    name: thread?.title ?? (room === undefined ? "" : roomName),
    unread: false,
  };
}

function useGoalFace(
  place: Extract<TabPlace, { type: "goal" }> | undefined,
): TabFace | undefined {
  const { t } = useTranslation("goals");
  const title = useGoalTitle(place);
  const places = usePlaces();
  if (place === undefined) return undefined;
  const workspace = places.find((entry) => entry.id === place.workspaceId);
  return {
    graphic: <FlagIcon />,
    context: workspace?.name ?? "",
    name: title ?? t("goal"),
    unread: false,
  };
}

/** An artifact on its page, or what was asked for until it is made. */
function useMakingFace(
  place: Extract<TabPlace, { type: "making" }> | undefined,
): TabFace | undefined {
  const { t } = useTranslation("rooms");
  const list = useArtifacts(place?.workspaceId).data;
  const places = usePlaces();
  if (place === undefined) return undefined;
  const here = (entry: { threadId: string | null }) =>
    entry.threadId === place.threadId;
  const workspace = places.find((entry) => entry.id === place.workspaceId);
  return plain(
    <Glyph name="artifacts" />,
    (list?.artifacts.find(here) ?? list?.making.find(here))?.title ??
      t("spaces.artifacts"),
    workspace?.name ?? "",
  );
}

function plain(graphic: ReactNode, name: string, context?: string): TabFace {
  return {
    graphic,
    name,
    unread: false,
    ...(context === undefined ? {} : { context }),
  };
}

const tabTexts = ["shell", "settings", "agents", "rooms", "manage"] as const;

type SettingsPlace = Extract<
  TabPlace,
  { type: "settings" | "workspaceSettings" }
>;

/** A page of settings, then whose they are. */
function settingsName(
  t: TFunction<typeof tabTexts>,
  place: SettingsPlace,
  workspace = "",
): [name: string, context: string] {
  if (place.type === "workspaceSettings") {
    const { section } = place;
    const name = section
      ? t(`manage:sections.${section}`)
      : t("manage:workspaceTitle");
    return [name, workspace];
  }
  const section =
    place.section === "chat" ? "chat" : menuSection(place.section);
  return [t(`settings:sections.${section}`), t("search.crumbs.settings")];
}

/** The day or a tool, then the space it belongs to. */
function spaceFace(
  t: TFunction<typeof tabTexts>,
  place: Extract<TabPlace, { type: "today" | "space" }>,
  workspace = "",
): TabFace {
  if (place.type === "today")
    return plain(
      <Icon name="sun" className="size-4 flex-none" />,
      t("dock.today"),
      workspace,
    );
  const space = t(`rooms:spaces.${place.space}`);
  const glyph = <Glyph name="workspace" />;
  return place.view === undefined
    ? plain(glyph, space, workspace)
    : plain(
        glyph,
        t(`rooms:library.tabs.${place.view}`),
        `${workspace} › ${space}`,
      );
}

/** The icon, context and name of the tab showing href. */
export function useTabFace(href: string): TabFace {
  const { t } = useTranslation(tabTexts);
  const place = tabPlace(href);
  const places = usePlaces();
  const dms = useDms().data?.dms ?? [];
  const agents = useAgents().data?.agents ?? [];
  const threadFace = useThreadFace(
    place.type === "thread" ? place : undefined,
    dms,
    agents,
  );
  const goalFace = useGoalFace(place.type === "goal" ? place : undefined);
  const makingFace = useMakingFace(place.type === "making" ? place : undefined);
  const workspace =
    "workspaceId" in place
      ? places.find((entry) => entry.id === place.workspaceId)
      : undefined;
  switch (place.type) {
    case "thread":
    case "goal":
    case "making":
      return threadFace ?? goalFace ?? makingFace ?? plain(null, "");
    case "workspace":
      return plain(<Glyph name="workspace" />, workspace?.name ?? "");
    case "today":
    case "space":
      return spaceFace(t, place, workspace?.name);
    case "agent": {
      const agent = agents.find((entry) => entry.id === place.agentId);
      if (place.tab === undefined) {
        return plain(
          agentGraphic(agent),
          agent?.name ?? "",
          t("search.crumbs.agents"),
        );
      }
      return plain(
        agentGraphic(agent),
        t(`agents:tabs.${place.tab}.label`),
        agent?.name ?? "",
      );
    }
    case "workspaceSettings":
    case "settings":
      return plain(
        <Glyph name="settings" />,
        ...settingsName(t, place, workspace?.name),
      );
    case "agents":
      return plain(<Glyph name="agents" />, t("search.crumbs.agents"));
    case "messages":
      return plain(<Glyph name="messages" />, t("search.crumbs.messages"));
    default:
      return plain(<Glyph name="workspace" />, "felis");
  }
}
