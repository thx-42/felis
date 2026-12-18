import { dirname, join } from "node:path";
import { developmentVersion } from "@felis/shared";
import { app } from "electron";
import type { LocalFiles } from "./local-files.ts";
import {
  installRuntime,
  loadRuntimeImages,
  type RuntimeImages,
  saveRuntimeImages,
  serverEntry,
} from "./local-runtime.ts";
import { localMacDir, macFiles, spawnerUrl } from "./mac-link.ts";
import { updateKey } from "./update/key.ts";
import { manifestFor, releaseDownloads } from "./update/release.ts";

export type ServerRoot = { root: string; images: RuntimeImages | undefined };

/** Where the unpacked server keeps its files. */
export function serverPaths(root: string) {
  return {
    entry: serverEntry(root),
    web: join(root, "apps", "web", "dist"),
    nodeBundle: join(import.meta.dirname, "felis-node.mjs"),
  };
}

export function serverEnv(
  files: LocalFiles,
  root: string,
  origin: string,
  updatedBy: "app" | "docker",
) {
  const paths = serverPaths(root);
  return {
    ...process.env,
    NODE_ENV: "production",
    FELIS_LISTEN: `127.0.0.1:${new URL(origin).port}`,
    FELIS_ORIGIN: origin,
    FELIS_DATA_DIR: files.data,
    FELIS_WEB_DIR: paths.web,
    FELIS_NODE_BUNDLE: paths.nodeBundle,
    FELIS_SETUP_TOKEN_FILE: files.setupToken,
    FELIS_VERSION: app.isPackaged ? app.getVersion() : developmentVersion,
    FELIS_UPDATED_BY: updatedBy,
    // Machines and their pairing: this Mac links itself through them (D-202).
    FELIS_SPAWNER_TOKEN_FILE: join(files.data, "spawner.token"),
    // This Mac, once linked: shown with « Ce serveur » as one (D-289).
    FELIS_HOST_LINK_FILE: macFiles(localMacDir(dirname(files.dir))).link,
  };
}

export function computersEnv(files: LocalFiles, origin: string, image: string) {
  return {
    ...process.env,
    FELIS_SPAWNER_URL: spawnerUrl(origin),
    FELIS_SPAWNER_TOKEN_FILE: join(files.data, "spawner.token"),
    FELIS_NO_HOST: "1",
    FELIS_COMPUTER_IMAGE: image,
    // The image's own network: the compose one does not exist on a Mac.
    FELIS_COMPUTER_NETWORK: "bridge",
  };
}

/**
 * The server's code and pages: fetched from this version's release the first
 * time (D-202), straight from the repository in development. Its signed
 * manifest names the images this version runs (D-237).
 */
export async function serverRoot(
  dir: string,
  onBytes: (done: number, total: number) => void,
): Promise<ServerRoot> {
  if (!app.isPackaged) {
    return {
      root: join(import.meta.dirname, "..", "..", ".."),
      images: undefined,
    };
  }
  if (process.platform === "linux") {
    const root = join(process.resourcesPath, "server");
    return { root, images: await loadRuntimeImages(root) };
  }
  const publicKey = updateKey();
  if (publicKey === undefined) {
    throw new Error(
      "this build has no release key: it cannot fetch the server",
    );
  }
  const version = app.getVersion();
  const archiveUrl = `${releaseDownloads}/v${version}/felis-server-mac-${process.arch}.tar.gz`;
  const root = await installRuntime(
    dir,
    version,
    { archiveUrl, signatureUrl: `${archiveUrl}.sig`, publicKey },
    onBytes,
  );
  let images = await loadRuntimeImages(root);
  if (images === undefined) {
    images = (await manifestFor(version, publicKey)).images;
    await saveRuntimeImages(root, images);
  }
  return { root, images };
}
