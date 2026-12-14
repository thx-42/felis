import { type AgentTab, agentTabSchema } from "../agents/agent-tabs.tsx";
import {
  type WorkspaceSection,
  workspaceSectionSchema,
} from "../manage/workspace-sections.ts";
import {
  type SettingsSection,
  settingsSectionSchema,
} from "../settings/settings-sections.ts";
import { type SearchSpace, searchSpaces, spacePath } from "./search-entries.ts";

/** The spaces a tab can name: the searched ones, artifacts and the code. */
type TabSpace = SearchSpace | "artifacts" | "code";

/** What a tab shows, read from its address. */
export type TabPlace =
  | { type: "thread"; workspaceId: string; threadId: string }
  | { type: "workspace"; workspaceId: string }
  | { type: "goal"; workspaceId: string; goalId: string }
  | { type: "making"; workspaceId: string; threadId: string }
  | {
      type: "space";
      workspaceId: string;
      space: TabSpace;
      view: "memory" | "skills" | undefined;
    }
  | { type: "agent"; agentId: string; tab: AgentTab | undefined }
  | { type: "agents" }
  | { type: "messages" }
  | { type: "settings"; section: SettingsSection }
  | {
      type: "workspaceSettings";
      workspaceId: string;
      section: WorkspaceSection | undefined;
    }
  | { type: "roomSettings"; workspaceId: string; roomId: string }
  | { type: "other" };

export function tabPlace(href: string): TabPlace {
  const url = new URL(href, "http://felis.invalid");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const [first, second, third, fourth] = parts;
  if (first === "w" && second !== undefined) {
    if (third === "t" && fourth !== undefined) {
      return { type: "thread", workspaceId: second, threadId: fourth };
    }
    if (third === "goals" && fourth !== undefined) {
      return { type: "goal", workspaceId: second, goalId: fourth };
    }
    if (third === "artifacts" && fourth !== undefined) {
      return { type: "making", workspaceId: second, threadId: fourth };
    }
    if (third === "settings") {
      const section = workspaceSectionSchema.safeParse(
        url.searchParams.get("section"),
      ).data;
      return { type: "workspaceSettings", workspaceId: second, section };
    }
    if (third === "rooms" && fourth !== undefined) {
      return { type: "roomSettings", workspaceId: second, roomId: fourth };
    }
    const space: TabSpace | undefined =
      third === "artifacts" || third === "code"
        ? third
        : searchSpaces.find((entry) => spacePath[entry] === third);
    if (space === undefined) {
      return { type: "workspace", workspaceId: second };
    }
    const tab = url.searchParams.get("tab");
    const view =
      space === "library" && (tab === "memory" || tab === "skills")
        ? tab
        : undefined;
    return { type: "space", workspaceId: second, space, view };
  }
  if (first === "agents") {
    if (second === undefined) return { type: "agents" };
    const tab = agentTabSchema.safeParse(url.searchParams.get("tab")).data;
    return { type: "agent", agentId: second, tab };
  }
  if (first === "messages") return { type: "messages" };
  if (first === "settings") {
    const section = settingsSectionSchema.safeParse(
      url.searchParams.get("section"),
    ).data;
    return { type: "settings", section: section ?? "profile" };
  }
  return { type: "other" };
}

/**
 * Where a new tab starts: the home of the workspace the page belongs to, or
 * the agents home when it is private; any other page is shown again.
 */
export function newTabHref(href: string): string {
  const place = tabPlace(href);
  switch (place.type) {
    case "thread":
    case "workspace":
    case "goal":
    case "making":
    case "space":
    case "workspaceSettings":
    case "roomSettings":
      return `/w/${encodeURIComponent(place.workspaceId)}`;
    case "agent":
    case "agents":
    case "messages":
      return "/agents";
    default:
      return href;
  }
}
