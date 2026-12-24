import { existsSync } from "node:fs";
import { join } from "node:path";
import { app, Menu, safeStorage } from "electron";
import { setUpI18n } from "../i18n.ts";
import type { Actions } from "./actions.ts";
import { installAppMenu } from "./app-menu.ts";
import { AppWindow } from "./app-window.ts";
import { HostScreen } from "./host/host-screen.ts";
import { macLocale } from "./host/host-windows.ts";
import { PermissionGuide } from "./host/permission-guide.ts";
import { InstanceShell } from "./instance-shell.ts";
import { type Cipher, InstanceStore } from "./instances.ts";
import { LauncherController } from "./launcher-controller.ts";
import { linuxDisplay } from "./linux-desktop.ts";
import { installLinuxIntegration } from "./linux-integration.ts";
import { localSession } from "./local-account.ts";
import { isOwnInstance } from "./local-origin.ts";
import { installLocalPassword } from "./local-password.ts";
import { installLocalReset } from "./local-reset.ts";
import { LocalServer } from "./local-server.ts";
import { logger } from "./log.ts";
import { setOpenAtLogin } from "./login.ts";
import { installPanel } from "./panel/install.ts";
import { ThisMacController } from "./this-mac.ts";
import {
  applyPendingImage,
  installUpdates,
  watchFirstStart,
} from "./update/update-controller.ts";
import { VoiceController } from "./voice-controller.ts";

/** One app at a time: a second launch brings the first one forward. */
if (!app.requestSingleInstanceLock()) app.quit();

if (process.platform === "linux") {
  const display = linuxDisplay(process.env);
  if (display && !app.commandLine.hasSwitch("ozone-platform"))
    app.commandLine.appendSwitch("ozone-platform", display);
  app.commandLine.appendSwitch("class", "felis");
  Menu.setApplicationMenu(null);
}

const macOS = process.platform === "darwin";
let quitting = false;

/** What the desktop app gives the instance: its folders and dictation (D-196, D-197). */
function installDesktopFeatures(
  view: AppWindow,
  shell: InstanceShell,
  isLocal: (origin: string) => Promise<boolean>,
  local: LocalServer,
  cipher: Cipher,
) {
  const page = view.instance.webContents;
  const guide = new PermissionGuide();
  const screen = new HostScreen(
    macLocale,
    guide,
    join(app.getPath("userData"), "screen-sessions.json"),
  );
  const thisMac = new ThisMacController(
    page,
    () => shell.signed,
    screen,
    guide,
  );
  thisMac.install();
  const voice = new VoiceController(page, () => shell.signed);
  /** Whether the instance shown is this Mac's own. */
  let localShown = false;
  let changed = () => {};
  installUpdates({
    page,
    signed: () => shell.signed,
    local,
    isLocal: () => localShown,
    isVisible: () => view.window.isVisible(),
  });
  installLocalPassword(page, () => shell.signed, local, cipher);
  installLinuxIntegration(page, () => shell.signed);
  voice.install(() => view.show());
  shell.onInstance = (origin) => {
    localShown = false;
    changed();
    if (origin === undefined) thisMac.close();
    else
      void isLocal(origin)
        .then((local) => {
          localShown = local;
          return thisMac.open(origin, local);
        })
        .catch((error: unknown) =>
          logger.error({ err: error }, "Ce Mac could not start"),
        );
  };
  app.on("will-quit", () => {
    thisMac.close();
    voice.stop();
    screen.stop("stopped");
  });
  return {
    screen,
    folderCount: () => thisMac.folderCount(),
    onInstance: (listener: () => void) => {
      changed = listener;
    },
  };
}

type Resume = {
  store: InstanceStore;
  launcher: LauncherController;
  view: AppWindow;
  shell: InstanceShell;
  local: LocalServer;
  localOrigin: () => Promise<string | undefined>;
  /** After an update: says this version works, so the old one may go. */
  works: (() => Promise<void>) | undefined;
};

/** Lets the local server finish writing before the app quits (D-201). */
function stopLocalOnQuit(local: LocalServer): void {
  let stopped = false;
  app.on("will-quit", (event) => {
    if (stopped) return;
    stopped = true;
    event.preventDefault();
    void local
      .stopped()
      .catch((error: unknown) =>
        logger.warn({ err: error }, "the local felis server did not stop"),
      )
      .finally(() => app.quit());
  });
}

