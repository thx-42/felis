import { join } from "node:path";
import { type AppUpdateReply, channelSchema } from "@felis/shared";
import { app, type WebContents } from "electron";
import { z } from "zod";
import { bridgeChannels } from "../../bridge-api.ts";
import { handleBridge, type Signed } from "../bridge-handler.ts";
import type { LocalServer } from "../local-server.ts";
import { logger } from "../log.ts";
import { firstStart } from "./replacement.ts";
import { Updater } from "./updater.ts";

const workDir = () => join(app.getPath("userData"), "updates");

/** Set once the new version works: until then, the old one may come back (D-237). */
export const watchFirstStart = () => firstStart(workDir(), app.getVersion());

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
  let installing = false;
  const restart = async () => {
    installing = true;
    try {
      await updater.install(true);
    } catch (error) {
      installing = false;
      throw error;
    }
    app.quit();
  };
  const handle = (
    channel: string,
    run: (...args: unknown[]) => Promise<unknown>,
  ) => handleBridge(page, input.signed, channel, run);
  handle(bridgeChannels.update, async (check) => {
    if (z.boolean().optional().parse(check) && updater.state().updatable)
      await updater.check();
    return updater.state();
  });
  handle(bridgeChannels.restartToUpdate, restart);
  handle(bridgeChannels.setAutoUpdate, (auto) =>
    updater.setAuto(z.boolean().parse(auto)),
  );
  handle(bridgeChannels.setUpdateChannel, (channel) =>
    updater.setChannel(channelSchema.parse(channel)),
  );
  if (updater.state().updatable) {
    local.onUpdateAsk = async (ask): Promise<AppUpdateReply["next"]> => {
      if (ask === "install") {
        // Answered first: the server that asks is about to stop.
        setTimeout(() => {
          void restart().catch((error: unknown) =>
            logger.error({ err: error }, "the update could not be installed"),
          );
        }, 500);
        return undefined;
      }
      await updater.check();
      const { next } = updater.state();
      return next?.state === "ready" ? next : null;
    };
  }
  // A ready update is put in place as the app quits, when the person wants that.
  app.on("before-quit", (event) => {
    if (installing || updater.state().next?.state !== "ready") return;
    installing = true;
    event.preventDefault();
    void updater
      .installsAlone()
      .then((alone) => (alone ? updater.install(false) : undefined))
      .catch((error: unknown) =>
        logger.error({ err: error }, "the update could not be installed"),
      )
      .finally(() => app.quit());
  });
  void updater
    .start()
    .catch((error: unknown) =>
      logger.error({ err: error }, "updates could not start"),
    );
}
