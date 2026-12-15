import {
  app,
  type BrowserWindow,
  desktopCapturer,
  ipcMain,
  nativeImage,
  screen,
  shell,
  systemPreferences,
} from "electron";
import { type GuideState, hostChannels } from "../../host-api.ts";
import { logger } from "../log.ts";
import { floating, macLocale } from "./host-windows.ts";

export type MacPermissionKind = "microphone" | "screen" | "accessibility";
type GuidedKind = GuideState["kind"];

/** Where System Settings grants each permission. */
const settingsPane = {
  microphone:
    "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
  screen:
    "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
  accessibility:
    "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
} as const;

const pollMs = 1000;
/** The guide gives up watching after this long. */
const longestMs = 10 * 60_000;
/** How long "Allowed" stays on screen before the guide closes. */
const doneMs = 2500;
const size = { width: 520, height: 280 };

/** `/Applications/Felis.app/Contents/MacOS/Felis` lives in `/Applications/Felis.app`. */
export function bundleOf(exe: string): string | undefined {
  const at = exe.lastIndexOf(".app/");
  return at === -1 ? undefined : exe.slice(0, at + ".app".length);
}

function isGranted(kind: GuidedKind): boolean {
  if (kind === "accessibility") {
    return systemPreferences.isTrustedAccessibilityClient(false);
  }
  return systemPreferences.getMediaAccessStatus("screen") === "granted";
}

/**
 * macOS adds an app to a permission's list only once it has asked: asking
 * first means Felis is already there, switched off, when the pane opens.
 */
async function enlist(kind: GuidedKind): Promise<void> {
  if (kind === "accessibility") {
    systemPreferences.isTrustedAccessibilityClient(true);
    return;
  }
  await desktopCapturer
    .getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } })
    .catch((error: unknown) =>
      logger.warn({ err: error }, "the screen recording request failed"),
    );
}

/**
 * Helps the person grant a macOS permission: Felis is put in the list, the
 * pane opens, and a small window beside it says what to switch on, with
 * Felis's icon to drag in if it is still missing. It closes once granted.
 */
export class PermissionGuide {
  #window: BrowserWindow | undefined;
  #poll: NodeJS.Timeout | undefined;
  /** What to guide through next, once the one shown is granted. */
  #next: GuidedKind[] = [];
  readonly #bundle = bundleOf(app.getPath("exe"));
  /** Ce Mac redraws when a permission is granted. */
  onGranted: () => void = () => {};

  constructor() {
    ipcMain.on(hostChannels.guideDrag, (event) => {
      if (event.sender !== this.#window?.webContents) return;
      if (this.#bundle === undefined) return;
      event.sender.startDrag({ file: this.#bundle, icon: this.#icon(64) });
    });
    ipcMain.on(hostChannels.guideClose, (event) => {
      if (event.sender === this.#window?.webContents) this.close();
    });
  }

  async open(kind: MacPermissionKind): Promise<void> {
    if (kind === "microphone") return this.#microphone();
    this.close();
    await this.#guide(kind);
  }

  /** What the screen needs and is not granted yet, one after the other. */
  async openMissing(): Promise<void> {
    const missing = (["accessibility", "screen"] as const).filter(
      (kind) => !isGranted(kind),
    );
    const [first, ...rest] = missing;
    if (first === undefined) return;
    this.close();
    this.#next = rest;
    await this.#guide(first);
  }

  close(): void {
    this.#next = [];
    this.#hide();
  }

  /** macOS asks for the microphone itself; only a refusal needs the pane. */
  async #microphone(): Promise<void> {
    if (systemPreferences.getMediaAccessStatus("microphone") === "denied") {
      await shell.openExternal(settingsPane.microphone);
      return;
    }
    await systemPreferences.askForMediaAccess("microphone");
    this.onGranted();
  }

  async #guide(kind: GuidedKind): Promise<void> {
    await enlist(kind);
    await shell.openExternal(settingsPane[kind]);
    if (isGranted(kind)) return this.#granted();
    this.#show(kind);
  }

  /** Ce Mac redraws, and the next permission, if any, is guided. */
  #granted(): void {
    this.onGranted();
    const [next, ...rest] = this.#next;
    if (next === undefined) {
      this.close();
      return;
    }
    this.#hide();
    this.#next = rest;
    void this.#guide(next).catch((error: unknown) =>
      logger.warn({ err: error }, "the permission guide could not go on"),
    );
  }

  #hide(): void {
    clearInterval(this.#poll);
    this.#poll = undefined;
    if (this.#window !== undefined && !this.#window.isDestroyed()) {
      this.#window.close();
    }
    this.#window = undefined;
  }

  /** The running app's own icon, as the Dock shows it. */
  #icon(width: number): Electron.NativeImage {
    return nativeImage
      .createFromNamedImage("NSApplicationIcon")
      .resize({ width });
  }

  #show(kind: GuidedKind): void {
    const window = floating("guide", size);
    const { workArea } = screen.getPrimaryDisplay();
    window.setPosition(
      Math.round(workArea.x + (workArea.width - size.width) / 2),
      workArea.y + workArea.height - size.height - 8,
    );
    const state: GuideState = {
      locale: macLocale(),
      kind,
      icon: this.#icon(128).toDataURL(),
      granted: false,
    };
    window.webContents.once("did-finish-load", () =>
      window.webContents.send(hostChannels.guideState, state),
    );
    window.once("ready-to-show", () => window.showInactive());
    window.on("closed", () => {
      if (this.#window === window) this.close();
    });
    this.#window = window;
    const startedAt = Date.now();
    this.#poll = setInterval(() => {
      if (Date.now() - startedAt > longestMs) return this.close();
      if (!isGranted(kind)) return;
      clearInterval(this.#poll);
      if (!window.isDestroyed()) {
        window.webContents.send(hostChannels.guideState, {
          ...state,
          granted: true,
        });
      }
      setTimeout(() => {
        if (this.#window === window) this.#granted();
      }, doneMs);
    }, pollMs);
  }
}