/** Back to the last instance, if any; this Mac's own one is started first. */
async function resume({
  store,
  launcher,
  view,
  shell,
  local,
  localOrigin,
  works,
}: Resume): Promise<void> {
  const current = await store.current();
  if (current === undefined) {
    const known = (await store.list()).length > 0;
    launcher.prepare(known ? "signin" : "first");
  } else {
    launcher.prepare("next", new URL(current.origin).host);
  }
  view.showLauncher();
  // Opened at login: felis stays in the menu bar until the person opens it.
  const atLogin =
    (macOS && app.getLoginItemSettings().wasOpenedAtLogin) ||
    process.argv.includes("--hidden");
  if (current === undefined || !atLogin) view.show();
  if (current === undefined) {
    await works?.();
    return;
  }
  // This Mac's own instance runs only while the app does: start it first.
  if (await isOwnInstance(current.origin, await localOrigin())) {
    const origin = await local.start();
    if (origin !== current.origin) {
      await store.signOut(current.origin);
      await store.signIn(origin, current.token);
      current.origin = origin;
    }
  }
  await works?.();
  await shell.open(current.origin, current.token);
}

/** The remembered address and the open page move with the local server. */
async function followLocal(
  store: InstanceStore,
  shell: InstanceShell,
  previous: string,
  origin: string,
): Promise<void> {
  const current = await store.current();
  if (current?.origin !== previous) return;
  await store.signOut(previous);
  await store.signIn(origin, current.token);
  if (shell.signed?.origin === previous)
    await shell.open(origin, current.token);
}

function windowActions(
  view: AppWindow,
  shell: InstanceShell,
  launcher: LauncherController,
): Actions {
  shell.onSignedOut = (host) => {
    launcher.prepare("signin", host, "signedOut");
    view.showLauncher();
  };
  const actions: Actions = {
    open: () => view.show(),
    go: (path: string) => shell.go(path),
    switchInstance: () => {
      launcher.prepare("signin");
      view.showLauncher();
      view.show();
    },
    signOut: () => void shell.signOut(),
  };
  return actions;
}

function installWindowEvents(view: AppWindow): void {
  // Closing the window keeps felis in the menu bar: the agents keep working.
  view.window.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    view.window.hide();
  });
  app.on("activate", () => view.show());

  app.on("second-instance", () => view.show());
}

async function start(): Promise<void> {
  const local = new LocalServer(join(app.getPath("userData"), "local"));
  const works = await watchFirstStart();
  if (!works && (await applyPendingImage(local.files.data))) return app.quit();
  await setUpI18n(macLocale());
  const cipher = {
    encrypt: (plain: string) => safeStorage.encryptString(plain),
    decrypt: (sealed: Buffer) => safeStorage.decryptString(sealed),
  };
  const persist =
    macOS ||
    (safeStorage.isEncryptionAvailable() &&
      !["basic_text", "unknown"].includes(
        safeStorage.getSelectedStorageBackend(),
      ));
  const store = new InstanceStore(
    join(app.getPath("userData"), "instances.json"),
    persist ? cipher : undefined,
  );
  stopLocalOnQuit(local);
  const localOrigin = async () =>
    existsSync(local.files.settings) ? local.origin() : undefined;
  const view = new AppWindow();
  const isLocal = async (origin: string) => origin === (await localOrigin());
  const shell = new InstanceShell(view, store, isLocal);
  const launcher = new LauncherController(store, {
    send: (channel, value) => view.launcher?.webContents.send(channel, value),
    isLauncher: (sender) => view.launcher?.webContents === sender,
    isReady: () => shell.loaded,
    isOffline: () => shell.failed,
    retry: () => shell.retry(),
    signedIn: (origin, token) => shell.open(origin, token),
    localOrigin,
    secureStorage: persist,
    startLocal: async (onBytes) => {
      // The first time, felis opens at login: its agents keep working (D-202).
      const first = (await localOrigin()) === undefined;
      const origin = await local.start(onBytes);
      if (first && app.isPackaged && (macOS || process.env.APPIMAGE)) {
        await setOpenAtLogin(true).catch((err: unknown) =>
          logger.warn({ err }, "could not enable startup at login"),
        );
      }
      return { origin, token: await localSession(origin, local.files, cipher) };
    },
    left: () => view.hideLauncher(),
  });

  const actions = windowActions(view, shell, launcher);
  installLocalReset({ local, shell, launcher, view, isLocal });
  local.onMoved = (previous, origin) =>
    void followLocal(store, shell, previous, origin).catch((err: unknown) =>
      logger.error({ err }, "could not follow the local server's new port"),
    );
  view.popup = installAppMenu(actions);
  const mac = installDesktopFeatures(view, shell, isLocal, local, cipher);
  const panel = installPanel({ actions, shell, ...mac });
  mac.onInstance(() => panel.forget());

  installWindowEvents(view);
  await resume({ store, launcher, view, shell, local, localOrigin, works });
}

app.on("before-quit", () => {
  quitting = true;
});

app
  .whenReady()
  .then(start)
  .catch((error: unknown) => {
    logger.fatal({ err: error }, "the app could not start");
    app.exit(1);
  });
