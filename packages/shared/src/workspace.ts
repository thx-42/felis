import { z } from "zod";
import { agentTaglineSchema, handleSchema } from "./agent.ts";
import { agentAppearanceSchema } from "./appearance.ts";
import { isSingleIcon } from "./grapheme.ts";

/** The eight colours a workspace may take, faded behind its name. */
export const WORKSPACE_COLORS = [
  "#7b93ff",
  "#34d399",
  "#f472b6",
  "#fbbf24",
  "#f87171",
  "#22d3ee",
  "#a78bfa",
  "#fb923c",
] as const;

export const workspaceColorSchema = z.enum(WORKSPACE_COLORS);

/** An emoji, or nothing: the workspace then shows its initials. */
const iconSchema = z
  .string()
  .trim()
  .refine((icon) => icon === "" || isSingleIcon(icon), "one emoji");

/** What stands for a workspace, once chosen; a photo gives way to it. */
export const workspaceLookSchema = z.strictObject({
  icon: iconSchema,
  color: workspaceColorSchema,
  cat: agentAppearanceSchema.nullable(),
});

export const createWorkspaceSchema = z.strictObject({
  name: z.string().trim().min(1).max(64),
  icon: iconSchema,
  /** A dressed cat standing for the workspace, instead of its initials. */
  cat: agentAppearanceSchema.optional(),
  locale: z.string().min(2).max(35),
  timezone: z.string().refine(isTimeZone, "unknown time zone"),
  color: workspaceColorSchema.default("#7b93ff"),
  /** The first run: the providers set up before this workspace follow into it. */
  takeSpaceProviders: z.boolean().optional(),
});

/** What a human sends when answering a workspace card (D-283). */
export const answerWorkspaceCardSchema = z.discriminatedUnion("choice", [
  z.strictObject({
    choice: z.literal("create"),
    workspace: createWorkspaceSchema.omit({ takeSpaceProviders: true }),
  }),
  z.strictObject({ choice: z.literal("decline") }),
]);

/** What the browser says when it opens one's own space: its time zone. */
export const openSpaceSchema = z.strictObject({
  // An unknown zone is not worth a failure: the space falls back on another.
  timezone: z.string().refine(isTimeZone).optional().catch(undefined),
});

/** The order a human gives their workspaces in the rail. */
export const workspaceOrderSchema = z.strictObject({
  workspaceIds: z.array(z.string().min(1)).max(500),
});

/** The words of a workspace: its name, its agents' language, its time (D-244). */
export const workspaceIdentitySchema = createWorkspaceSchema.pick({
  name: true,
  locale: true,
  timezone: true,
});

export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.string(),
  color: z.string(),
  cat: agentAppearanceSchema.nullable(),
  locale: z.string(),
  timezone: z.string(),
  /** Photo standing for the workspace in place of its icon. */
  avatarUrl: z.string().nullable(),
});

/** What a person changes on their profile; at least one field (D-043). */
export const updateProfileSchema = z
  .strictObject({
    displayName: z.string().trim().min(1).max(64).optional(),
    handle: handleSchema.optional(),
    description: agentTaglineSchema.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, "nothing to change");

export const profileSchema = z.object({
  id: z.string(),
  handle: z.string(),
  displayName: z.string(),
  /** One line about the person, shown on their profile card. */
  description: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  /** Wide image above the profile card; null for the default colour. */
  bannerUrl: z.string().nullable(),
  /** The cat the person dressed; null until they choose one. */
  appearance: agentAppearanceSchema.nullable(),
});

export const updateAppearanceSchema = z.strictObject({
  appearance: agentAppearanceSchema,
});

export const meSchema = z.object({
  user: profileSchema,
  workspaces: z.array(workspaceSchema),
});

function isTimeZone(value: string): boolean {
  return Intl.supportedValuesOf("timeZone").includes(value) || value === "UTC";
}

export type CreateWorkspace = z.infer<typeof createWorkspaceSchema>;
export type AnswerWorkspaceCard = z.infer<typeof answerWorkspaceCardSchema>;
export type WorkspaceIdentity = z.infer<typeof workspaceIdentitySchema>;
export type WorkspaceLook = z.infer<typeof workspaceLookSchema>;
export type UpdateProfile = z.infer<typeof updateProfileSchema>;
export type UpdateAppearance = z.infer<typeof updateAppearanceSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type Me = z.infer<typeof meSchema>;
