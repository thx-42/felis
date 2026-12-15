import { existsSync } from "node:fs";
import {
  chmod,
  copyFile,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { isNewer } from "@felis/shared";
import { z } from "zod";
import { type Update, verifiedManifest } from "./release.ts";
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

const pending = (work: string) => join(work, "pending-image.json");
const proofSchema = z.object({
  manifest: z.string(),
  signature: z.string(),
  app: z.string(),
});

/** Leave the old executable in place until it can supervise the next launch. */
export async function deferImage(
  work: string,
  app: string,
  proof: Update["proof"],
) {
  if (!proof) throw new Error("Missing signed AppImage manifest");
  await writeFile(pending(work), JSON.stringify({ ...proof, app }), {
    mode: 0o600,
  });
}

export async function pendingImage(
  work: string,
  app: string,
  current: string,
  key: string,
) {
  const file = pending(work);
  if (!existsSync(file)) return;
  const raw = await readFile(file, "utf8");
  await rm(file);
  const proof = proofSchema.parse(JSON.parse(raw));
  if (proof.app !== app) return;
  const { version, linuxX64 } = verifiedManifest(
    proof.manifest,
    proof.signature,
    key,
  );
  if (!isNewer(version, current)) return;
  const next = await stageImage(
    app,
    join(work, version, "felis.AppImage"),
    linuxX64,
  );
  return { version, from: current, app, next };
}
