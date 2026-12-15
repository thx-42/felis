import { setUpI18n, t } from "../i18n.ts";
import type { StripStatus } from "../main/strip-status.ts";
import { dockUnit, drawCat } from "./pixel-art.ts";

declare global {
  interface Window {
    strip: {
      onStatus(listener: (status: StripStatus) => void): void;
      dragStart(): void;
      dragMove(dx: number, dy: number): void;
      linux: boolean;
      menu(): void;
      minimize(): void;
      close(): void;
      zoom(): void;
    };
  }
}

function byId(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`strip.html has no #${id}`);
  return element;
}

const cat = byId("cat");
if (cat instanceof HTMLCanvasElement) drawCat(cat, dockUnit);

window.strip.onStatus((status) => {
  byId("host").textContent = status.name;
  byId("place").textContent = status.place;
  byId("label").textContent = status.label;
  byId("dot").classList.toggle("on", status.online);
});

function linuxControls(): void {
  // Native drag regions allow the compositor to move and snap the window on Wayland.
  document.body.classList.add("linux");
  const controls = byId("controls");
  for (const action of ["menu", "minimize", "zoom", "close"] as const) {
    const button = document.createElement("button");
    button.id = action;
    button.type = "button";
    button.title = t(action === "close" ? "menu.close" : `titlebar.${action}`);
    button.setAttribute("aria-label", button.title);
    button.addEventListener("click", () => window.strip[action]());
    controls.append(button);
  }
}

if (window.strip.linux) {
  void setUpI18n(navigator.language).then(linuxControls);
} else {
  // The Mac window follows the pointer from the strip.
  let from: { pointerId: number; x: number; y: number } | undefined;
  document.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || from !== undefined) return;
    document.body.setPointerCapture(event.pointerId);
    from = { pointerId: event.pointerId, x: event.screenX, y: event.screenY };
    window.strip.dragStart();
  });
  document.addEventListener("pointermove", (event) => {
    if (from?.pointerId !== event.pointerId) return;
    if ((event.buttons & 1) === 0) {
      from = undefined;
      return;
    }
    window.strip.dragMove(event.screenX - from.x, event.screenY - from.y);
  });
  for (const end of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const) {
    document.addEventListener(end, (event) => {
      if (from?.pointerId === event.pointerId) from = undefined;
    });
  }
  document.addEventListener("dblclick", () => window.strip.zoom());
}
