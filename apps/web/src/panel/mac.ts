import type { FelisPanel } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

declare global {
  interface Window {
    /** Set by the Mac app's panel only; absent everywhere else. */
    felisPanel?: FelisPanel;
  }
}

export function macPanel(): FelisPanel | undefined {
  return window.felisPanel;
}

/** What only the Mac knows; nothing when the page is opened in a browser. */
export function useMacState() {
  return useQuery({
    queryKey: ["panel", "mac"],
    queryFn: async () => (await macPanel()?.state()) ?? null,
    refetchInterval: 2000,
  }).data;
}

function bodyHeight(body: Element): number {
  const style = getComputedStyle(body);
  const pad =
    Number.parseFloat(style.paddingTop) +
    Number.parseFloat(style.paddingBottom);
  const inner = [...body.children].reduce(
    (sum, part) => sum + part.getBoundingClientRect().height,
    0,
  );
  return inner + pad;
}

/** Tells the app the page is up, and how tall it is. */
export function useMacWindow() {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = page.current;
    const mac = macPanel();
    if (element === null || mac === undefined) return;
    void mac.ready();
    // The page fills the window, so measure what it holds, not itself.
    const parts = [...element.children].flatMap((child) =>
      child.classList.contains("panel-body")
        ? [child, ...child.children]
        : [child],
    );
    const fit = () => {
      const total = [...element.children].reduce(
        (sum, child) =>
          sum +
          (child.classList.contains("panel-body")
            ? bodyHeight(child)
            : child.getBoundingClientRect().height),
        0,
      );
      if (total > 0) void mac.resize(Math.ceil(total));
    };
    const observer = new ResizeObserver(fit);
    for (const part of parts) observer.observe(part);
    // The footer comes and goes once the Mac answers.
    const changes = new MutationObserver(fit);
    changes.observe(element, { childList: true });
    fit();
    return () => {
      observer.disconnect();
      changes.disconnect();
    };
  }, []);
  return page;
}
