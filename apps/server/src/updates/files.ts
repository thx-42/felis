import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  channelSchema,
  highlightSchema,
  updateOutcomeSchema,
  versionSchema,
  z,
} from "@felis/shared";

/** The administrator's choice, and what they have seen of past updates. */
const settingsSchema = z.object({
  auto: z.boolean().default(true),
  /** Absent until chosen: the version running says which one. */
  channel: channelSchema.optional(),
  /** The date of the last outcome they dismissed. */
  seen: z.string().optional(),
  /** What the version being installed brings, kept for after the restart. */
  installing: z
    .object({ version: versionSchema, highlights: z.array(highlightSchema) })
    .optional(),
});
export type UpdateSettings = z.infer<typeof settingsSchema>;

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

/** Beside the database: they must be read whatever version wrote them. */
export function updateFiles(dataDir: string) {
  const settingsFile = join(dataDir, "updates.json");
  let pending: Promise<void> = Promise.resolve();
  const settings = async (): Promise<UpdateSettings> =>
    settingsSchema.parse((await readJson(settingsFile)) ?? {});
  return {
    settings,
    change(changes: Partial<UpdateSettings>): Promise<void> {
      const nextWrite = pending.then(async () => {
        const next = { ...(await settings()), ...changes };
        const temp = `${settingsFile}.${randomBytes(6).toString("hex")}.new`;
        await writeFile(temp, JSON.stringify(next));
        await rename(temp, settingsFile);
      });
      pending = nextWrite.catch(() => undefined);
      return nextWrite;
    },
    /** Written by whoever replaced felis while it was stopped. */
    async outcome() {
      const raw = await readJson(join(dataDir, "update-outcome.json"));
      return raw === undefined ? undefined : updateOutcomeSchema.parse(raw);
    },
  };
}
