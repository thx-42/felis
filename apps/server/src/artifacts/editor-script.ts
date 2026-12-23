import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { editableProperties, markAttribute } from "./design-dom.ts";
import { timeline } from "./timeline-script.ts";

/** modern-screenshot's browser build, which draws a board as a PNG (D-135). */
const screenshot = readFileSync(
  createRequire(import.meta.url).resolve("modern-screenshot/dist/index.js"),
  "utf8",
);

/**
 * What a design's board does in the editor (D-126). The canvas keeps the
 * pointer, so it pans and zooms over the boards too, and says where it
 * points: there an element is shown, picked (its number, style group and
 * look are told back) or its text opened to be rewritten in place. The
 * frame also shows a change before it is saved, marks the elements picked
 * (several with Shift) and those of the same style, and tells where the
 * picked ones are, again when the page scrolls or resizes. Asked, it draws
 * itself as a PNG at its size, without the editor's marks.
 */
const editor = `(() => {
  const mark = ${JSON.stringify(markAttribute)};
  const shown = ${JSON.stringify(editableProperties)};
  const tell = (message) => parent.postMessage({ felis: "design", ...message }, "*");
  const style = document.createElement("style");
  style.textContent = "[data-cg-hover]{outline:1px solid #7b93ff99!important}[data-cg-same]{outline:1.5px dashed #7b93ff!important;outline-offset:2px}[data-cg-picked]{outline:2px solid #7b93ff!important;outline-offset:2px}[contenteditable]{cursor:text;outline:2px solid #2f6e73!important}";
  const marked = (node) => node instanceof Element ? node.closest("[" + mark + "]") : null;
  const hex = (value) => {
    const parts = /^rgba?\\((\\d+), (\\d+), (\\d+)(?:, ([\\d.]+))?\\)$/.exec(value);
    if (!parts || parts[4] === "0") return parts ? "transparent" : value;
    return "#" + parts.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();
  };
  const textOnly = (node) => node.childNodes.length === 1 && node.firstChild.nodeType === 3;
  const clear = (attribute) => document.querySelectorAll("[" + attribute + "]").forEach((node) => node.removeAttribute(attribute));
  const counts = () => {
    const found = {};
    document.querySelectorAll("[data-style]").forEach((node) => {
      const name = node.getAttribute("data-style");
      found[name] = (found[name] || 0) + 1;
    });
    return found;
  };
  const pick = (node, add) => {
    const computed = getComputedStyle(node);
    const look = {};
    for (const property of shown) look[property] = hex(computed.getPropertyValue(property));
    tell({
      kind: "picked",
      id: Number(node.getAttribute(mark)),
      add: add === true,
      tag: node.tagName.toLowerCase(),
      group: node.getAttribute("data-style"),
      text: textOnly(node) ? node.textContent : null,
      look,
    });
  };
  let framed = 0;
  const frame = () => {
    cancelAnimationFrame(framed);
    framed = requestAnimationFrame(() => {
      const boxes = [...document.querySelectorAll("[data-cg-picked]")].map((node) => node.getBoundingClientRect());
      if (boxes.length === 0) { tell({ kind: "box", box: null }); return; }
      const left = Math.min(...boxes.map((box) => box.left));
      const top = Math.min(...boxes.map((box) => box.top));
      const right = Math.max(...boxes.map((box) => box.right));
      const bottom = Math.max(...boxes.map((box) => box.bottom));
      tell({ kind: "box", box: { x: left, y: top, w: right - left, h: bottom - top } });
    });
  };
  const byId = (id) => document.querySelector("[" + mark + "='" + Number(id) + "']");
  const write = (node) => {
    node.removeAttribute("contenteditable");
    tell({ kind: "text", id: Number(node.getAttribute(mark)), text: node.textContent });
  };
  const at = (data) => marked(document.elementFromPoint(Number(data.x), Number(data.y)));
  addEventListener("message", (event) => {
    const data = event.data;
    if (event.source !== parent || !data || data.felis !== "design") return;
    if (data.kind === "hoverAt") {
      clear("data-cg-hover");
      const node = data.x === null ? null : at(data);
      if (node) node.setAttribute("data-cg-hover", "");
    }
    if (data.kind === "pickAt") {
      const node = at(data);
      if (node) pick(node, data.add);
      else tell({ kind: "picked", id: null, add: data.add === true });
    }
    if (data.kind === "pickId") {
      const node = byId(data.id);
      if (node) pick(node, data.add);
    }
    if (data.kind === "editAt") {
      const node = at(data);
      if (!node || !textOnly(node)) { tell({ kind: "text", id: null }); return; }
      pick(node, false);
      node.setAttribute("contenteditable", "plaintext-only");
      node.addEventListener("blur", () => write(node), { once: true });
      node.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === "Escape") { event.preventDefault(); node.blur(); }
      });
      node.focus();
    }
    if (data.kind === "select") {
      clear("data-cg-picked");
      clear("data-cg-same");
      const nodes = (Array.isArray(data.ids) ? data.ids : []).map(byId).filter(Boolean);
      for (const node of nodes) node.setAttribute("data-cg-picked", "");
      if (typeof data.group === "string") {
        document.querySelectorAll("[data-style]").forEach((other) => {
          if (other.getAttribute("data-style") === data.group && !nodes.includes(other)) other.setAttribute("data-cg-same", "");
        });
      }
      frame();
    }
    if (data.kind === "style") {
      const node = byId(data.id);
      if (node && shown.includes(data.property)) node.style.setProperty(data.property, String(data.value));
      frame();
    }
  });
  const png = (data) => {
    style.remove();
    const done = (image) => {
      document.head.append(style);
      tell({ kind: "png", request: data.request, png: image });
    };
    const scale = data.scale === 2 ? 2 : 1;
    modernScreenshot
      .domToPng(document.documentElement, { scale, width: innerWidth, height: innerHeight })
      .then(done, () => done(null));
  };
  addEventListener("message", (event) => {
    const data = event.data;
    if (event.source === parent && data && data.felis === "design" && data.kind === "png") png(data);
  });
  addEventListener("scroll", frame, { capture: true, passive: true });
  addEventListener("resize", frame);
  // Animé: CSS keyframes stop under reduced motion or when --motion is off.
  const motionStyle = document.createElement("style");
  const turnMotion = () => {
    const value = getComputedStyle(document.documentElement).getPropertyValue("--motion").trim();
    const still = value === "0" || value === "off" || value === "none" || value === "false";
    motionStyle.textContent =
      "@media (prefers-reduced-motion: reduce){*,*::before,*::after{animation:none!important;transition:none!important}}" +
      (still ? "*,*::before,*::after{animation-play-state:paused!important;transition:none!important}" : "");
  };
  turnMotion();
  document.head.append(motionStyle);
  addEventListener("load", turnMotion);
  addEventListener("DOMContentLoaded", () => {
    turnMotion();
    document.head.append(style);
    tell({ kind: "styles", counts: counts() });
  });
})();`;

/** A design's board with the editor's scripts last, after its own. */
export function withEditor(html: string): string {
  const tag = `<script>${screenshot}</script><script>${editor}</script><script>${timeline}</script>`;
  const end = html.toLowerCase().lastIndexOf("</body>");
  return end < 0
    ? `${html}${tag}`
    : `${html.slice(0, end)}${tag}${html.slice(end)}`;
}
