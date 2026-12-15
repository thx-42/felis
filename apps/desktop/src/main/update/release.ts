import { createHash } from "node:crypto";
import {
  type Channel,
  channelOf,
  type Highlight,
  isNewer,
  newestRelease,
  releaseListUrl,
  updateManifestSchema,
} from "@felis/shared";
import { z } from "zod";
import { signedDigest } from "./verify.ts";

/** The repository the releases come from. */
export const releasesUrl =
  "https://api.github.com/repos/thx-42/felis/releases/latest";

const headers = { "user-agent": "felis-desktop" };
const manifestName = "felis-update.json";

const releaseSchema = z.object({
  tag_name: z.string(),
  assets: z.array(
    z.object({ name: z.string(), browser_download_url: z.url() }),
  ),
});

export type Update = {
  version: string;
  highlights: Highlight[];
  /** The app's archive, then its server's: each has its signature beside it. */
  appUrl: string;
  serverUrl: string;
};

async function textAt(url: string): Promise<string> {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.text();
}

/** The channel's latest release: nightly takes the newest of them all. */
async function latestOf(url: string, channel: Channel) {
  if (channel === "stable") {
    return releaseSchema.parse(JSON.parse(await textAt(url)));
  }
  const list = JSON.parse(await textAt(releaseListUrl(url)));
  // A release without a manifest, as before updates existed, offers nothing.
  return newestRelease(
    z
      .array(releaseSchema)
      .parse(list)
      .filter(({ assets }) => assets.some(({ name }) => name === manifestName)),
  );
}

/** The channel's latest for this Mac, when it is newer than this app and ours. */
export async function latestUpdate(
  current: string,
  arch: string,
  publicKey: string,
  { channel = channelOf(current), url = releasesUrl } = {},
): Promise<Update | undefined> {
  const release = await latestOf(url, channel);
  if (!release || !isNewer(release.tag_name, current)) return undefined;
  const urlOf = (name: string) =>
    release.assets.find((asset) => asset.name === name)?.browser_download_url;
  const appUrl = urlOf(`felis-mac-${arch}.zip`);
  const serverUrl = urlOf(`felis-server-mac-${arch}.tar.gz`);
  const manifestUrl = urlOf(manifestName);
  if (!appUrl || !serverUrl || !manifestUrl) return undefined;
  const manifest = await textAt(manifestUrl);
  const digest = createHash("sha256").update(manifest, "utf8").digest();
  if (!signedDigest(digest, await textAt(`${manifestUrl}.sig`), publicKey)) {
    throw new Error("the update's manifest is not signed by felis's key");
  }
  const { version, highlights } = updateManifestSchema.parse(
    JSON.parse(manifest),
  );
  // An older release is signed too: its known flaws must not come back.
  if (!isNewer(version, current)) return undefined;
  if (channel === "stable" && channelOf(version) !== "stable") return undefined;
  return { version, highlights, appUrl, serverUrl };
}
