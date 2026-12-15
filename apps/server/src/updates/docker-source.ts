import {
  type Channel,
  channelOf,
  isNewer,
  newestRelease,
  releaseListUrl,
  updateManifestSchema,
  z,
} from "@felis/shared";
import type { SpawnerLink } from "../computers/link.ts";
import { AppError } from "../errors.ts";
import type { UpdateSource } from "./source.ts";

const headers = { "user-agent": "felis" };
const answerWithinMs = 30_000;
const downloadWithinMs = 30 * 60_000;
const manifestName = "felis-update.json";

const releaseSchema = z.object({
  tag_name: z.string(),
  assets: z.array(
    z.object({ name: z.string(), browser_download_url: z.url() }),
  ),
});

async function read(url: string): Promise<Response> {
  let response: Response;
  try {
    const signal = AbortSignal.timeout(answerWithinMs);
    response = await fetch(url, { headers, signal });
  } catch (error) {
    throw new AppError("UPDATE_UNREACHABLE", "updates:errors.unreachable", {
      cause: error,
    });
  }
  if (!response.ok) {
    throw new AppError("UPDATE_UNREACHABLE", "updates:errors.unreachable", {
      cause: new Error(`HTTP ${response.status} for ${url}`),
    });
  }
  return response;
}

/** The channel's latest release: nightly takes the newest of them all. */
async function latestOf(latestUrl: string, channel: Channel) {
  if (channel === "stable") {
    return releaseSchema.parse(await (await read(latestUrl)).json());
  }
  const list = await (await read(releaseListUrl(latestUrl))).json();
  // A release without a manifest, as before updates existed, offers nothing.
  return newestRelease(
    z
      .array(releaseSchema)
      .parse(list)
      .filter(({ assets }) => assets.some(({ name }) => name === manifestName)),
  );
}

/** The signed manifest of the channel's latest release, when it is later. */
async function signedRelease(
  releasesUrl: string,
  current: string,
  channel: Channel,
) {
  const release = await latestOf(releasesUrl, channel);
  if (!release || !isNewer(release.tag_name, current)) return undefined;
  const urlOf = (name: string) =>
    release.assets.find((asset) => asset.name === name)?.browser_download_url;
  const manifestUrl = urlOf(manifestName);
  const signatureUrl = urlOf(`${manifestName}.sig`);
  // Published before updates existed, or without our key.
  if (manifestUrl === undefined || signatureUrl === undefined) return undefined;
  return {
    manifest: await (await read(manifestUrl)).text(),
    signature: (await (await read(signatureUrl)).text()).trim(),
  };
}

/** Our published images, which the spawner checks, downloads and starts (D-237). */
export function dockerSource(
  link: Pick<SpawnerLink, "connected" | "request">,
  releasesUrl: string,
): UpdateSource {
  return {
    async updatable() {
      if (!link.connected()) return undefined;
      const { updatable } = await link.request({ type: "instance.describe" });
      return updatable;
    },
    async fetchLater(current, channel) {
      const release = await signedRelease(releasesUrl, current, channel);
      if (release === undefined) return undefined;
      const { version, highlights } = updateManifestSchema.parse(
        JSON.parse(release.manifest),
      );
      // The tag and the signed manifest may disagree: the signature decides.
      if (!isNewer(version, current)) return undefined;
      if (channel === "stable" && channelOf(version) !== "stable") {
        return undefined;
      }
      await link.request({
        type: "instance.prepare",
        release,
        timeoutMs: downloadWithinMs,
      });
      return {
        version,
        highlights,
        async install() {
          await link.request({ type: "instance.replace", release });
        },
      };
    },
  };
}
