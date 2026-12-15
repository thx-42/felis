import { join } from "node:path";
import { app, Menu, nativeImage, Tray } from "electron";
import { t } from "../i18n.ts";
import type { Actions } from "./actions.ts";
import type { PanelWindow } from "./panel/panel-window.ts";

let tray: Tray | undefined;

function shortMenu(actions: Actions, current: string | undefined): Menu {
  return Menu.buildFromTemplate([
    ...(current === undefined
      ? []
      : [
          { label: t("tray.connected", { host: current }), enabled: false },
          { type: "separator" as const },
        ]),
    {
      label: t("tray.open"),
      accelerator: "CommandOrControl+0",
      click: actions.open,
    },
    { type: "separator" },
    { label: t("tray.switchInstance"), click: actions.switchInstance },
    {
      label: t("tray.settings"),
      accelerator: "CommandOrControl+,",
      enabled: current !== undefined,
      click: () => actions.go("/settings"),
    },
    {
      label: t("tray.quit"),
      accelerator: "CommandOrControl+Q",
      click: () => app.quit(),
    },
  ]);
}

/**
 * The cat in the menu bar: felis stays there when its window is closed. A
 * click opens the panel (D-252), a right click the short menu.
 */
export function installTray(
  actions: Actions,
  host: () => string | undefined,
  panel: PanelWindow,
) {
  const icon = nativeImage.createFromPath(
    join(import.meta.dirname, "..", "assets", "trayTemplate.png"),
  );
  icon.setTemplateImage(true);
  const created = new Tray(icon);
  tray = created;
  created.setToolTip(t("tray.tooltip"));
  // Built when opened, so it always shows the current instance.
  const menu = () => {
    panel.hide();
    created.popUpContextMenu(shortMenu(actions, host()));
  };
  created.on("click", () => panel.toggle(created.getBounds()));
  created.on("right-click", menu);
  return {
    menu,
    count: (count: number) =>
      tray?.setTitle(count > 0 ? String(count) : "", {
        fontType: "monospacedDigit",
      }),
  };
}
