import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { DesktopIntegration } from "@felis/shared";
import { app, Notification, type WebContents } from "electron";
import { z } from "zod";
import { bridgeChannels } from "../bridge-api.ts";
import { t } from "../i18n.ts";
import { handleBridge, type Signed } from "./bridge-handler.ts";
import {
  desktopPlaces,
  installDesktopEntry,
  integrationState,
  linuxIcon,
  refreshDesktopCaches,
  userDataHome,
} from "./linux-desktop.ts";
import { logger } from "./log.ts";
import { appImagePath } from "./update/appimage.ts";

const choiceSchema = z.object({ dismissed: z.boolean() });
const choiceFile = () =>
  join(app.getPath("userData"), "desktop-integration.json");

async function dismissed(): Promise<boolean> {
  const text = await readFile(choiceFile(), "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  });
  if (text === undefined) return false;
  return choiceSchema.parse(JSON.parse(text)).dismissed;
}

/** Whether this AppImage is in the desktop's menu with its icon. */
export async function desktopIntegration(): Promise<DesktopIntegration> {
  const image = appImagePath();
  if (!image) return "unsupported";
  const state = await integrationState(userDataHome(), image, linuxIcon);
  if (state === "installed") return "installed";
  return (await dismissed()) ? "dismissed" : "missing";
}

function notify(body: string) {
  new Notification({ title: "Felis", body, icon: linuxIcon }).show();
}

/** Installs the launcher and the icon, then says how it went. */
export async function installDesktopIntegration(): Promise<DesktopIntegration> {
  const image = appImagePath();
  if (!image) return "unsupported";
  const data = userDataHome();
  try {
    await installDesktopEntry(data, image, linuxIcon);
  } catch (error) {
    logger.error({ err: error }, "could not install the desktop launcher");
    notify(t("integration.failed"));
    return desktopIntegration();
  }
  // The launcher is there; a stale cache only delays the icon until the next login.
  await refreshDesktopCaches(desktopPlaces(data).apps).catch((err: unknown) =>
    logger.warn({ err }, "could not refresh the desktop caches"),
  );
  notify(t("integration.done"));
  return "installed";
}

/** The answers behind the banner of the instance's page. */
export function installLinuxIntegration(
  page: WebContents,
  signed: () => Signed | undefined,
): void {
  const handle = (channel: string, run: () => Promise<unknown>) =>
    handleBridge(page, signed, channel, run);
  handle(bridgeChannels.integration, desktopIntegration);
  handle(bridgeChannels.installIntegration, installDesktopIntegration);
  handle(bridgeChannels.dismissIntegration, async () => {
    await writeFile(choiceFile(), JSON.stringify({ dismissed: true }));
    return desktopIntegration();
  });
}
