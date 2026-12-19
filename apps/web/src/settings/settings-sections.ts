import { z } from "zod";
import { providerTabSchema } from "./provider-tabs.ts";

/**
 * One's own settings, in the menu's order (D-143). "own" is one's own space; what
 * belongs to a workspace is in its settings (D-244).
 */
export const settingsSections = [
  { id: "profile", group: "account" },
  { id: "security", group: "account" },
  { id: "preferences", group: "account" },
  { id: "providers", group: "own" },
  { id: "sensors", group: "own" },
  { id: "gateway", group: "own" },
  { id: "mcp", group: "own" },
  { id: "machines", group: "instance" },
  { id: "mac", group: "app" },
  { id: "voice", group: "app" },
  { id: "updates", group: "app" },
] as const;

/** Reached from a page rather than the menu: the cat from the profile, and the parts of
 *  the preferences, which older links still name. */
const innerSections = [
  "chat",
  "appearance",
  "notifications",
  "messages",
] as const;

export type SettingsSection =
  | (typeof settingsSections)[number]["id"]
  | (typeof innerSections)[number];

export const settingsSectionSchema = z.enum([
  ...settingsSections.map((entry) => entry.id),
  ...innerSections,
]);

/** The page of the menu a section belongs to. */
export function menuSection(section: SettingsSection): SettingsSection {
  if (section === "chat") return "profile";
  if (section === "appearance" || section === "notifications") {
    return "preferences";
  }
  return section === "messages" ? "preferences" : section;
}

/** The page's search: which section to show. */
export const meSearchSchema = z.object({
  section: settingsSectionSchema.optional().catch(undefined),
  /** The part of the providers' page. */
  tab: providerTabSchema.optional().catch(undefined),
  /** How an MCP authorization of one's own space ended, and for which server. */
  result: z
    .enum(["connected", "failed", "expired"])
    .optional()
    .catch(undefined),
  server: z.string().max(64).optional().catch(undefined),
  /** How connecting Google Calendar ended. */
  google: z
    .enum(["connected", "refused", "expired"])
    .optional()
    .catch(undefined),
});

export type SettingsPage =
  | "account"
  | "chat"
  | "providers"
  | "sensors"
  | "machines"
  | "mac"
  | "voice"
  | "updates";

/** Which page a section lives on: account, cat, providers… */
export function settingsPage(search: unknown): SettingsPage {
  const section = meSearchSchema.parse(search ?? {}).section ?? "profile";
  if (
    section === "chat" ||
    section === "providers" ||
    section === "sensors" ||
    section === "machines" ||
    section === "mac" ||
    section === "voice" ||
    section === "updates"
  ) {
    return section;
  }
  return "account";
}
