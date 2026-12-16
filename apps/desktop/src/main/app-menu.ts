import { app, Menu, type MenuItemConstructorOptions } from "electron";
import { t } from "../i18n.ts";
import { installGuideUrl } from "../launcher-api.ts";
import type { Actions } from "./actions.ts";
import { openOutside } from "./instance-session.ts";

/** The macOS menu bar or the Linux title bar popup, translated, with the app's own commands. */
export function installAppMenu(actions: Actions): Menu | undefined {
  if (process.platform === "linux") {
    // Keep this popup separate from the desktop environment's global menu.
    return Menu.buildFromTemplate([
      { label: `${app.name} ${app.getVersion()}`, enabled: false },
      { type: "separator" },
      { label: t("menu.settings"), click: () => actions.go("/settings") },
      { label: t("menu.switchInstance"), click: actions.switchInstance },
      { label: t("menu.signOut"), click: actions.signOut },
      { type: "separator" },
      { role: "editMenu", label: t("menu.edit") },
      { role: "viewMenu", label: t("menu.view") },
      { type: "separator" },
      { role: "quit", label: t("menu.quit") },
    ]);
  }
  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: "about", label: t("menu.about") },
        { type: "separator" },
        {
          label: t("menu.settings"),
          accelerator: "CommandOrControl+,",
          click: () => actions.go("/settings"),
        },
        { type: "separator" },
        { role: "hide", label: t("menu.hide") },
        { role: "hideOthers", label: t("menu.hideOthers") },
        { role: "unhide", label: t("menu.showAll") },
        { type: "separator" },
        { role: "quit", label: t("menu.quit") },
      ],
    },
    {
      label: t("menu.file"),
      submenu: [
        {
          label: t("menu.openFolder"),
          accelerator: "CommandOrControl+O",
          click: () => actions.go("/settings?section=mac"),
        },
        { type: "separator" },
        { label: t("menu.switchInstance"), click: actions.switchInstance },
        { label: t("menu.signOut"), click: actions.signOut },
        { type: "separator" },
        { role: "close", label: t("menu.close") },
      ],
    },
    {
      label: t("menu.edit"),
      submenu: [
        { role: "undo", label: t("menu.undo") },
        { role: "redo", label: t("menu.redo") },
        { type: "separator" },
        { role: "cut", label: t("menu.cut") },
        { role: "copy", label: t("menu.copy") },
        { role: "paste", label: t("menu.paste") },
        { role: "selectAll", label: t("menu.selectAll") },
      ],
    },
    {
      label: t("menu.view"),
      submenu: [
        { role: "reload", label: t("menu.reload") },
        { type: "separator" },
        { role: "resetZoom", label: t("menu.actualSize") },
        { role: "zoomIn", label: t("menu.zoomIn") },
        { role: "zoomOut", label: t("menu.zoomOut") },
        { type: "separator" },
        { role: "togglefullscreen", label: t("menu.fullScreen") },
      ],
    },
    {
      label: t("menu.window"),
      role: "windowMenu",
      submenu: [
        {
          label: t("tray.open"),
          accelerator: "CommandOrControl+0",
          click: actions.open,
        },
        { role: "minimize", label: t("menu.minimize") },
        { role: "zoom", label: t("menu.zoom") },
        { type: "separator" },
        { role: "front", label: t("menu.front") },
      ],
    },
    {
      label: t("menu.help"),
      role: "help",
      submenu: [
        { label: t("menu.docs"), click: () => openOutside(installGuideUrl) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  return undefined;
}
