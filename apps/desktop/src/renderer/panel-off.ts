import type { PanelOffApi } from "../panel-api.ts";
import { drawCat } from "./pixel-art.ts";

declare global {
  interface Window {
    panelOff: PanelOffApi;
  }
}

function byId(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`panel-off.html has no #${id}`);
  return element;
}

const cat = byId("cat");
if (cat instanceof HTMLCanvasElement) drawCat(cat, 5, "asleep");

void window.panelOff.state().then((words) => {
  byId("title").textContent = words.title;
  byId("hint").textContent = words.hint;
  byId("retry").textContent = words.retry;
  byId("open").textContent = words.open;
  byId("switch").textContent = words.switchInstance;
  void window.panelOff.resize(document.body.scrollHeight);
});
byId("retry").addEventListener("click", () => void window.panelOff.retry());
byId("open").addEventListener("click", () => void window.panelOff.open());
byId("switch").addEventListener(
  "click",
  () => void window.panelOff.switchInstance(),
);
