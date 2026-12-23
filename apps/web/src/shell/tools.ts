import type { IconName } from "../kit/icon.tsx";
import { ownSpaces } from "../space/own-spaces.ts";

/** The tools of a space, in the order of the column and of the « Tools » page. */
export const tools = [
  { key: "agenda", icon: "cal", hue: 255, to: "/w/$workspaceId/agenda" },
  { key: "library", icon: "file", hue: 200, to: "/w/$workspaceId/library" },
  { key: "tasks", icon: "list", hue: 140, to: "/w/$workspaceId/tasks" },
  { key: "workflows", icon: "bolt", hue: 50, to: "/w/$workspaceId/workflows" },
  { key: "org", icon: "team", hue: 275, to: "/w/$workspaceId/org" },
  { key: "people", icon: "ppl", hue: 200, to: "/w/$workspaceId/people" },
  { key: "safe", icon: "lock", hue: 20, to: "/w/$workspaceId/safe" },
  { key: "artifacts", icon: "art", hue: 305, to: "/w/$workspaceId/artifacts" },
  { key: "code", icon: "code", hue: 255, to: "/w/$workspaceId/code" },
  {
    key: "computers",
    icon: "screen",
    hue: 170,
    to: "/w/$workspaceId/computers",
  },
] as const satisfies readonly {
  key: string;
  icon: IconName;
  hue: number;
  to: string;
}[];

export type Tool = (typeof tools)[number];
export type ToolKey = Tool["key"];

/** What one's own space offers, and what this device hides, taken out. */
export function toolsOf(
  own: boolean,
  hidden: readonly string[] = [],
): readonly Tool[] {
  const offered: readonly string[] | undefined = own ? ownSpaces : undefined;
  return tools.filter(
    ({ key }) =>
      (offered === undefined || offered.includes(key)) && !hidden.includes(key),
  );
}

/** The tool a page belongs to: a goal is one of the tasks, a talk one of the team's. */
export function toolAt(pathname: string): ToolKey | undefined {
  const part = /^\/w\/[^/]+\/([^/]+)/.exec(pathname)?.[1];
  if (part === "goals") return "tasks";
  if (part === "agent-talks") return "org";
  if (part === "projects") return "code";
  return tools.find((tool) => tool.key === part)?.key;
}
