import { app, ipcMain, type WebContents } from "electron";
import { z } from "zod";
import { t } from "../../i18n.ts";
import { type PanelOff, panelChannels } from "../../panel-api.ts";
import type { Actions } from "../actions.ts";
import { trustBridge } from "../bridge-handler.ts";
import type { HostScreen } from "../host/host-screen.ts";
import type { InstanceShell } from "../instance-shell.ts";
import { installTray } from "../tray.ts";
import { watchBadge } from "./badge.ts";
import { PanelWindow } from "./panel-window.ts";

const heightSchema = z.number().finite().positive();
/** A page of the instance only: never another site. */
const pathSchema = z
  .string()
  .max(500)
  .regex(/^\/(?![/\\])/);

export type PanelParts = {
  actions: Actions;
  shell: InstanceShell;
  screen: HostScreen;
  folderCount: () => Promise<number>;
};

/** Answers the panel's own window only. */
function handle(
  panel: PanelWindow,
  channel: string,
  run: (arg: unknown) => unknown,
): void {
  ipcMain.handle(channel, (event, arg: unknown) => {
    const contents: WebContents | undefined = panel.contents;
    if (
      !contents ||
      event.sender !== contents ||
      event.senderFrame !== contents.mainFrame
    )
      throw new Error("denied");
    return run(arg);
  });
}

function offWords(host: string | undefined): PanelOff {
  return {
    title: t(host ? "panel.unreachable" : "panel.signedOut"),
    hint: host
      ? t("panel.unreachableHint", { host })
      : t("panel.signedOutHint"),
    retry: t("panel.retry"),
    open: t("tray.open"),
    switchInstance: t("tray.switchInstance"),
  };
}

/** The menu-bar icon, its panel and its count (D-253). */
export function installPanel(parts: PanelParts) {
  const { actions, shell, screen, folderCount } = parts;
  const panel = new PanelWindow(
    () => shell.signed?.origin,
    (window) => trustBridge(window.webContents),
  );
  const tray = installTray(actions, () => shell.name, panel);
  const open = (run: () => void) => {
    panel.hide();
    run();
  };
  handle(panel, panelChannels.state, async () => ({
    host: shell.name ?? "",
    folders: await folderCount(),
    screen: screen.current(),
  }));
  handle(panel, panelChannels.stopScreen, () => screen.stop("stopped"));
  handle(panel, panelChannels.open, (path) =>
    open(() => {
      const page = pathSchema.safeParse(path);
      if (
        page.success &&
        page.data !== "/" &&
        shell.signed &&
        new URL(page.data, shell.signed.origin).origin === shell.signed.origin
      )
        actions.go(page.data);
      else actions.open();
    }),
  );
  handle(panel, panelChannels.menu, () => tray.menu());
  handle(panel, panelChannels.resize, (height) =>
    panel.resize(heightSchema.parse(height)),
  );
  handle(panel, panelChannels.ready, () => panel.ready());
  handle(panel, panelChannels.off, () => offWords(shell.host));
  handle(panel, panelChannels.retry, () => panel.load());
  handle(panel, panelChannels.switchInstance, () =>
    open(actions.switchInstance),
  );
  const badge = watchBadge(
    () => shell.signed,
    (waiting, working) => tray.show(waiting, working),
  );
  app.on("will-quit", () => {
    badge.stop();
    tray.stop();
  });
  return {
    forget() {
      panel.forget();
      badge.reset();
    },
  };
}
