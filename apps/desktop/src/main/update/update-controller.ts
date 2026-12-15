import { join } from "node:path";
import { type AppUpdateReply, channelSchema } from "@felis/shared";
import { app, type WebContents } from "electron";
import { z } from "zod";
import { bridgeChannels } from "../../bridge-api.ts";
import { handleBridge, type Signed } from "../bridge-handler.ts";
import type { LocalServer } from "../local-server.ts";
import { logger } from "../log.ts";
import { appImagePath, pendingImage } from "./appimage.ts";
import { updateKey } from "./key.ts";
import { firstStart, replaceApp } from "./replacement.ts";
import { Updater } from "./updater.ts";

const workDir = () => join(app.getPath("userData"), "updates");

/** Set once the new version works: until then, the old one may come back (D-237). */
export const watchFirstStart = () => firstStart(workDir(), app.getVersion());

export async function applyPendingImage(data: string): Promise<boolean> {
  try {
    const image = appImagePath();
    const key = image && updateKey();
    if (!image || !key || !app.isPackaged) return false;
    const replacement = await pendingImage(
      workDir(),
      image,
      app.getVersion(),
      key,
    );
    if (!replacement) return false;
    await replaceApp(workDir(), {
      ...replacement,
      data,
      reopen: process.argv.includes("--hidden") ? "hidden" : "yes",
    });
    return true;
  } catch (err) {
    logger.warn({ err }, "could not apply the pending AppImage");
    return false;
  }
}

/** Settings › Updates, on the Mac's side (D-199, D-237). */
export function installUpdates(input: {
  page: WebContents;
  signed: () => Signed | undefined;
  local: LocalServer;
  isLocal: () => boolean;
  isVisible: () => boolean;
}): void {
  const { page, local } = input;
  const updater = new Updater(workDir(), {
    local,
    withInstance: input.isLocal,
    isVisible: input.isVisible,
    onChange: (state) => {
      if (!page.isDestroyed()) page.send(bridgeChannels.updateChanged, state);
    },
  });
  const restart = installRestartHandler(updater);
  const handle = (
    channel: string,
    run: (...args: unknown[]) => Promise<unknown>,
  ) => handleBridge(page, input.signed, channel, run);
  handle(bridgeChannels.update, async (check) => {
    if (z.boolean().optional().parse(check) && updater.state().updatable)
      await updater.check();
    return updater.state();
  });
  handle(bridgeChannels.restartToUpdate, () => restart());
  handle(bridgeChannels.setAutoUpdate, (auto) =>
    updater.setAuto(z.boolean().parse(auto)),
  );
  handle(bridgeChannels.setUpdateChannel, (channel) =>
    updater.setChannel(channelSchema.parse(channel)),
  );
  if (updater.state().updatable) {
    local.onUpdateAsk = async (ask): Promise<AppUpdateReply["next"]> => {
      if (ask === "install") {
        await restart(true);
        return undefined;
      }
      await updater.check();
      const { next } = updater.state();
      return next?.state === "ready" ? next : null;
    };
  }
  void updater
    .start()
    .catch((err: unknown) => logger.error({ err }, "updates could not start"));
}

function installRestartHandler(updater: Updater) {
  let installing = false;
  const restart = async (afterReply = false) => {
    if (installing) throw new Error("Update already in progress");
    installing = true;
    try {
      await updater.prepare(true);
    } catch (error) {
      installing = false;
      throw error;
    }
    if (afterReply) setTimeout(() => app.quit(), 500);
    else app.quit();
  };
  // A ready update is put in place as the app quits, when the person wants that.
  app.on("before-quit", (event) => {
    if (installing || updater.state().next?.state !== "ready") return;
    installing = true;
    event.preventDefault();
    void updater
      .onQuit()
      .catch((error: unknown) =>
        logger.error({ err: error }, "the update could not be installed"),
      )
      .finally(() => app.quit());
  });
  return restart;
}
