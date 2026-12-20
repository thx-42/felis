import { createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

const HeaderSlotContext = createContext<HTMLElement | null>(null);

/** Gives the open tab a place in the library's page header. */
export function HeaderSlotProvider({
  value,
  children,
}: {
  value: HTMLElement | null;
  children: ReactNode;
}) {
  return (
    <HeaderSlotContext.Provider value={value}>
      {children}
    </HeaderSlotContext.Provider>
  );
}

/** Renders a note's actions in the library header, beside its tabs. */
export function LibraryHeaderPortal({ children }: { children: ReactNode }) {
  const slot = useContext(HeaderSlotContext);
  return slot === null ? (
    <div className="mb-4 flex flex-wrap items-center gap-2">{children}</div>
  ) : (
    createPortal(children, slot)
  );
}
