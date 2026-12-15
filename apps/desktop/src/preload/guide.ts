import { contextBridge, ipcRenderer } from "electron";
import { type GuideApi, guideStateSchema, hostChannels } from "../host-api.ts";

const api: GuideApi = {
  onState: (listener) => {
    ipcRenderer.on(hostChannels.guideState, (_event, value: unknown) => {
      listener(guideStateSchema.parse(value));
    });
  },
  drag: () => ipcRenderer.send(hostChannels.guideDrag),
  close: () => ipcRenderer.send(hostChannels.guideClose),
};

contextBridge.exposeInMainWorld("guide", api);
