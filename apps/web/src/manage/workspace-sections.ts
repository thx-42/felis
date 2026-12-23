import { hasRight, type RoleBook, z } from "@felis/shared";
import { providerTabSchema } from "../settings/provider-tabs.ts";

/** The pages of a workspace's settings, and the right each one asks for. */
export const workspaceSections = [
  { id: "general", right: "workspace" },
  { id: "members", right: "roles" },
  { id: "roles", right: "roles" },
  { id: "providers", right: "workspace" },
  // What a conversation of code starts with, and the shortcuts that work.
  { id: "code", right: "workspace" },
  { id: "computers", right: "workspace" },
  // Every member may choose where agents notify them, link their account and
  // add a personal WhatsApp Agent.
  { id: "gateway", right: null },
  { id: "mcp", right: "workspace" },
  { id: "sensors", right: "workspace" },
  // Where documents come from, and how they are read.
  { id: "intake", right: "workspace" },
  { id: "resources", right: "workspace" },
  // Every member may read what the agents did, at least what concerns them.
  { id: "activity", right: null },
] as const;

export type WorkspaceSection = (typeof workspaceSections)[number]["id"];

export const workspaceSectionSchema = z.enum(
  workspaceSections.map((entry) => entry.id),
);

export const workspaceSettingsSearchSchema = z.object({
  section: workspaceSectionSchema.optional().catch(undefined),
  /** The part of the providers' page. */
  tab: providerTabSchema.optional().catch(undefined),
  /** The role open on the roles' page. */
  role: z.string().max(64).optional().catch(undefined),
  /** How an MCP authorization ended, and for which server. */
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

/** The pages this member may open, in their order. */
export function sectionsFor(book: RoleBook, self: string): WorkspaceSection[] {
  return workspaceSections
    .filter(
      (entry) => entry.right === null || hasRight(book, self, entry.right),
    )
    .map((entry) => entry.id);
}

export const workspaceSettingsPath = (workspaceId: string) =>
  `/w/${encodeURIComponent(workspaceId)}/settings`;
