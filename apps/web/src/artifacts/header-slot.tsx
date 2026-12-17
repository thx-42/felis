import { createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

/** The header's room for tools, and its last place, just before « Share ». */
export type HeaderSlots = { main: HTMLElement | null; end: HTMLElement | null };

/**
 * Where the artifact's own header lends room to what it shows: a design puts
 * its pages, history and review tools there, so there is a single bar.
 */
export const HeaderSlot = createContext<HeaderSlots>({ main: null, end: null });

/**
 * In the artifact's header when it has one; else `alone`, in a bar of its own.
 * `end` goes beside the conversation's toggle, before « Share ».
 */
export function InHeader({
  children,
  end,
  alone,
}: {
  children: ReactNode;
  end?: ReactNode;
  alone: (children: ReactNode) => ReactNode;
}) {
  const { main, end: last } = useContext(HeaderSlot);
  if (main === null) {
    return alone(
      <>
        {children}
        {end}
      </>,
    );
  }
  return (
    <>
      {createPortal(children, main)}
      {end === undefined ? null : createPortal(end, last ?? main)}
    </>
  );
}

/** Whether what is shown sits in the artifact's header. */
export const useInHeader = () => useContext(HeaderSlot).main !== null;
