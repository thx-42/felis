import { createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

/**
 * Where the artifact's own header lends room to what it shows: a design puts
 * its pages, history and review tools there, so there is a single bar.
 */
export const HeaderSlot = createContext<HTMLElement | null>(null);

/** In the artifact's header when it has one; else `alone`, in a bar of its own. */
export function InHeader({
  children,
  alone,
}: {
  children: ReactNode;
  alone: (children: ReactNode) => ReactNode;
}) {
  const slot = useContext(HeaderSlot);
  return slot ? createPortal(children, slot) : alone(children);
}

/** Whether what is shown sits in the artifact's header. */
export const useInHeader = () => useContext(HeaderSlot) !== null;
