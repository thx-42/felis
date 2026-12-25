import { join } from "node:path";
import { app, BrowserWindow, ipcMain, screen } from "electron";
import {
  type BannerState,
  type ConsentChoice,
  type ConsentRequest,
  consentChoiceSchema,
  hostChannels,
} from "../../host-api.ts";
import { guardNavigation } from "../instance-session.ts";

/** Without an answer in two minutes, the screen stays closed (D-198). */
const consentMs = 2 * 60_000;

const page = (name: string) =>
  join(import.meta.dirname, "..", "src", "renderer", `${name}.html`);
const preload = (name: string) => join(import.meta.dirname, `${name}.cjs`);

/** The Mac's language, for the app's own windows. */
export function macLocale(): string {
  return app.getPreferredSystemLanguages()[0] ?? app.getLocale();
}

export function floating(
  name: string,
  size: { width: number; height: number },
  scripted = true,
): BrowserWindow {
  const window = new BrowserWindow({
    ...size,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    hasShadow: name === "consent",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      ...(scripted ? { preload: preload(name) } : {}),
    },
  });
  guardNavigation(window.webContents);
  // Above every app, full-screen ones included: the person must see it.
  window.setAlwaysOnTop(true, "screen-saver");
  window.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: true,
  });
  void window.loadFile(page(name));
  return window;
}

/** Asks the person at the Mac; refused when the window closes or time runs out. */
export function askConsent(
  request: ConsentRequest,
  deadline: number,
): Promise<ConsentChoice> {
  const window = floating("consent", { width: 580, height: 620 });
  const contents = window.webContents;
  return new Promise((done) => {
    let answered = false;
    const finish = (choice: ConsentChoice) => {
      if (answered) return;
      answered = true;
      clearTimeout(timer);
      ipcMain.removeHandler(hostChannels.consentRequest);
      ipcMain.removeListener(hostChannels.consentAnswer, onAnswer);
      if (!window.isDestroyed()) window.close();
      done(choice);
    };
    const onAnswer = (event: Electron.IpcMainEvent, value: unknown) => {
      if (event.sender !== contents) return;
      const choice = consentChoiceSchema.safeParse(value);
      finish(choice.success ? choice.data : { granted: false });
    };
    const timer = setTimeout(
      () => finish({ granted: false }),
      Math.min(consentMs, deadline - Date.now()),
    );
    ipcMain.handle(hostChannels.consentRequest, (event) =>
      event.sender === contents ? request : undefined,
    );
    ipcMain.on(hostChannels.consentAnswer, onAnswer);
    window.on("closed", () => finish({ granted: false }));
    window.once("ready-to-show", () => {
      window.center();
      window.show();
      window.focus();
    });
  });
}

/**
 * A line of pixels that runs around the screen while an agent has it. Clicks go
 * through it, the agent's own included, and its screenshots leave it out where
 * macOS allows.
 */
function border(): BrowserWindow {
  const { bounds } = screen.getPrimaryDisplay();
  const window = floating("border", bounds, false);
  window.setIgnoreMouseEvents(true);
  window.setContentProtection(true);
  window.setBounds(bounds);
  window.once("ready-to-show", () => window.showInactive());
  return window;
}

/** The banner at the top of the screen while an agent has it. */
export class Banner {
  #window: BrowserWindow | undefined;
  #border: BrowserWindow | undefined;
  readonly #onStop: () => void;

  constructor(onStop: () => void) {
    this.#onStop = onStop;
    ipcMain.on(hostChannels.bannerStop, (event) => {
      if (event.sender === this.#window?.webContents) this.#onStop();
    });
  }

  show(state: BannerState): void {
    this.hide();
    const { workArea } = screen.getPrimaryDisplay();
    const width = 640;
    this.#border = border();
    const window = floating("banner", { width, height: 84 });
    window.setPosition(
      Math.round(workArea.x + (workArea.width - width) / 2),
      workArea.y + 8,
    );
    window.webContents.once("did-finish-load", () =>
      window.webContents.send(hostChannels.bannerState, state),
    );
    window.once("ready-to-show", () => window.showInactive());
    this.#window = window;
  }

  hide(): void {
    for (const window of [this.#window, this.#border]) {
      if (window !== undefined && !window.isDestroyed()) window.close();
    }
    this.#window = undefined;
    this.#border = undefined;
  }
}
