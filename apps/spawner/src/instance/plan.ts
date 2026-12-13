import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const imageSchema = z.object({
  /** The image by its digest, as the signed manifest names it. */
  pinned: z.string().min(1),
  /** The tag the compose file uses: it must name what runs (D-237). */
  tag: z.string().min(1),
});

/** Everything a replacement needs, decided before anything stops. */
export const planSchema = z.object({
  /** This attempt, told apart from an earlier one on the same containers. */
  id: z.string().min(1),
  version: z.string().min(1),
  from: z.string(),
  /** The containers to replace, by id. */
  server: z.string().min(1),
  spawner: z.string().min(1),
  images: z.object({ server: imageSchema, computer: imageSchema }),
});
export type Plan = z.infer<typeof planSchema>;

/** Where the replacement stands, read again if the machine restarts midway. */
const journalSchema = z.object({
  plan: planSchema,
  /** "undone" and "committed" are ends: nothing is left to finish. */
  stage: z.enum(["started", "copied", "undone", "committed"]),
});
export type Journal = z.infer<typeof journalSchema>;

/** The replacement's two folders: felis's data, and the copy kept beside. */
export type Places = { data: string; backup: string };

const journalFile = (places: Places) => join(places.backup, "journal.json");

/** Written aside then renamed: a cut leaves the old one or the new one. */
export async function writeWhole(path: string, value: unknown): Promise<void> {
  await writeFile(`${path}.new`, JSON.stringify(value), { mode: 0o644 });
  await rename(`${path}.new`, path);
}

export async function writeJournal(
  places: Places,
  journal: Journal,
): Promise<void> {
  await mkdir(places.backup, { recursive: true });
  await writeWhole(journalFile(places), journal);
}

/** The journal of a replacement that was cut, or undefined when none was. */
export async function readJournal(
  places: Places,
): Promise<Journal | undefined> {
  let text: string;
  try {
    text = await readFile(journalFile(places), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  return journalSchema.parse(JSON.parse(text));
}
