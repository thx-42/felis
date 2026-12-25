import i18next from "i18next";
import type { GuideApi, GuideState } from "../host-api.ts";
import { setUpI18n } from "../i18n.ts";
import { translatePage } from "./launcher-screens.ts";
import { drawCat } from "./pixel-art.ts";

declare global {
  interface Window {
    guide: GuideApi;
  }
}

const api = window.guide;
let ready: Promise<void> | undefined;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`guide.html has no #${id}`);
  return element as T;
}

function show({ kind, granted, icon }: GuideState): void {
  drawCat(byId<HTMLCanvasElement>("cat"), 5, granted ? "happy" : "neutral");
  byId("title").textContent = i18next.t(
    granted ? "permissionGuide.done" : `permissionGuide.title.${kind}`,
  );
  byId("find").textContent = i18next.t(
    granted
      ? `permissionGuide.doneHint.${kind}`
      : `permissionGuide.find.${kind}`,
  );
  byId<HTMLImageElement>("icon").src = icon;
  byId("relaunch").hidden = granted || kind !== "screen";
  byId("drag").hidden = granted;
  byId("close").setAttribute("aria-label", i18next.t("permissionGuide.close"));
}

function render(state: GuideState): void {
  ready ??= setUpI18n(state.locale).then(() => translatePage(state.locale));
  void ready.then(() => show(state));
}

function start(): void {
  byId("close").addEventListener("click", () => api.close());
  // System Settings takes the app itself, dragged from the main process.
  byId("drag").addEventListener("dragstart", (event) => {
    event.preventDefault();
    api.drag();
  });
  api.onState(render);
}

start();
