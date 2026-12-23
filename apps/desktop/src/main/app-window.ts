import { join } from "node:path";
import {
  BaseWindow,
  ipcMain,
  type Menu,
  nativeTheme,
  session,
  WebContentsView,
} from "electron";
import { z } from "zod";
import { t } from "../i18n.ts";
import { guardNavigation, prepareSession } from "./instance-session.ts";
import { linuxIcon } from "./linux-desktop.ts";
import { stripDragChannels } from "./strip-status.ts";

const pointSchema = z.object({ x: z.number(), y: z.number() });
const deltaSchema = z.tuple([z.number().finite(), z.number().finite()]);

/** Height of the strip above the instance, with the window buttons. */
const stripHeight = 30;
const linux = process.platform === "linux";
const partition = "persist:instance";

const appFolder = join(import.meta.dirname, "..");
const page = (name: string) => join(appFolder, "src/renderer", `${name}.html`);
const preload = (name: string) => join(appFolder, "dist", `${name}.cjs`);

/**
 * The app's only window: a strip with the macOS buttons, the instance under
 * it, and the launcher on top while signing in or loading.
 */
export class AppWindow {
  readonly window: BaseWindow;
  popup: Menu | undefined;
  readonly strip: WebContentsView;
  readonly instance: WebContentsView;
  launcher: WebContentsView | undefined;

  constructor() {
    this.window = new BaseWindow({
      width: 1180,
      height: 768,
      minWidth: 760,
      minHeight: 520,
      show: false,
      ...(linux
        ? {
            icon: linuxIcon,
            frame: false,
            titleBarStyle: "hidden" as const,
            autoHideMenuBar: true,
          }
        : {}),
      ...(process.platform === "darwin"
        ? {
            titleBarStyle: "hiddenInset" as const,
            trafficLightPosition: { x: 14, y: 9 },
          }
        : {}),
      backgroundColor: nativeTheme.shouldUseDarkColors ? "#0b0b0d" : "#f6f6f7",
    });
    if (linux) {
      this.window.setMenu(null);
      this.window.setMenuBarVisibility(false);
    }
    prepareSession(session.fromPartition(partition));
    this.strip = new WebContentsView({
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        preload: preload("strip"),
      },
    });
    this.instance = new WebContentsView({
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        partition,
        preload: preload("instance"),
      },
    });
    this.instance.setBackgroundColor("#0b0b0d");
    guardNavigation(this.instance.webContents);
    guardNavigation(this.strip.webContents);
    this.window.contentView.addChildView(this.instance);
    this.window.contentView.addChildView(this.strip);
    const query: Record<string, string> = linux
      ? {
          menu: t("titlebar.menu"),
          minimize: t("titlebar.minimize"),
          zoom: t("titlebar.zoom"),
          close: t("menu.close"),
        }
      : {};
    void this.strip.webContents.loadFile(page("strip"), { query });
    this.window.on("resize", () => this.layout());
    this.layout();
    this.#followStrip();
  }

  /** The strip drags and zooms the window: the system's drag regions fail on recent macOS. */
  #followStrip(): void {
    const fromStrip = (event: { sender: unknown }) =>
      event.sender === this.strip.webContents;
    if (linux) {
      ipcMain.on(stripDragChannels.minimize, (event) => {
        if (fromStrip(event)) this.window.minimize();
      });
      ipcMain.on(stripDragChannels.close, (event) => {
        if (fromStrip(event)) this.window.close();
      });
      ipcMain.on(stripDragChannels.menu, (event) => {
        if (fromStrip(event))
          this.popup?.popup({
            window: this.window,
            x: 4,
            y: stripHeight,
          });
      });
    }
    let origin: [number, number] = [0, 0];
    ipcMain.on(stripDragChannels.start, (event) => {
      if (fromStrip(event))
        origin = this.window.getPosition() as [number, number];
    });
    ipcMain.on(stripDragChannels.move, (event, ...delta: unknown[]) => {
      const moved = deltaSchema.safeParse(delta);
      if (!fromStrip(event) || !moved.success) return;
      const [dx, dy] = moved.data;
      this.window.setPosition(
        Math.round(origin[0] + dx),
        Math.round(origin[1] + dy),
      );
    });
    ipcMain.on(stripDragChannels.zoom, (event) => {
      if (!fromStrip(event)) return;
      if (this.window.isMaximized()) this.window.unmaximize();
      else this.window.maximize();
    });
  }

  layout(): void {
    const { width, height } = this.window.getContentBounds();
    this.strip.setBounds({ x: 0, y: 0, width, height: stripHeight });
    this.instance.setBounds({
      x: 0,
      y: stripHeight,
      width,
      height: height - stripHeight,
    });
    const y = linux ? stripHeight : 0;
    this.launcher?.setBounds({ x: 0, y, width, height: height - y });
  }

  /** Covers the window with the launcher, which plays the animation and signs in. */
  showLauncher(): WebContentsView {
    this.hideLauncher();
    const launcher = new WebContentsView({
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        preload: preload("launcher"),
      },
    });
    launcher.setBackgroundColor("#00000000");
    guardNavigation(launcher.webContents);
    this.window.contentView.addChildView(launcher);
    this.launcher = launcher;
    this.layout();
    void launcher.webContents.loadFile(page("launcher"));
    return launcher;
  }

  hideLauncher(): void {
    if (this.launcher === undefined) return;
    this.window.contentView.removeChildView(this.launcher);
    this.launcher.webContents.close();
    this.launcher = undefined;
  }

  /** Where the title bar's cat sits, for the launch animation to land on it. */
  async catCentre(): Promise<{ x: number; y: number }> {
    const centre: unknown = await this.strip.webContents.executeJavaScript(
      `(() => { const box = document.getElementById("cat").getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`,
    );
    const point = pointSchema.parse(centre);
    return linux ? { x: point.x, y: point.y - stripHeight } : point;
  }

  show(): void {
    if (this.window.isMinimized()) this.window.restore();
    this.window.show();
    this.window.focus();
  }
}
