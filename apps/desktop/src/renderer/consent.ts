import i18next from "i18next";
import type { ConsentApi, ConsentChoice, ConsentRequest } from "../host-api.ts";
import { setUpI18n } from "../i18n.ts";
import { translatePage } from "./launcher-screens.ts";
import { drawCat } from "./pixel-art.ts";

declare global {
  interface Window {
    consent: ConsentApi;
  }
}

const api = window.consent;
let answered = false;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`consent.html has no #${id}`);
  return element as T;
}

/** Fills the window with the request, dropping the app scope when there is none. */
function show(request: ConsentRequest): void {
  byId("title").textContent = i18next.t("screen.consent.title", {
    agent: request.agent,
  });
  byId("session").textContent =
    request.title.trim() === ""
      ? request.workspace
      : i18next.t("screen.consent.session", {
          title: request.title,
          workspace: request.workspace,
        });
  byId("goal").textContent = request.goal;
  if (request.app === null) {
    byId("app-option").remove();
    byId<HTMLInputElement>("screen-option").checked = true;
    return;
  }
  byId("app-label").textContent = i18next.t("screen.consent.appOnly", {
    app: request.app,
  });
}

function answer(choice: ConsentChoice): void {
  if (answered) return;
  answered = true;
  api.answer(choice);
}

function granted(): ConsentChoice {
  const option = document.querySelector<HTMLInputElement>(
    'input[name="scope"][value="app"]',
  );
  return {
    granted: true,
    scope: option?.checked ? "app" : "screen",
  };
}

function wire(): void {
  byId("refuse").addEventListener("click", () => answer({ granted: false }));
  byId("grant").addEventListener("click", () => answer(granted()));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      answer({ granted: false });
      return;
    }
    const onButton = event.target instanceof HTMLButtonElement;
    if (event.key === "Enter" && !onButton) {
      event.preventDefault();
      answer(granted());
    }
  });
}

async function start(): Promise<void> {
  const request = await api.request();
  translatePage(await setUpI18n(request.locale));
  drawCat(byId<HTMLCanvasElement>("cat"), 7);
  show(request);
  wire();
}

void start();
