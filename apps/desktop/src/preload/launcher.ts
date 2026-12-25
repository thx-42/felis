import { contextBridge, ipcRenderer } from "electron";
import {
  channels,
  type DeviceCodeShown,
  type Failure,
  type LauncherApi,
} from "../launcher-api.ts";

function on<T>(channel: string, listener: (value: T) => void): void {
  ipcRenderer.on(channel, (_event, value: T) => listener(value));
}

const api: LauncherApi = {
  state: () => ipcRenderer.invoke(channels.state),
  probe: (input) => ipcRenderer.invoke(channels.probe, input),
  signIn: (origin) => ipcRenderer.invoke(channels.signIn, origin),
  signInByBrowser: (origin) =>
    ipcRenderer.invoke(channels.signInByBrowser, origin),
  useLocal: () => ipcRenderer.invoke(channels.useLocal),
  reopen: () => ipcRenderer.invoke(channels.reopen),
  cancel: () => ipcRenderer.invoke(channels.cancel),
  openInstallGuide: () => ipcRenderer.invoke(channels.openInstallGuide),
  left: () => ipcRenderer.invoke(channels.left),
  retry: () => ipcRenderer.invoke(channels.retry),
  onCode: (listener) => on<DeviceCodeShown>(channels.code, listener),
  onFailed: (listener) => on<Failure>(channels.failed, listener),
  onConnecting: (listener) => on<string>(channels.connecting, listener),
  onDownload: (listener) =>
    on<{ done: number; total: number }>(channels.download, listener),
  onReady: (listener) => on<undefined>(channels.ready, () => listener()),
  onOffline: (listener) => on<undefined>(channels.offline, () => listener()),
};

contextBridge.exposeInMainWorld("launcher", api);
