import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

/**
 * Shows an element alone on the whole screen, without reloading what is in it.
 * Where the browser refuses (an iPhone), it covers the window instead.
 */
export function useAppFullscreen(element: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false);
  const covering = useRef(false);
  const uncover = useCallback(() => {
    const shown = element.current;
    covering.current = false;
    if (shown?.popover === "manual") {
      shown.hidePopover();
      shown.removeAttribute("popover");
    }
    setFull(false);
  }, [element]);
  const enter = async () => {
    const shown = element.current;
    if (shown === null) return;
    try {
      await shown.requestFullscreen({ navigationUI: "hide" });
    } catch {
      // Refused or missing: the top layer covers the window all the same.
      shown.popover = "manual";
      shown.showPopover();
      covering.current = true;
      setFull(true);
    }
  };
  const leave = () => {
    if (covering.current) uncover();
    else void document.exitFullscreen();
  };
  useEffect(() => {
    const changed = () => {
      if (!covering.current)
        setFull(document.fullscreenElement === element.current);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !covering.current) return;
      // The window underneath must not close on this Escape.
      event.stopImmediatePropagation();
      uncover();
    };
    document.addEventListener("fullscreenchange", changed);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [element, uncover]);
  return { full, enter, leave };
}
