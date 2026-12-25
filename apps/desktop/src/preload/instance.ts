import {
  desktopIntegrationSchema,
  type FelisDesktop,
  pickedFolderSchema,
  spokenAudioSchema,
  type ThisMac,
  thisMacSchema,
  updateStateSchema,
  voiceModelsSchema,
} from "@felis/shared";
import { contextBridge, ipcRenderer, webUtils } from "electron";
import { z } from "zod";
import { type BridgeResult, bridgeChannels } from "../bridge-api.ts";

async function call<T>(
  schema: z.ZodType<T>,
  channel: string,
  ...args: unknown[]
): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as BridgeResult;
  if (!result.ok) throw new Error(result.code);
  return schema.parse(result.value);
}

const pickedOrNull = pickedFolderSchema.nullable();

/** `window.felisDesktop`: the instance's page asks the Mac (D-196). */
const bridge: FelisDesktop = {
  thisMac: () => call(thisMacSchema, bridgeChannels.thisMac),
  link: () => call(thisMacSchema, bridgeChannels.link),
  setOpenAtLogin: (on) => call(thisMacSchema, bridgeChannels.openAtLogin, on),
  pickFolder: () => call(pickedOrNull, bridgeChannels.pick),
  folderOfDrop: async (file) => {
    // Only a file really dropped from the disk has a path: a page cannot make one up.
    const path = webUtils.getPathForFile(file);
    if (path === "") return null;
    return call(pickedOrNull, bridgeChannels.drop, path);
  },
  attachFolder: (ticket, projectId) =>
    call(thisMacSchema, bridgeChannels.attach, ticket, projectId),
  forgetFolder: (projectId) =>
    call(thisMacSchema, bridgeChannels.forget, projectId),
  openPermission: async (kind) => {
    const result = (await ipcRenderer.invoke(
      bridgeChannels.permission,
      kind,
    )) as BridgeResult;
    if (!result.ok) throw new Error(result.code);
  },
  showFolder: async (projectId) => {
    const result = (await ipcRenderer.invoke(
      bridgeChannels.show,
      projectId,
    )) as BridgeResult;
    if (!result.ok) throw new Error(result.code);
  },
  onChange: (listener) => {
    const relay = (_event: unknown, value: unknown) =>
      listener(thisMacSchema.parse(value) as ThisMac);
    ipcRenderer.on(bridgeChannels.changed, relay);
    return () => ipcRenderer.removeListener(bridgeChannels.changed, relay);
  },
  voice: () => call(voiceModelsSchema, bridgeChannels.voice),
  installVoice: (model) =>
    call(voiceModelsSchema, bridgeChannels.installVoice, model),
  removeVoice: (model) =>
    call(voiceModelsSchema, bridgeChannels.removeVoice, model),
  transcribe: (samples, model, language) =>
    call(z.string(), bridgeChannels.transcribe, samples, model, language),
  speak: (text, options) =>
    call(spokenAudioSchema, bridgeChannels.speak, text, options),
  onVoice: (listener) => {
    const relay = (_event: unknown, value: unknown) =>
      listener(voiceModelsSchema.parse(value));
    ipcRenderer.on(bridgeChannels.voiceChanged, relay);
    return () => ipcRenderer.removeListener(bridgeChannels.voiceChanged, relay);
  },
  update: (check) => call(updateStateSchema, bridgeChannels.update, check),
  restartToUpdate: async () => {
    await call(z.unknown(), bridgeChannels.restartToUpdate);
  },
  setAutoUpdate: (auto) =>
    call(updateStateSchema, bridgeChannels.setAutoUpdate, auto),
  setUpdateChannel: (channel) =>
    call(updateStateSchema, bridgeChannels.setUpdateChannel, channel),
  onUpdate: (listener) => {
    const relay = (_event: unknown, value: unknown) =>
      listener(updateStateSchema.parse(value));
    ipcRenderer.on(bridgeChannels.updateChanged, relay);
    return () =>
      ipcRenderer.removeListener(bridgeChannels.updateChanged, relay);
  },
  needsPassword: () => call(z.boolean(), bridgeChannels.needsPassword),
  setPassword: async (password) => {
    await call(z.null(), bridgeChannels.setPassword, password);
  },
  rememberPassword: async (password) => {
    await call(z.null(), bridgeChannels.rememberPassword, password);
  },
  leaveSignIn: async (to) => {
    await call(z.null(), bridgeChannels.leaveSignIn, to);
  },
  desktopIntegration: () =>
    call(desktopIntegrationSchema, bridgeChannels.integration),
  installDesktopIntegration: () =>
    call(desktopIntegrationSchema, bridgeChannels.installIntegration),
  dismissDesktopIntegration: () =>
    call(desktopIntegrationSchema, bridgeChannels.dismissIntegration),
  onDictate: (listener) => {
    const relay = () => listener();
    ipcRenderer.on(bridgeChannels.dictate, relay);
    return () => ipcRenderer.removeListener(bridgeChannels.dictate, relay);
  },
};

contextBridge.exposeInMainWorld("felisDesktop", bridge);
