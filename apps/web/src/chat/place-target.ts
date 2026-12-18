import type { Place } from "@felis/shared";

/** Where a place leads, as a link the router understands. */
export type PlaceTarget = { to: string; search?: Record<string, string> };

const workspaceSettingsSections = new Set([
  "general",
  "members",
  "roles",
  "providers",
  "computers",
  "mcp",
  "sensors",
  "resources",
]);

const workspacePages = new Set([
  "workflows",
  "library",
  "artifacts",
  "projects",
  "agent-talks",
]);

/** The link for a place; workspace places need the id of a shared workspace. */
export function placeTarget(
  place: Place,
  workspaceId: string | undefined,
): PlaceTarget | null {
  const dot = place.indexOf(".");
  const scope = place.slice(0, dot);
  const section = place.slice(dot + 1);
  // Adding an account happens on the providers' accounts tab, not their usage.
  const tab: Record<string, string> =
    section === "providers" ? { tab: "accounts" } : {};
  if (scope === "account") {
    return { to: "/settings", search: { section, ...tab } };
  }
  if (scope !== "workspace" || workspaceId === undefined) return null;
  const base = `/w/${encodeURIComponent(workspaceId)}`;
  if (workspaceSettingsSections.has(section)) {
    return { to: `${base}/settings`, search: { section, ...tab } };
  }
  if (workspacePages.has(section)) return { to: `${base}/${section}` };
  return null;
}
