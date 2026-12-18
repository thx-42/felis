import { readFile } from "node:fs/promises";
import { z } from "zod";

/** What the Mac app writes once it has linked the Mac it runs on (D-202). */
const linkSchema = z.object({ machineId: z.string().min(1) });

const missing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/**
 * The paired computer that is the very one this server runs on: the Mac app
 * names its link file, so « Ce serveur » and that Mac show as one (D-289).
 * Null when no app runs this server, or before the Mac is linked.
 */
export async function hostDeviceId(
  linkFile: string | undefined,
): Promise<string | null> {
  if (linkFile === undefined) return null;
  let raw: string;
  try {
    raw = await readFile(linkFile, "utf8");
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
  return linkSchema.parse(JSON.parse(raw)).machineId;
}
