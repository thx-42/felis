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

/** Tells the app the page is up, and how tall it is. */
export function useMacWindow() {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = page.current;
    const mac = macPanel();
    if (element === null || mac === undefined) return;
    void mac.ready();
    const observer = new ResizeObserver(() => {
      void mac.resize(Math.ceil(element.getBoundingClientRect().height));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return page;
}
