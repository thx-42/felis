/** The channels behind `window.felisPanel` and the panel's fallback screen (D-252). */
export const panelChannels = {
  state: "panel:state",
  stopScreen: "panel:stop-screen",
  open: "panel:open",
  menu: "panel:menu",
  resize: "panel:resize",
  ready: "panel:ready",
  off: "panel:off-state",
  retry: "panel:retry",
  switchInstance: "panel:switch-instance",
} as const;

/** The words of the fallback screen, in the Mac's language. */
export type PanelOff = {
  title: string;
  hint: string;
  retry: string;
  open: string;
  switchInstance: string;
};

export type PanelOffApi = {
  state(): Promise<PanelOff>;
  retry(): Promise<void>;
  open(): Promise<void>;
  switchInstance(): Promise<void>;
  resize(height: number): Promise<void>;
};
