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
import { PermissionFlow } from "./permission-flow.ts";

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
  readonly #flow = new PermissionFlow({
    granted: isGranted,
    enlist,
    settings: (kind) => shell.openExternal(settingsPane[kind]),
    show: (kind) => this.#show(kind),
    hide: () => this.#hide(),
    refresh: () => this.onGranted(),
  });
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
    await this.#flow.run(Date.now() + 10 * 60_000, kind);
  }

  openMissing(deadline: number): Promise<boolean> {
    return this.#flow.run(deadline);
  }

  close(): void {
    this.#flow.close();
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

  #hide(): void {
    const window = this.#window;
    this.#window = undefined;
    if (window && !window.isDestroyed()) window.close();
  }

  /** The running app's own icon, as the Dock shows it. */
  #icon(width: number): Electron.NativeImage {
    return nativeImage
      .createFromNamedImage("NSApplicationIcon")
      .resize({ width });
  }

  #show(kind: GuidedKind): () => void {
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
    return () => {
      if (!window.isDestroyed()) {
        window.webContents.send(hostChannels.guideState, {
          ...state,
          granted: true,
        });
      }
    };
  }
}
