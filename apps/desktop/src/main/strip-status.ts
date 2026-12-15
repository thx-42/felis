/** What the strip above the instance shows, already translated. */
export type StripStatus = {
  /** This Mac's name, or the server's address. */
  name: string;
  /** "Local" or "Cloud"; empty when signed out. */
  place: string;
  online: boolean;
  label: string;
};

export const stripChannel = "strip:status";

/** The strip moves the window itself: the system's drag regions fail on recent macOS. */
export const stripDragChannels = {
  start: "strip:drag-start",
  move: "strip:drag-move",
  zoom: "strip:zoom",
  minimize: "strip:minimize",
  close: "strip:close",
  menu: "strip:menu",
} as const;
