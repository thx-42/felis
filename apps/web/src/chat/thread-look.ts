import { createContext, useContext } from "react";

/** How a thread shows who speaks: one's own words at the right, names only among several. */
export const ThreadLook = createContext<{
  /** Oneself; nobody where one only watches. */
  self: string | undefined;
  /** Several speak here: each group of messages gets its name and face. */
  group: boolean;
}>({ self: undefined, group: true });

export const useThreadLook = () => useContext(ThreadLook);
