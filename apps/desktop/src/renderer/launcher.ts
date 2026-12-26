import i18next from "i18next";
import { setUpI18n } from "../i18n.ts";
import type { Failure, LauncherApi, LauncherState } from "../launcher-api.ts";
import { Scene } from "../scene/scene.ts";
import { forgetTyping, once, resetHome, wireHome } from "./launcher-home.ts";
import {
  byId,
  countdown,
  type Screen,
  show,
  showCode,
  showHouses,
  showProgress,
  status,
  title,
  translatePage,
} from "./launcher-screens.ts";
import {
  entering,
  offline,
  opening,
  pixelSize,
  pointed,
  views,
  village,
} from "./launcher-views.ts";

declare global {
  interface Window {
    launcher: LauncherApi;
  }
}

const api = window.launcher;
/** Tries an instance that does not answer again after this long. */
const againMs = 15_000;

const scene = new Scene(byId<HTMLCanvasElement>("scene"), {
  pixel: pixelSize,
  stride: 22,
  hills: 1.5,
  moon: { x: 0.86, y: 30 },
  onEntered: () => void leave(),
});
let known: LauncherState["recent"] = [];
let place = { host: "", local: false };
let connecting = false;
let stopClock = () => {};

/** Another screen: the clocks of the one before stop. */
function turnTo(screen: Screen | undefined): void {
  stopClock();
  stopClock = () => {};
  forgetTyping();
  show(screen);
}

function say(words: string, detail = ""): void {
  title(byId("waking-title"), words);
  byId("waking-hint").textContent = detail;
}

function goHome(cut = false): void {
  connecting = false;
  turnTo("home");
  resetHome(known.length > 0);
  scene.show(views.home, cut);
}

/** The first screen of whoever has been here before: one house per felis. */
function goVillage(): void {
  if (known.length === 0) {
    goHome();
    return;
  }
  connecting = false;
  pointed.house = 0;
  turnTo("village");
  byId("village-status").textContent = "";
  scene.show(village(known), true);
}

function fail(failure: Failure): void {
  if (failure === "cancelled") return;
  const text = i18next.t(`errors.${failure}`, { host: place.host });
  if (!byId("village").hidden) byId("village-status").textContent = text;
  else {
    const local = failure === "local" || failure === "keyring";
    status(local ? "local-status" : "address-status", text, "bad");
  }
}

const whereText = () =>
  place.local
    ? i18next.t("launch.local")
    : i18next.t("launch.linked", { host: place.host });

/** What the wait is for: a server to reach, or this computer's own to start. */
function sayOpening(): void {
  if (place.local) {
    say(i18next.t("launch.waking"), i18next.t("launch.wakingHint"));
  } else say(i18next.t("launch.opening"), place.host);
}

/** Loading the instance: the lamps are on, the cat waits at the door. */
function connect(host: string, local: boolean): void {
  place = { host, local };
  connecting = true;
  turnTo("waking");
  if (local) {
    say(i18next.t("launch.waking"), i18next.t("launch.wakingHint"));
    scene.show(views.waking);
  } else {
    say(i18next.t("launch.opening"), host);
    scene.show(opening(false));
  }
}

/** The instance is there: the door opens. */
function welcome(): void {
  if (!connecting) return;
  connecting = false;
  turnTo("waking");
  say(i18next.t("launch.welcome"), whereText());
  scene.show(entering(place.local));
}

/** The cat went in: the landscape opens on the app behind it. */
async function leave(): Promise<void> {
  await new Promise((done) => setTimeout(done, 450));
  byId("screens").classList.add("gone");
  byId("nightly").hidden = true;
  await scene.open(0.7);
  await api.left();
}

function nobody(): void {
  connecting = false;
  turnTo("offline");
  byId("offline-hint").textContent = place.local
    ? i18next.t("offline.hintLocal")
    : i18next.t("offline.hint", { host: place.host });
  scene.show(offline(place.local));
  stopClock = countdown("again", "offline.again", Date.now() + againMs, retry);
}

function retry(): void {
  stopClock();
  connecting = true;
  turnTo("waking");
  sayOpening();
  scene.show(opening(place.local));
  void api.retry();
}

function wire(): void {
  wireHome(api, {
    mine: known.some(({ local }) => local),
    back: goVillage,
    failed: fail,
    chosen: (host) => {
      place = { host, local: false };
    },
  });
  showHouses(known, {
    choose: (item) =>
      void once(async () => {
        place = { host: item.host, local: item.local };
        await (item.local ? api.useLocal() : api.signIn(item.origin));
      }),
    add: () => goHome(true),
    point: (index) => {
      pointed.house = index;
    },
  });
  byId("reopen").addEventListener("click", () => void api.reopen());
  byId("cancel").addEventListener("click", () => void api.cancel());
  byId("retry").addEventListener("click", retry);
  byId("change").addEventListener("click", goVillage);
  api.onCode((code) => {
    turnTo("code");
    showCode(code);
    stopClock = countdown("expires", "code.left", code.expiresAt);
    scene.show(views.code);
  });
  api.onFailed((failure) => {
    if (known.length > 0) goVillage();
    else goHome();
    fail(failure);
  });
  // No host: this computer's own felis is starting.
  api.onConnecting((host) => connect(host, host === ""));
  api.onDownload(({ done, total }) => download(done, total));
  api.onOffline(nobody);
  api.onReady(welcome);
}

/** The house goes up as felis comes down. */
function download(done: number, total: number): void {
  if (!connecting) return;
  if (total > 0 && done >= total) {
    pointed.built = 1;
    turnTo("waking");
    say(i18next.t("launch.lighting"), i18next.t("launch.lightingHint"));
    scene.celebrate({ x: innerWidth, up: 50 });
    return;
  }
  // Without a size, the house stays a plan and only the count goes on.
  pointed.built = total > 0 ? done / total : 0;
  showProgress(done, total);
  if (!byId("building").hidden) return;
  turnTo("building");
  scene.show(views.building);
}

function showNightly({ nightly, development }: LauncherState): void {
  if (!nightly) return;
  const chip = byId("nightly");
  chip.textContent = i18next.t(
    development ? "launch.development" : "launch.nightly",
  );
  chip.classList.toggle("development", development);
  chip.hidden = false;
}

async function start(): Promise<void> {
  const state = await api.state();
  translatePage(await setUpI18n(state.locale));
  known = state.recent;
  place = { host: state.host ?? "", local: state.hostIsLocal === true };
  wire();
  showNightly(state);
  if (state.mode === "next") {
    connecting = true;
    turnTo("waking");
    sayOpening();
    scene.show(opening(place.local), true);
    if (state.offline) nobody();
    else if (state.ready) welcome();
    return;
  }
  if (state.mode === "signin") {
    if (state.browser !== undefined) {
      connect(place.host, false);
      await api.signInByBrowser(state.browser);
      return;
    }
    if (known.length > 0) goVillage();
    else goHome(true);
    if (state.failure !== undefined) fail(state.failure);
    return;
  }
  // The very first time: a star falls and becomes the cat.
  scene.arrive(views.open);
  setTimeout(
    () => {
      if (!connecting) goHome();
    },
    scene.still ? 0 : 2600,
  );
}

void start();
