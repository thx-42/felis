import { join } from "node:path";
import { BrowserWindow, nativeTheme, type Rectangle, screen } from "electron";
import { guardNavigation } from "../instance-session.ts";

const width = 372;
const heights = { least: 160, most: 640, first: 420 };
/** How long the instance's panel has to say it shows, before the fallback. */
const readyMs = 6000;

const appFolder = join(import.meta.dirname, "..");

/** Under the menu-bar icon, without leaving its screen. */
export function placeUnder(icon: Rectangle, area: Rectangle, wide: number) {
  const centred = Math.round(icon.x + icon.width / 2 - wide / 2);
  const x = Math.min(
    Math.max(centred, area.x + 8),
    area.x + area.width - wide - 8,
  );
  return { x, y: area.y + 4 };
}

/**
 * The menu-bar panel (D-253): the instance's /panel page, or a small local
 * screen when there is no instance, it cannot be reached or it is too old.
 */
export class PanelWindow {
  #window: BrowserWindow | undefined;
  #waiting: NodeJS.Timeout | undefined;
  /** The origin whose panel shows, or undefined while the fallback does. */
  #shown: string | undefined;
  #hiddenAt = 0;
  #navigation = 0;
  readonly #origin: () => string | undefined;
  readonly #prepare: (window: BrowserWindow) => void;

  constructor(
    origin: () => string | undefined,
    prepare: (window: BrowserWindow) => void,
  ) {
    this.#origin = origin;
    this.#prepare = prepare;
  }

  get contents() {
    return this.#window?.webContents;
  }

  toggle(icon: Rectangle): void {
    if (this.#window?.isVisible()) {
      this.hide();
      return;
    }
    // The click on the icon blurred the panel first: do not open it again.
    if (Date.now() - this.#hiddenAt < 200) return;
    const window = this.#window ?? this.#create();
    const area = screen.getDisplayMatching(icon).workArea;
    const { x, y } = placeUnder(icon, area, width);
    window.setPosition(x, y);
    window.show();
    const origin = this.#origin();
    if (origin === undefined || origin !== this.#shown) this.load();
  }

  hide(): void {
    if (!this.#window?.isVisible()) return;
    this.#hiddenAt = Date.now();
    this.#window.hide();
  }

  /** Asks the instance for its panel again. */
  load(): void {
    const window = this.#window;
    if (window === undefined) return;
    const navigation = ++this.#navigation;
    clearTimeout(this.#waiting);
    const origin = this.#origin();
    if (origin === undefined) {
      this.#fallback();
      return;
    }
    this.#shown = origin;
    this.#waiting = setTimeout(() => this.#fallback(), readyMs);
    void window.loadURL(`${origin}/panel`).catch(() => {
      if (navigation === this.#navigation) this.#fallback();
    });
  }

  /** Signed in or out: what is loaded belongs to the instance before. */
  forget(): void {
    // Discard the previous session's page, including its cached conversations.
    this.#window?.destroy();
  }

  /** The instance's page shows. */
  ready(): void {
    clearTimeout(this.#waiting);
  }

  resize(height: number): void {
    const window = this.#window;
    if (window === undefined) return;
    const fitted = Math.min(Math.max(height, heights.least), heights.most);
    window.setContentSize(width, Math.round(fitted));
  }

  #fallback(): void {
    this.#navigation++;
    clearTimeout(this.#waiting);
    this.#shown = undefined;
    const page = join(appFolder, "src/renderer", "panel-off.html");
    void this.#window?.loadFile(page).catch(() => {});
  }

  #create(): BrowserWindow {
    const window = new BrowserWindow({
      width,
      height: heights.first,
      useContentSize: true,
      show: false,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      // A panel shows over full-screen apps, without switching space.
      type: "panel",
      alwaysOnTop: true,
      backgroundColor: nativeTheme.shouldUseDarkColors ? "#0b0b0d" : "#f6f6f7",
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        partition: "persist:instance",
        preload: join(appFolder, "dist", "panel.cjs"),
      },
    });
    // Without skipping the process transform, this call hides the Dock icon and
    // leaves the main window stuck (it turns the app into a menu-bar helper).
    window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
    guardNavigation(window.webContents);
    window.on("blur", () => this.hide());
    window.on("closed", () => {
      this.#navigation++;
      clearTimeout(this.#waiting);
      this.#window = undefined;
      this.#shown = undefined;
    });
    window.webContents.on("before-input-event", (_event, input) => {
      if (input.key === "Escape") this.hide();
    });
    this.#prepare(window);
    this.#window = window;
    return window;
  }
}
