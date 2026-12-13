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
