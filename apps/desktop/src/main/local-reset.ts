import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import type { AppWindow } from "./app-window.ts";
import type { InstanceShell } from "./instance-shell.ts";
import type { LauncherController } from "./launcher-controller.ts";
import type { LocalServer } from "./local-server.ts";
import { logger } from "./log.ts";
import { localMacDir } from "./mac-link.ts";

/**
 * Erases this Mac's instance, a nightly's reset (D-259): its data, the account
 * the app made in it and this Mac's link to it. The downloaded server and the
 * port stay, so it starts again quickly, at the same address.
 */
export async function eraseLocal(local: LocalServer): Promise<void> {
  await local.stopped();
  const { files } = local;
  const gone = [
    files.data,
    files.account,
    files.setupToken,
    localMacDir(dirname(files.dir)),
  ];
  await Promise.all(
    gone.map((path) => rm(path, { recursive: true, force: true })),
  );
}

/** When the local server asks for it: erased, then back to the first launch. */
export function installLocalReset(input: {
  local: LocalServer;
  shell: Pick<InstanceShell, "leave" | "signed">;
  launcher: Pick<LauncherController, "prepare">;
  view: Pick<AppWindow, "showLauncher" | "show">;
  isLocal: (origin: string) => Promise<boolean>;
}): void {
  const { local, shell, launcher, view } = input;
  local.onReset = async () => {
    let showLauncher = false;
    try {
      const shown = shell.signed?.origin;
      const wasLocal = shown !== undefined && (await input.isLocal(shown));
      showLauncher = shown === undefined || wasLocal;
      if (wasLocal) await shell.leave();
      await eraseLocal(local);
    } catch (error) {
      logger.error({ err: error }, "this Mac's instance could not be erased");
    }
    if (showLauncher) {
      launcher.prepare("first");
      view.showLauncher();
      view.show();
    }
  };
}
