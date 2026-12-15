import { chmod, copyFile, mkdtemp, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { sha256Of } from "./verify.ts";

/** AppImage sets this to the original file, outside its read-only mount. */
export function appImagePath(): string | undefined {
  if (process.platform !== "linux" || process.arch !== "x64") return undefined;
  return z
    .string()
    .regex(/^\/[^\r\n]+$/)
    .safeParse(process.env.APPIMAGE).data;
}

export async function checkImage(file: string, digest: string): Promise<void> {
  if (`sha256:${(await sha256Of(file)).toString("hex")}` !== digest)
    throw new Error("AppImage does not match the signed release manifest");
}

/** Copy beside the executable so the final rename is atomic even across mounts. */
export async function stageImage(
  app: string,
  source: string,
  digest: string | undefined,
): Promise<string> {
  if (!digest) throw new Error("Missing signed AppImage digest");
  const dir = await mkdtemp(join(dirname(app), ".felis-update-"));
  const file = join(dir, "next.AppImage");
  try {
    await copyFile(source, file);
    await checkImage(file, digest);
    await chmod(file, 0o755);
    return file;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
