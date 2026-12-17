import i18next from "i18next";
import { setUpI18n } from "../i18n.ts";
import type { Failure, LauncherApi } from "../launcher-api.ts";
import { LaunchAnimation } from "./launch-animation.ts";
import {
  byId,
  show,
  showCode,
  showRecent,
  translatePage,
} from "./launcher-screens.ts";
import { drawCat } from "./pixel-art.ts";
import { drawWord } from "./pixel-word.ts";

declare global {
  interface Window {
    launcher: LauncherApi;
  }
}

const api = window.launcher;
const scene = byId<HTMLCanvasElement>("scene");
let animation: LaunchAnimation | undefined;
let stopCountdown: (() => void) | undefined;
let busy = false;
let connecting = false;
let host = "";
let tag: string | undefined;

function fail(failure: Failure): void {
  byId("address-error").textContent = i18next.t(`errors.${failure}`, { host });
}

async function leave(): Promise<void> {
  // Where the cat lands is cosmetic: a failed lookup must not keep the
  // launcher over the app.
  const dock = await api.dock().catch(() => ({ x: 40, y: 40 }));
  animation?.ready(dock, () => void api.left());
}

/** Plays the cat with the connection lines, until the app is ready. */
function connect(lines: string[], first: boolean): void {
  animation?.stop();
  animation = new LaunchAnimation(scene, first, tag);
  animation.connecting(lines, i18next.t("launch.ready"));
  connecting = true;
  show(undefined);
}

async function signIn(origin: string): Promise<void> {
  if (busy) return;
  busy = true;
  byId<HTMLButtonElement>("continue").disabled = true;
  byId("address-error").textContent = "";
  try {
    await api.signIn(origin);
  } finally {
    busy = false;
    byId<HTMLButtonElement>("continue").disabled = false;
  }
}

/** felis on this Mac: the app starts it and signs in by itself (D-201). */
async function useLocal(): Promise<void> {
  if (busy) return;
  busy = true;
  byId("address-error").textContent = "";
  try {
    await api.useLocal();
  } finally {
    busy = false;
  }
}

async function submitAddress(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  if (busy) return;
  const input = byId<HTMLInputElement>("address-input");
  byId("address-error").textContent = i18next.t("address.checking");
  byId("found").hidden = true;
  const probed = await api.probe(input.value);
  if ("failure" in probed) {
    fail(probed.failure);
    return;
  }
  byId("found").hidden = false;
  await signIn(probed.origin);
}

function wire(): void {
  byId("address-form").addEventListener(
    "submit",
    (event) => void submitAddress(event),
  );
  byId("address-input").addEventListener("input", () => {
    byId("found").hidden = true;
  });
  byId("install").addEventListener("click", (event) => {
    event.preventDefault();
    void api.openInstallGuide();
  });
  byId("local").addEventListener("click", () => void useLocal());
  byId("reopen").addEventListener("click", () => void api.reopen());
  byId("cancel").addEventListener("click", () => void api.cancel());
  api.onCode((code) => {
    stopCountdown?.();
    stopCountdown = showCode(code);
    show("code");
  });
  api.onFailed((failure) => {
    stopCountdown?.();
    show("address");
    if (failure !== "cancelled") fail(failure);
  });
  api.onConnecting((host) => {
    stopCountdown?.();
    // No host: this Mac's own instance is starting.
    connect(
      host === ""
        ? [
            i18next.t("launch.startingLocal"),
            i18next.t("launch.account"),
            i18next.t("launch.syncing"),
          ]
        : [
            i18next.t("launch.opening", { host }),
            i18next.t("launch.secure"),
            i18next.t("launch.syncing"),
          ],
      false,
    );
  });
  api.onDownload(({ done, total }) => {
    const mb = (bytes: number) => Math.round(bytes / 1024 ** 2);
    animation?.say(
      total > 0
        ? i18next.t("launch.downloading", { done: mb(done), total: mb(total) })
        : i18next.t("launch.downloadingNoSize", { done: mb(done) }),
    );
  });
  api.onReady(() => {
    if (connecting) void leave();
  });
}

/** The still pictures of the screens: the cats and the name. */
async function drawArt(): Promise<void> {
  drawCat(byId<HTMLCanvasElement>("side-cat"), 6.5);
  drawCat(byId<HTMLCanvasElement>("code-cat"), 3);
  await document.fonts.ready;
  drawWord(byId<HTMLCanvasElement>("side-word"));
}

async function start(): Promise<void> {
  const state = await api.state();
  translatePage(await setUpI18n(state.locale));
  wire();
  await drawArt();
  showRecent(state.recent, (item) =>
    item.local ? void useLocal() : void signIn(item.origin),
  );
  host = state.host ?? "";
  if (state.nightly) {
    const key = state.development ? "development" : "nightly";
    tag = i18next.t(`launch.${key}`);
    const chip = byId("nightly");
    chip.textContent = tag;
    chip.classList.toggle("development", state.development);
    chip.hidden = false;
  }
  if (state.failure !== undefined) fail(state.failure);
  if (state.mode === "next") {
    connect(
      [
        state.hostIsLocal
          ? i18next.t("launch.reconnectingLocal")
          : i18next.t("launch.reconnecting", { host }),
      ],
      false,
    );
    if (state.ready) void leave();
    return;
  }
  if (state.mode === "signin") {
    show("address");
    return;
  }
  animation = new LaunchAnimation(scene, true, tag);
  setTimeout(() => show("address"), animation.introLength * 1000 + 400);
}

void start();
