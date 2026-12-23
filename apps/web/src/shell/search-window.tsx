import { createContext, type ReactNode, useContext } from "react";

const SearchContext = createContext<() => void>(() => undefined);

export function SearchProvider({
  open,
  children,
}: {
  open: () => void;
  children: ReactNode;
}) {
  return (
    <SearchContext.Provider value={open}>{children}</SearchContext.Provider>
  );
}

/** Opens the search over everything, as ⌘K does. */
export const useOpenSearch = () => useContext(SearchContext);
