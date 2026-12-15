import {
  type FelisDesktop,
  localVoiceModelSchema,
  type VoiceModels,
  type VoiceState,
} from "@felis/shared";

/** Every model of the catalog in one state; `changed` sets some apart. */
export function voiceModelsIn(
  state: VoiceState,
  changed: Partial<VoiceModels> = {},
): VoiceModels {
  return {
    ...(Object.fromEntries(
      localVoiceModelSchema.options.map((model) => [model, state]),
    ) as VoiceModels),
    ...changed,
  };
}

/** A Mac app bridge where nothing happens: tests override what they look at. */
export function quietBridge(): FelisDesktop {
  const never = async (): Promise<never> => {
    throw new Error("not in this test");
  };
  return {
    thisMac: never,
    link: never,
    setOpenAtLogin: never,
    pickFolder: async () => null,
    folderOfDrop: async () => null,
    attachFolder: never,
    forgetFolder: never,
    openPermission: async () => undefined,
    showFolder: async () => undefined,
    onChange: () => () => undefined,
    voice: async () => voiceModelsIn({ state: "absent", bytes: 0 }),
    installVoice: async () => voiceModelsIn({ state: "absent", bytes: 0 }),
    removeVoice: async () => voiceModelsIn({ state: "absent", bytes: 0 }),
    transcribe: async () => "",
    speak: never,
    onVoice: () => () => undefined,
    update: async () => ({
      withInstance: false,
      current: "1.4.0",
      arch: "arm64",
      updatable: true,
      auto: true,
      channel: "stable",
      next: null,
    }),
    restartToUpdate: async () => undefined,
    setAutoUpdate: never,
    setUpdateChannel: never,
    onUpdate: () => () => undefined,
    onDictate: () => () => undefined,
    needsPassword: async () => false,
    setPassword: never,
    rememberPassword: async () => undefined,
  };
}
