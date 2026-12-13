// The preview's bridge (D-170): inserted in every HTML page of a project's
// preview. It reports where the page is, obeys back, forward and reload, and
// lets a human point at an element. It only talks to felis's own window.
import { finder } from "/__felis/finder.js";

const parentOrigin = "__FELIS_ORIGIN__";
const MAX_HTML = 2000;
const MAX_TEXT = 500;

function tell(message) {
  if (window.parent === window) return;
  window.parent.postMessage(
    { source: "felis-preview", ...message },
    parentOrigin,
  );
}

function where() {
  tell({
    type: "location",
    path: location.pathname + location.search + location.hash,
    title: document.title,
  });
}

for (const name of ["pushState", "replaceState"]) {
  const original = history[name];
  history[name] = function (...args) {
    const result = original.apply(this, args);
    where();
    return result;
  };
}
addEventListener("popstate", where);
addEventListener("hashchange", where);
addEventListener("load", where);
where();

let picking = null;

function box() {
  const frame = document.createElement("div");
  frame.style.cssText =
    "position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #7b93ff;" +
    "background:rgba(123,147,255,.12);border-radius:2px;display:none";
  document.documentElement.append(frame);
  return frame;
}

function describe(element) {
  const rect = element.getBoundingClientRect();
  return {
    selector: finder(element),
    html: element.outerHTML.slice(0, MAX_HTML),
    // biome-ignore lint/performance/useDomNodeTextContent: innerText is the visible text, textContent would include hidden text
    text: (element.innerText || "").trim().slice(0, MAX_TEXT),
    rect: {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    path: location.pathname + location.search + location.hash,
  };
}

function stopPicking() {
  if (picking === null) return;
  removeEventListener("mousemove", picking.move, true);
  removeEventListener("click", picking.click, true);
  removeEventListener("keydown", picking.key, true);
  picking.frame.remove();
  picking = null;
}

function startPicking() {
  if (picking !== null) return;
  const frame = box();
  const move = (event) => {
    const rect = event.target.getBoundingClientRect();
    Object.assign(frame.style, {
      display: "block",
      left: `${rect.x}px`,
      top: `${rect.y}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
  };
  const click = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const element = event.target;
    stopPicking();
    tell({ type: "picked", element: describe(element) });
  };
  const key = (event) => {
    if (event.key !== "Escape") return;
    stopPicking();
    tell({ type: "pickCancelled" });
  };
  picking = { frame, move, click, key };
  addEventListener("mousemove", move, true);
  addEventListener("click", click, true);
  addEventListener("keydown", key, true);
}

const commands = {
  back: () => history.back(),
  forward: () => history.forward(),
  reload: () => location.reload(),
  pick: startPicking,
  cancelPick: stopPicking,
};

addEventListener("message", (event) => {
  if (event.origin !== parentOrigin || event.source !== window.parent) return;
  const data = event.data;
  if (data?.source !== "felis") return;
  commands[data.type]?.();
});
