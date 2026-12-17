import { z } from "zod";

/** Where a place card leads: settings pages and workspace pages, never a free URL. */
export const places = [
  "account.profile",
  "account.security",
  "account.preferences",
  "account.providers",
  "account.sensors",
  "account.machines",
  "account.mac",
  "account.voice",
  "account.updates",
  "workspace.general",
  "workspace.members",
  "workspace.roles",
  "workspace.providers",
  "workspace.computers",
  "workspace.mcp",
  "workspace.sensors",
  "workspace.resources",
  "workspace.workflows",
  "workspace.library",
  "workspace.artifacts",
  "workspace.projects",
  "workspace.agent-talks",
] as const;

export const placeSchema = z.enum(places);

export type Place = z.infer<typeof placeSchema>;

/** A clickable card leading to a settings or workspace screen (D-283). */
export const placeCardSchema = z.object({
  kind: z.literal("place"),
  place: placeSchema,
});
