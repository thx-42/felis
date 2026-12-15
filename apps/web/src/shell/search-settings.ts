import {
  workspaceSections,
  workspaceSettingsPath,
} from "../manage/workspace-sections.ts";
import { settingsSections } from "../settings/settings-sections.ts";
import type {
  SearchEntry,
  SearchLabels,
  SearchSources,
} from "./search-entries.ts";

/** The pages of every workspace's settings. */
export function workspaceSettingsEntries(
  sources: SearchSources,
  labels: SearchLabels,
): SearchEntry[] {
  return sources.workspaces.flatMap((workspace) =>
    workspaceSections.map(({ id }) => ({
      id: `workspace-settings:${workspace.id}:${id}`,
      kind: "features" as const,
      crumbs: [workspace.name, labels.settings, labels.workspaceSections[id]],
      href: `${workspaceSettingsPath(workspace.id)}?section=${id}`,
      keywords: [],
      icon: "settings" as const,
    })),
  );
}

/** The pages outside any workspace: messages, agents, one's own settings. */
export function featureEntries(labels: SearchLabels): SearchEntry[] {
  const entries: SearchEntry[] = [
    {
      id: "page:messages",
      kind: "features",
      crumbs: [labels.messages],
      href: "/messages",
      keywords: [],
      icon: "messages",
    },
    {
      id: "page:agents",
      kind: "features",
      crumbs: [labels.agents],
      href: "/agents",
      keywords: [],
      icon: "agents",
    },
  ];
  for (const section of settingsSections) {
    entries.push({
      id: `settings:${section.id}`,
      kind: "features",
      crumbs: [labels.settings, labels.settingsSections[section.id]],
      href: `/settings?section=${section.id}`,
      keywords: [],
      icon: "settings",
    });
  }
  return entries;
}
