import { join } from "node:path";
import { app, Menu, nativeImage, Tray } from "electron";
import { t } from "../i18n.ts";
import type { Actions } from "./actions.ts";
import type { PanelWindow } from "./panel/panel-window.ts";

let tray: Tray | undefined;

/** How long each picture of the waiting cat stays (D-252). */
const flickerMs = 500;

function catImage(name: string) {
  const image = nativeImage.createFromPath(
    join(import.meta.dirname, "..", "assets", name),
  );
  image.setTemplateImage(true);
  return image;
}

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
  const calm = catImage("trayTemplate.png");
  const alert = catImage("trayAlertTemplate.png");
  const created = new Tray(calm);
  tray = created;
  created.setToolTip(t("tray.tooltip"));
  // Built when opened, so it always shows the current instance.
  const menu = () => {
    panel.hide();
    created.popUpContextMenu(shortMenu(actions, host()));
  };
  created.on("click", () => panel.toggle(created.getBounds()));
  created.on("right-click", menu);
  let flicker: NodeJS.Timeout | undefined;
  /** The cat perks up and squints while something waits for an answer. */
  const animate = (waiting: boolean) => {
    if (waiting === (flicker !== undefined)) return;
    if (!waiting) {
      clearInterval(flicker);
      flicker = undefined;
      created.setImage(calm);
      return;
    }
    let raised = true;
    created.setImage(alert);
    flicker = setInterval(() => {
      raised = !raised;
      created.setImage(raised ? alert : calm);
    }, flickerMs);
  };
  return {
    menu,
    count: (count: number) => {
      animate(count > 0);
      created.setTitle(count > 0 ? String(count) : "", {
        fontType: "monospacedDigit",
      });
    },
  };
}
