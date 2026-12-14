import type { Sidebar } from "@felis/shared";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { type AgentTab, agentTabs } from "../agents/agent-tabs.tsx";
import { useAgents } from "../agents/queries.ts";
import { sidebarQuery } from "../app-views/queries.ts";
import { useDms } from "../dms/queries.ts";
import {
  type WorkspaceSection,
  workspaceSections,
} from "../manage/workspace-sections.ts";
import { useMe } from "../onboarding/queries.ts";
import {
  type SettingsSection,
  settingsSections,
} from "../settings/settings-sections.ts";
import { useSpace } from "../space/queries.ts";
import {
  type SearchEntry,
  type SearchLabels,
  searchEntries,
  searchSpaces,
} from "./search-entries.ts";
import { useContentEntries } from "./use-content-entries.ts";

function useSearchLabels(): SearchLabels {
  const { t } = useTranslation([
    "shell",
    "rooms",
    "settings",
    "agents",
    "manage",
  ]);
  const settings = Object.fromEntries(
    settingsSections.map(({ id }) => [id, t(`settings:sections.${id}`)]),
  ) as Record<SettingsSection, string>;
  const tabs = Object.fromEntries(
    agentTabs.map((tab) => [tab, t(`agents:tabs.${tab}.label`)]),
  ) as Record<AgentTab, string>;
  return {
    unnamedRoom: t("rooms:unnamed"),
    dms: t("search.crumbs.dms"),
    agents: t("search.crumbs.agents"),
    messages: t("search.crumbs.messages"),
    settings: t("search.crumbs.settings"),
    spaces: Object.fromEntries(
      searchSpaces.map((space) => [
        space,
        {
          name: t(`rooms:spaces.${space}`),
          keywords: t(`search.keywords.${space}`),
        },
      ]),
    ) as SearchLabels["spaces"],
    memory: t("rooms:library.tabs.memory"),
    skills: t("rooms:library.tabs.skills"),
    settingsSections: settings,
    workspaceSections: Object.fromEntries(
      workspaceSections.map(({ id }) => [id, t(`manage:sections.${id}`)]),
    ) as Record<WorkspaceSection, string>,
    agentTabs: tabs,
  };
}

/** Everything the search can open, across every workspace of the person. */
export function useSearchEntries(enabled: boolean): SearchEntry[] {
  const labels = useSearchLabels();
  const workspaces = useMe().data?.workspaces ?? [];
  const own = useSpace();
  const dms = useDms().data?.dms;
  const agents = useAgents().data?.agents;
  const sidebars = useQueries({
    queries: workspaces.map((workspace) => ({
      ...sidebarQuery(workspace.id),
      enabled,
    })),
    combine: (results) => results.map((result) => result.data),
  });
  const byWorkspace: Record<string, Sidebar | undefined> = {};
  workspaces.forEach((workspace, index) => {
    byWorkspace[workspace.id] = sidebars[index];
  });
  const content = useContentEntries(
    own ? [...workspaces, own] : workspaces,
    enabled,
  );
  const places = searchEntries(
    {
      workspaces,
      own,
      sidebars: byWorkspace,
      dms: dms ?? [],
      agents: agents ?? [],
    },
    labels,
  );
  return [...places, ...content];
}
