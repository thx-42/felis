import type { AgentSummary, Dm, Sidebar, SidebarRoom } from "@felis/shared";
import { type AgentTab, agentTabs } from "../agents/agent-tabs.tsx";
import { presentIn } from "../app-views/present.ts";
import {
  type SettingsSection,
  settingsSections,
} from "../settings/settings-sections.ts";
import { ownSpaces } from "../space/own-spaces.ts";
import type { ContentKind } from "./content-entries.ts";

export type SearchKind = "rooms" | "agents" | "features" | ContentKind;
export type SearchIcon =
  | "workspace"
  | "room"
  | "agent"
  | "settings"
  | "messages"
  | "agents"
  | "library"
  | "projects"
  | "tasks"
  | "agenda"
  | "artifacts";
export type SearchEntry = {
  id: string;
  kind: SearchKind;
  crumbs: string[];
  href: string;
  keywords: string[];
  icon: SearchIcon;
  agentId?: string;
};
export type SearchSources = {
  /** One's own space: only its private pages are offered. */
  own?: SearchSources["workspaces"][number] | undefined;
  workspaces: readonly { id: string; name: string }[];
  sidebars: Readonly<Record<string, Sidebar | undefined>>;
  dms: readonly Dm[];
  agents: readonly AgentSummary[];
};
/** Already translated texts; the module has no i18n. */
export const searchSpaces = [
  "tasks",
  "projects",
  "agenda",
  "library",
  "safe",
  "workflows",
  "agentTalks",
  "org",
] as const;
export type SearchSpace = (typeof searchSpaces)[number];
export type SearchLabels = {
  unnamedRoom: string;
  dms: string;
  agents: string;
  messages: string;
  settings: string;
  /** A workspace's spaces, each with the other words that find it. */
  spaces: Record<SearchSpace, { name: string; keywords: string }>;
  memory: string;
  skills: string;
  settingsSections: Record<SettingsSection, string>;
  agentTabs: Record<AgentTab, string>;
};

function threadHref(workspaceId: string, threadId: string): string {
  return `/w/${encodeURIComponent(workspaceId)}/t/${encodeURIComponent(threadId)}`;
}

function roomName(room: SidebarRoom, labels: SearchLabels): string {
  return room.name?.trim() ? room.name : labels.unnamedRoom;
}

function roomCrumb(room: SidebarRoom, labels: SearchLabels): string {
  return `# ${roomName(room, labels)}`;
}

function nonEmpty(values: readonly string[]): string[] {
  return values.filter((value) => value.trim() !== "");
}

function workspaceEntries(sources: SearchSources): SearchEntry[] {
  return sources.workspaces.map((workspace) => ({
    id: `workspace:${workspace.id}`,
    kind: "rooms",
    crumbs: [workspace.name],
    href: `/w/${encodeURIComponent(workspace.id)}`,
    keywords: [],
    icon: "workspace",
  }));
}

function roomEntries(
  sources: SearchSources,
  labels: SearchLabels,
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const workspace of sources.workspaces) {
    const sidebar = sources.sidebars[workspace.id];
    if (sidebar === undefined) continue;
    for (const room of sidebar.rooms) {
      entries.push({
        id: `room:${room.id}`,
        kind: "rooms",
        crumbs: [workspace.name, roomCrumb(room, labels)],
        href: threadHref(workspace.id, room.mainThreadId),
        keywords: nonEmpty([room.description]),
        icon: "room",
      });
    }
  }
  return entries;
}

function roomAgentEntries(
  sources: SearchSources,
  labels: SearchLabels,
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const workspace of sources.workspaces) {
    const sidebar = sources.sidebars[workspace.id];
    if (sidebar === undefined) continue;
    for (const room of sidebar.rooms) {
      for (const member of presentIn(room, sidebar.members)) {
        if (member.kind !== "agent") continue;
        entries.push({
          id: `room-agent:${room.id}:${member.id}`,
          kind: "agents",
          crumbs: [workspace.name, roomCrumb(room, labels), member.displayName],
          href: threadHref(workspace.id, room.mainThreadId),
          keywords: [member.handle],
          icon: "agent",
          ...(member.agentId === undefined ? {} : { agentId: member.agentId }),
        });
      }
    }
  }
  return entries;
}

function dmEntries(
  sources: SearchSources,
  labels: SearchLabels,
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const agent of sources.agents) {
    const dm = sources.dms.find((candidate) => candidate.agentId === agent.id);
    if (dm === undefined) continue;
    const main = dm.threads.find((thread) => thread.main);
    if (main === undefined) continue;
    entries.push({
      id: `dm:${agent.id}`,
      kind: "agents",
      crumbs: [labels.dms, agent.name],
      href: threadHref(dm.workspaceId, main.id),
      keywords: nonEmpty([agent.handle, agent.title]),
      icon: "agent",
      agentId: agent.id,
    });
  }
  return entries;
}

function agentEntries(
  sources: SearchSources,
  labels: SearchLabels,
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const agent of sources.agents) {
    const href = `/agents/${encodeURIComponent(agent.id)}`;
    entries.push({
      id: `agent:${agent.id}`,
      kind: "agents",
      crumbs: [labels.agents, agent.name],
      href,
      keywords: [agent.handle],
      icon: "agent",
      agentId: agent.id,
    });
    for (const tab of agentTabs) {
      if (tab === "profile") continue;
      entries.push({
        id: `agent-tab:${agent.id}:${tab}`,
        kind: "features",
        crumbs: [labels.agents, agent.name, labels.agentTabs[tab]],
        href: `${href}?tab=${tab}`,
        keywords: [],
        icon: "agent",
        agentId: agent.id,
      });
    }
  }
  return entries;
}

export const spacePath: Record<SearchSpace, string> = {
  tasks: "tasks",
  projects: "projects",
  agenda: "agenda",
  library: "library",
  safe: "safe",
  workflows: "workflows",
  agentTalks: "agent-talks",
  org: "org",
};

const ownSearchSpaces = searchSpaces.filter((space) =>
  (ownSpaces as readonly string[]).includes(space),
);

function spaceEntries(
  sources: SearchSources,
  labels: SearchLabels,
): SearchEntry[] {
  const places = [
    ...sources.workspaces.map((place) => ({ place, keys: searchSpaces })),
    ...(sources.own ? [{ place: sources.own, keys: ownSearchSpaces }] : []),
  ];
  return places.flatMap(({ place: workspace, keys }) => {
    const base = `/w/${encodeURIComponent(workspace.id)}`;
    const entry = (
      id: string,
      crumbs: string[],
      path: string,
      keywords: string[],
    ): SearchEntry => ({
      id: `${id}:${workspace.id}`,
      kind: "features",
      crumbs: [workspace.name, ...crumbs],
      href: `${base}/${path}`,
      keywords,
      icon: "library",
    });
    const library = labels.spaces.library.name;
    return [
      ...keys.map((space) => {
        const { name, keywords } = labels.spaces[space];
        return entry(space, [name], spacePath[space], [keywords]);
      }),
      entry("memory", [library, labels.memory], "library?tab=memory", []),
      entry("skills", [library, labels.skills], "library?tab=skills", []),
    ];
  });
}

function featureEntries(labels: SearchLabels): SearchEntry[] {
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

export function searchEntries(
  sources: SearchSources,
  labels: SearchLabels,
): SearchEntry[] {
  return [
    ...workspaceEntries(sources),
    ...roomEntries(sources, labels),
    ...roomAgentEntries(sources, labels),
    ...dmEntries(sources, labels),
    ...agentEntries(sources, labels),
    ...spaceEntries(sources, labels),
    ...featureEntries(labels),
  ];
}
