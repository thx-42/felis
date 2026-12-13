import { isNewer } from "@felis/shared";
import { z } from "zod";

/** The repository the releases come from. */
export const releasesUrl =
  "https://api.github.com/repos/thx-42/felis/releases/latest";

const releaseSchema = z.object({
  tag_name: z.string(),
  body: z.string().nullable().optional(),
  assets: z.array(
    z.object({ name: z.string(), browser_download_url: z.string().url() }),
  ),
});

export type Update = {
  version: string;
  notes: string;
  archiveUrl: string;
  signatureUrl: string;
};

/** The latest release's archive for this Mac, when it is newer than this app. */
export function updateIn(
  raw: unknown,
  current: string,
  arch: string,
): Update | undefined {
  const release = releaseSchema.parse(raw);
  if (!isNewer(release.tag_name, current)) return undefined;
  const name = `felis-mac-${arch}.zip`;
  const archive = release.assets.find((asset) => asset.name === name);
  const signature = release.assets.find(
    (asset) => asset.name === `${name}.sig`,
  );
  if (archive === undefined || signature === undefined) return undefined;
  return {
    version: release.tag_name.replace(/^v/, ""),
    notes: release.body ?? "",
    archiveUrl: archive.browser_download_url,
    signatureUrl: signature.browser_download_url,
  };
}
