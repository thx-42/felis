import { useCallback, useLayoutEffect, useRef } from "react";

const pinnedThreshold = 48;

/**
 * Follows new content unless the reader has scrolled up. Content that grows by
 * itself (a picture, a generated page) is followed too: only a move upwards
 * lets go of the bottom. So is the room left by a message being written.
 */
export function usePinnedScroll<Box extends HTMLElement = HTMLElement>() {
  const scrollRef = useRef<Box>(null);
  const pinnedRef = useRef(true);
  const lastTop = useRef(0);
  const observer = useRef<ResizeObserver>(null);

  const follow = useCallback(() => {
    const node = scrollRef.current;
    if (node !== null && pinnedRef.current) node.scrollTop = node.scrollHeight;
  }, []);

  useLayoutEffect(follow);

  const contentRef = useCallback(
    (content: HTMLDivElement | null) => {
      observer.current?.disconnect();
      if (content === null) return;
      observer.current = new ResizeObserver(follow);
      observer.current.observe(content);
      // The scrolling box itself, which shrinks as the input grows.
      if (content.parentElement)
        observer.current.observe(content.parentElement);
    },
    [follow],
  );

  const toBottom = useCallback(() => {
    pinnedRef.current = true;
    follow();
  }, [follow]);

  function onScroll(): void {
    const node = scrollRef.current;
    if (node === null) return;
    const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
    if (distance < pinnedThreshold) pinnedRef.current = true;
    else if (node.scrollTop < lastTop.current) pinnedRef.current = false;
    lastTop.current = node.scrollTop;
  }

  return { scrollRef, contentRef, onScroll, toBottom };
}
