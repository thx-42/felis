import { createHash } from "node:crypto";
import {
  type Channel,
  channelOf,
  type Highlight,
  isNewer,
  newestRelease,
  releaseListUrl,
  type UpdateManifest,
  updateManifestSchema,
} from "@felis/shared";
import { z } from "zod";
import { signedDigest } from "./verify.ts";

/** Where the repository's releases live. */
export const releaseDownloads =
  "https://github.com/thx-42/felis/releases/download";

/** The repository the releases come from. */
export const releasesUrl =
  "https://api.github.com/repos/thx-42/felis/releases/latest";

const headers = { "user-agent": "felis-desktop" };
const manifestName = "felis-update.json";
const answerWithinMs = 15_000;
const maxTextBytes = 2_000_000;

const releaseSchema = z.object({
  tag_name: z.string(),
  assets: z.array(
    z.object({ name: z.string(), browser_download_url: z.url() }),
  ),
});

export type Update = {
  version: string;
  highlights: Highlight[];
  images: UpdateManifest["images"];
  /** The app's archive, then its server's: each has its signature beside it. */
  appUrl: string;
  serverUrl?: string;
  linuxX64?: string;
  proof?: { manifest: string; signature: string };
};

async function textAt(url: string): Promise<string> {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(answerWithinMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxTextBytes) {
      await reader.cancel();
      throw new Error(`the answer from ${url} is too large`);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Reads a manifest and its signature, and refuses one not signed by our key. */
export function verifiedManifest(
  manifest: string,
  signature: string,
  publicKey: string,
): UpdateManifest {
  const digest = createHash("sha256").update(manifest, "utf8").digest();
  if (!signedDigest(digest, signature, publicKey)) {
    throw new Error("the update's manifest is not signed by felis's key");
  }
  return updateManifestSchema.parse(JSON.parse(manifest));
}

/** The signed manifest of one released version. */
export async function manifestFor(
  version: string,
  publicKey: string,
): Promise<UpdateManifest> {
  const url = `${releaseDownloads}/v${version}/${manifestName}`;
  const manifest = verifiedManifest(
    await textAt(url),
    await textAt(`${url}.sig`),
    publicKey,
  );
  if (manifest.version !== version) {
    throw new Error(
      `the signed manifest is for ${manifest.version}, not ${version}`,
    );
  }
  return manifest;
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
  { channel = channelOf(current), url = releasesUrl, linux = false } = {},
): Promise<Update | undefined> {
  const release = await latestOf(url, channel);
  if (!release || !isNewer(release.tag_name, current)) return undefined;
  const urlOf = (name: string) =>
    release.assets.find((asset) => asset.name === name)?.browser_download_url;
  const appUrl = urlOf(
    linux ? `felis-linux-${arch}.AppImage` : `felis-mac-${arch}.zip`,
  );
  const serverUrl = urlOf(`felis-server-mac-${arch}.tar.gz`);
  const manifestUrl = urlOf(manifestName);
  if (!appUrl || !manifestUrl) return undefined;
  const manifest = await textAt(manifestUrl);
  const signature = await textAt(`${manifestUrl}.sig`);
  const { version, highlights, images, linuxX64 } = verifiedManifest(
    manifest,
    signature,
    publicKey,
  );
  // An older release is signed too: its known flaws must not come back.
  if (!isNewer(version, current)) return undefined;
  if (channel === "stable" && channelOf(version) !== "stable") return undefined;
  if (linux) {
    if (arch !== "x64" || !linuxX64 || release.tag_name !== `v${version}`)
      return undefined;
    return {
      version,
      highlights,
      images,
      appUrl,
      linuxX64,
      proof: { manifest, signature },
    };
  }
  if (!serverUrl) return undefined;
  return { version, highlights, images, appUrl, serverUrl };
}
