import type { AgentAppearance } from "@felis/shared";
import { gazeOffset } from "./cat-gaze.ts";

type Style = AgentAppearance["style"];
const cats = new Map<SVGSVGElement, Style>();
const visible = new Set<SVGSVGElement>();
let observer: IntersectionObserver | undefined;
let frame = 0;
let timer: number | undefined;

function center(cat: SVGSVGElement) {
  cat.style.removeProperty("--gaze-x");
  cat.style.removeProperty("--gaze-y");
}

function reset() {
  window.clearTimeout(timer);
  cancelAnimationFrame(frame);
  frame = 0;
  visible.forEach(center);
}

// One read pass per frame, even when a long conversation contains many avatars.
function point(event: PointerEvent) {
  if (event.pointerType === "touch" && !event.buttons) return;
  window.clearTimeout(timer);
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    frame = 0;
    const offsets = Array.from(visible, (cat) => {
      const minimal = cats.get(cat) === "minimal";
      const { x, y } = gazeOffset(
        event.clientX,
        event.clientY,
        cat.getBoundingClientRect(),
        minimal ? 0.82 : 0.35,
        minimal ? 0.61 : 0.28,
      );
      return { cat, x, y };
    });
    for (const { cat, x, y } of offsets) {
      if (!x && !y) {
        if (cat.style.getPropertyValue("--gaze-x")) center(cat);
        continue;
      }
      cat.style.setProperty("--gaze-x", `${x}px`);
      cat.style.setProperty("--gaze-y", `${y}px`);
    }
  });
}
function release(event: PointerEvent) {
  if (event.pointerType !== "mouse") timer = window.setTimeout(reset, 1300);
}

function start() {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  function follow(event: PointerEvent) {
    if (!motion.matches) point(event);
  }
  motion.addEventListener("change", reset, options);
  document.addEventListener("pointermove", follow, options);
  document.addEventListener("pointerdown", follow, options);
  document.addEventListener("pointerup", release, options);
  document.addEventListener("pointercancel", reset, options);
  document.documentElement.addEventListener(
    "pointerleave",
    (event) => {
      if (event.pointerType === "mouse") reset();
    },
    options,
  );
  window.addEventListener("blur", reset, options);
  document.addEventListener("scroll", reset, { ...options, capture: true });
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const cat = entry.target;
      if (!(cat instanceof SVGSVGElement) || !cats.has(cat)) continue;
      if (entry.isIntersecting) visible.add(cat);
      else {
        visible.delete(cat);
        center(cat);
      }
    }
  });
  return controller;
}
let listeners: AbortController | undefined;
export function trackGaze(cat: SVGSVGElement, style: Style) {
  listeners ??= start();
  cats.set(cat, style);
  observer?.observe(cat);
  return () => {
    observer?.unobserve(cat);
    visible.delete(cat);
    cats.delete(cat);
    center(cat);
    if (cats.size === 0) {
      reset();
      listeners?.abort();
      listeners = undefined;
      observer?.disconnect();
      observer = undefined;
    }
  };
}
