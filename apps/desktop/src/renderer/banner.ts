import i18next from "i18next";
import type { BannerApi, BannerState } from "../host-api.ts";
import { setUpI18n } from "../i18n.ts";
import { translatePage } from "./launcher-screens.ts";
import { drawCat } from "./pixel-art.ts";

declare global {
  interface Window {
    banner: BannerApi;
  }
}

const api = window.banner;
let timer: number | undefined;
let latest: BannerState | undefined;
let ready: Promise<void> | undefined;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`banner.html has no #${id}`);
  return element as T;
}

function elapsed(since: number): string {
  const total = Math.max(0, Math.floor((Date.now() - since) / 1000));
  const minutes = String(Math.floor(total / 60)).padStart(2, "0");
  const seconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function show(state: BannerState): void {
  byId("line").textContent =
    state.app === null
      ? i18next.t("screen.banner.usesScreen", { agent: state.agent })
      : i18next.t("screen.banner.usesApp", {
          agent: state.agent,
          app: state.app,
        });
  const clock = byId("elapsed");
  const tick = () => {
    clock.textContent = elapsed(state.startedAt);
  };
  tick();
  if (timer !== undefined) clearInterval(timer);
  timer = setInterval(tick, 1000);
}

/** Shows the newest state once the catalog is loaded, then on every update. */
function render(state: BannerState): void {
  latest = state;
  if (ready === undefined) {
    ready = setUpI18n(state.locale).then(() => {
      translatePage(state.locale);
    });
  }
  void ready.then(() => {
    if (latest !== undefined) show(latest);
  });
}

function start(): void {
  drawCat(byId<HTMLCanvasElement>("cat"), 2.5);
  byId("stop").addEventListener("click", () => api.stop());
  api.onState(render);
}

start();
