import { type FelisPanel, panelMacSchema } from "@felis/shared";
import { contextBridge, ipcRenderer } from "electron";
import { type PanelOffApi, panelChannels } from "../panel-api.ts";
// The panel dictates like the window does: the same `window.felisDesktop`.
import "./instance.ts";

const panel: FelisPanel = {
  state: async () =>
    panelMacSchema.parse(await ipcRenderer.invoke(panelChannels.state)),
  stopScreen: () => ipcRenderer.invoke(panelChannels.stopScreen),
  open: (path) => ipcRenderer.invoke(panelChannels.open, path),
  menu: () => ipcRenderer.invoke(panelChannels.menu),
  resize: (height) => ipcRenderer.invoke(panelChannels.resize, height),
  ready: () => ipcRenderer.invoke(panelChannels.ready),
};

const off: PanelOffApi = {
  state: () => ipcRenderer.invoke(panelChannels.off),
  retry: () => ipcRenderer.invoke(panelChannels.retry),
  open: () => ipcRenderer.invoke(panelChannels.open),
  switchInstance: () => ipcRenderer.invoke(panelChannels.switchInstance),
  resize: (height) => ipcRenderer.invoke(panelChannels.resize, height),
};

contextBridge.exposeInMainWorld("felisPanel", panel);
contextBridge.exposeInMainWorld("panelOff", off);
