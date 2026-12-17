import { z } from "zod";
import { agentAppearanceSchema } from "./appearance.ts";

/** A released version, without its "v"; a nightly one carries its build number. */
export const versionSchema = z
  .string()
  .regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}(-nightly\.\d{1,14})?$/);

/** Which releases are followed: the tagged ones, or dev's builds too (D-251). */
export const channelSchema = z.enum(["stable", "nightly"]);

const digestSchema = z.string().regex(/^sha256:[0-9a-f]{64}$/);

/** The drawing beside a highlight; an unknown one, from a later version, is a star. */
export const highlightIconSchema = z
  .enum(["agents", "apps", "chat", "code", "goal", "mac", "safe", "star"])
  .catch("star");

/** One thing a version brings, in each language felis speaks. */
export const highlightSchema = z.object({
  icon: highlightIconSchema,
  text: z.record(z.string(), z.string().min(1).max(120)),
});

/**
 * What a release publishes beside its archives, signed by our update key
 * (D-237): the only images this version may be installed from.
 */
export const updateManifestSchema = z.object({
  version: versionSchema,
  images: z.object({ felis: digestSchema, computer: digestSchema }),
  linuxX64: digestSchema.optional(),
  highlights: z.array(highlightSchema).max(5),
});

/** The manifest as published, and its signature: checked by whoever installs. */
export const signedManifestSchema = z.strictObject({
  manifest: z.string().min(1).max(50_000),
  signature: z.string().min(1).max(200),
});

/**
 * "v0.4.1" → [0, 4, 1, Infinity]; "0.5.0-nightly.7" → [0, 5, 0, 7], before its
 * release. Anything else is not a version.
 */
function partsOf(version: string): number[] | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-nightly\.(\d+))?$/.exec(
    version.trim(),
  );
  if (match === null) return undefined;
  const [, major, minor, patch, nightly] = match;
  // Date-based builds and the transition release precede all short numbers.
  const build = nightly?.length === 12 ? Number(nightly) - 1e12 : nightly;
  return [major, minor, patch, build ?? Number.POSITIVE_INFINITY].map(Number);
}

/** Whether `candidate` is a later version; a development build has none. */
export function isNewer(candidate: string, current: string): boolean {
  const next = partsOf(candidate);
  const now = partsOf(current);
  if (next === undefined || now === undefined) return false;
  for (let index = 0; index < 4; index += 1) {
    const a = next[index] ?? 0;
    const b = now[index] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}

/** What a build run from the sources reports: not a release, never updated. */
export const developmentVersion = "dev";

/** Whether this version is a build run from the sources (a worktree). */
export const isDevelopment = (version: string): boolean =>
  version === developmentVersion;

/**
 * The channel a version was built on: what is followed until someone chooses.
 * A development build has every nightly feature.
 */
export const channelOf = (version: string): Channel =>
  version.includes("-nightly.") || isDevelopment(version)
    ? "nightly"
    : "stable";

/** GitHub's list of releases, beside the address of the latest stable one. */
export const releaseListUrl = (latestUrl: string): string =>
  latestUrl.replace(/\/latest$/, "?per_page=20");

/** The release with the highest version; a tag that is no version is skipped. */
export function newestRelease<T extends { tag_name: string }>(
  releases: readonly T[],
): T | undefined {
  return releases
    .filter((release) => partsOf(release.tag_name) !== undefined)
    .reduce<T | undefined>(
      (best, release) =>
        best && !isNewer(release.tag_name, best.tag_name) ? best : release,
      undefined,
    );
}

/** Why an instance cannot replace itself, when it cannot. */
export const updatableSchema = z.enum([
  "yes",
  /** FELIS_TAG names a version: the person chose to stay on it. */
  "pinned",
  /** Not our published images: a development build, a fork, or no Docker. */
  "unmanaged",
]);

/** How far a replacement is, while felis itself is stopped. */
export const updateStepSchema = z.enum(["backup", "install", "restart"]);

/** What the page standing in for felis answers on /api/health, with a 503. */
export const updatingSchema = z.object({
  status: z.literal("updating"),
  step: updateStepSchema,
});

/** How the last replacement ended, written where the new felis reads it. */
export const updateOutcomeSchema = z.object({
  version: versionSchema,
  from: z.string().max(40),
  ok: z.boolean(),
  /** There was no room for the copy of the data: nothing was touched. */
  noSpace: z.boolean().default(false),
  at: z.iso.datetime(),
});

export type Channel = z.infer<typeof channelSchema>;
export type UpdateManifest = z.infer<typeof updateManifestSchema>;
export type SignedManifest = z.infer<typeof signedManifestSchema>;
export type Highlight = z.infer<typeof highlightSchema>;
export type Updatable = z.infer<typeof updatableSchema>;
export type UpdateStep = z.infer<typeof updateStepSchema>;
export type UpdateOutcome = z.infer<typeof updateOutcomeSchema>;

/** What an instance is doing about its next version. */
export const updatePhaseSchema = z.enum([
  "idle",
  /** Looking for a version, or downloading the one just found. */
  "fetching",
  /** Asked for: it starts once no agent works any more. */
  "waiting",
  "installing",
]);

/** An agent at work, whom an update would cut. */
export const workingAgentSchema = z.object({
  memberId: z.string(),
  name: z.string(),
  appearance: agentAppearanceSchema,
});

/** The instance's version and its next one, for its administrator (D-237). */
export const instanceUpdateSchema = z.object({
  current: z.string(),
  updatable: updatableSchema,
  channel: channelSchema,
  /** Installs by itself, at night, when no agent works. */
  auto: z.boolean(),
  /** A later version, downloaded and checked: ready to install. */
  next: z
    .object({ version: versionSchema, highlights: z.array(highlightSchema) })
    .nullable(),
  phase: updatePhaseSchema,
  /** The agents at work in the administrator's workspaces. */
  working: z.array(workingAgentSchema),
  /** How many others are at work, elsewhere. */
  othersWorking: z.int().nonnegative(),
  /** What the installed version brought, once it was installed from here. */
  highlights: z.array(highlightSchema),
  /** How the last update ended, until the administrator has seen it. */
  outcome: updateOutcomeSchema.nullable(),
});

/** Now, cutting the agents at work, or once they are done. */
export const installUpdateSchema = z.strictObject({
  when: z.enum(["now", "idle"]),
});
export const autoUpdateSchema = z.strictObject({ auto: z.boolean() });
export const updateChannelSchema = z.strictObject({ channel: channelSchema });

export type InstanceUpdate = z.infer<typeof instanceUpdateSchema>;
export type UpdatePhase = z.infer<typeof updatePhaseSchema>;
export type WorkingAgent = z.infer<typeof workingAgentSchema>;

/** What this Mac's own server asks the app around it, which replaces both (D-237). */
export const appUpdateAskSchema = z.object({
  id: z.int(),
  ask: z.enum(["fetch", "install"]),
});
export const appUpdateReplySchema = z.object({
  id: z.int(),
  ok: z.boolean(),
  /** The version ready to install, after a fetch; null when there is none. */
  next: instanceUpdateSchema.shape.next.optional(),
});
export type AppUpdateAsk = z.infer<typeof appUpdateAskSchema>;
export type AppUpdateReply = z.infer<typeof appUpdateReplySchema>;

/** The administrator says, in so many words, that the whole instance goes. */
export const instanceResetSchema = z.object({ confirm: z.literal("reset") });
/** The server asks the Mac app that runs it to erase this Mac's instance. */
export const instanceResetAskSchema = z.object({ ask: z.literal("reset") });
export type InstanceReset = z.infer<typeof instanceResetSchema>;
