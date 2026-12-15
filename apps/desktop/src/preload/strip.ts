import { contextBridge, ipcRenderer } from "electron";
import {
  type StripStatus,
  stripChannel,
  stripDragChannels,
} from "../main/strip-status.ts";

contextBridge.exposeInMainWorld("strip", {
  onStatus: (listener: (status: StripStatus) => void) =>
    ipcRenderer.on(stripChannel, (_event, status: StripStatus) =>
      listener(status),
    ),
  dragStart: () => ipcRenderer.send(stripDragChannels.start),
  dragMove: (dx: number, dy: number) =>
    ipcRenderer.send(stripDragChannels.move, dx, dy),
  zoom: () => ipcRenderer.send(stripDragChannels.zoom),
});
