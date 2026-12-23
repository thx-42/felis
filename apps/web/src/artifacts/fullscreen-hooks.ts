import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { boardMessageSchema } from "./design-bridge.ts";

type BoardKey = "escape" | "previous" | "next" | "playPause";

const boardKeys: Record<string, BoardKey> = {
  Escape: "escape",
  ArrowLeft: "previous",
  ArrowRight: "next",
  " ": "playPause",
};

const field = "textarea, select, [contenteditable], input:not([type=range])";

/** Board keys relayed from the full screen frame, kept away from other listeners. */
const relay = new EventTarget();

/** Whether the focused element has its own use for this key. */
function taken(event: KeyboardEvent): boolean {
  if (event.altKey || event.ctrlKey || event.metaKey) return true;
  if (!(event.target instanceof Element)) return false;
  const own =
    event.key === "Escape"
      ? field
      : event.key === " "
        ? // Space presses the button that has the focus.
          `${field}, button`
        : `${field}, input`;
  return event.target.closest(own) !== null;
}

/** The keys of a board shown full screen, heard before anything under it. */
export function useBoardKeys(keys: Partial<Record<BoardKey, () => void>>) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const listen = (event: Event) => {
      const key = event as KeyboardEvent;
      const name = boardKeys[key.key];
      const act = name && latest.current[name];
      if (!act || taken(key)) return;
      key.preventDefault();
      // The artifact's window, underneath, must not close on this Escape.
      key.stopImmediatePropagation();
      act();
    };
    window.addEventListener("keydown", listen, true);
    relay.addEventListener("keydown", listen);
    return () => {
      window.removeEventListener("keydown", listen, true);
      relay.removeEventListener("keydown", listen);
    };
  }, []);
}

/**
 * What the board passes on (D-273): its frame keeps the pointer and the keys,
 * so it tells them, and where a link has led. A key is replayed here, where
 * `useBoardKeys` hears it.
 */
export function useBoardRelay(
  frame: () => Window | null,
  on: { pointer: () => void; here: (path: string) => void },
) {
  const latest = useRef(on);
  latest.current = on;
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (!event.source || event.source !== frame()) return;
      const message = boardMessageSchema.safeParse(event.data);
      if (!message.success) return;
      const data = message.data;
      if (data.kind === "pointer") latest.current.pointer();
      if (data.kind === "here") latest.current.here(data.path);
      if (data.kind === "key") {
        relay.dispatchEvent(
          new KeyboardEvent("keydown", { key: data.key, cancelable: true }),
        );
      }
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [frame]);
}

/**
 * Puts the container full screen while it is shown; `onBack` is called when
 * the human leaves, by the returned function or by the browser's own way out.
 */
export function useBrowserFullscreen(
  container: RefObject<HTMLElement | null>,
  onBack: () => void,
) {
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    element.focus();
    let entered = false;
    const changed = () => {
      if (document.fullscreenElement === element) entered = true;
      else if (entered) back.current();
    };
    document.addEventListener("fullscreenchange", changed);
    // An iPhone has no such API and a browser may refuse: the overlay already
    // covers the window, so there is nothing to tell.
    void element.requestFullscreen?.().catch(() => {});
    return () => document.removeEventListener("fullscreenchange", changed);
  }, [container]);
  return useCallback(() => {
    if (document.fullscreenElement === container.current) {
      // Refused only when the browser has already left it.
      void document.exitFullscreen?.().catch(() => {});
    }
    back.current();
  }, [container]);
}

/** False once the pointer has rested for `delay` ms; `wake` on each move. */
export function useAwake(delay: number) {
  const [awake, setAwake] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wake = useCallback(() => {
    setAwake(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAwake(false), delay);
  }, [delay]);
  useEffect(() => {
    wake();
    return () => clearTimeout(timer.current);
  }, [wake]);
  return { awake, wake };
}

/** An element's size, kept up to date. */
export function useSize(element: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const measured = element.current;
    if (!measured) return;
    const measure = () =>
      setSize({ w: measured.clientWidth, h: measured.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(measured);
    return () => observer.disconnect();
  }, [element]);
  return size;
}
