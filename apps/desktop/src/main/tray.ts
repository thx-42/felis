import { app, Menu, Tray } from "electron";
import { t } from "../i18n.ts";
import type { Actions } from "./actions.ts";
import type { PanelWindow } from "./panel/panel-window.ts";
import { calmCat, catPlayer } from "./tray-cat.ts";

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
      enabled: process.platform === "linux" || current !== undefined,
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
 * click opens the panel (D-253), a right click the short menu.
 */
export function installTray(
  actions: Actions,
  host: () => string | undefined,
  panel: PanelWindow,
) {
  const created = new Tray(calmCat());
  const mood = catPlayer(created);
  created.setToolTip(t("tray.tooltip"));
  // Built when opened, so it always shows the current instance.
  const menu = () => {
    panel.hide();
    created.popUpContextMenu(shortMenu(actions, host()));
  };
  if (process.platform === "linux") {
    created.setContextMenu(shortMenu(actions, host()));
    created.on("click", actions.open);
  } else created.on("click", () => panel.toggle(created.getBounds()));
  created.on("right-click", menu);
  return {
    menu,
    stop: () => mood.stop(),
    /** What waits for an answer, and the agents at work. */
    show: (waiting: number, working: number) => {
      mood.set(waiting > 0 ? "asking" : working > 0 ? "working" : "calm");
      if (created.isDestroyed() || process.platform === "linux") return;
      created.setTitle(waiting > 0 ? String(waiting) : "", {
        fontType: "monospacedDigit",
      });
    },
  };
}
