import type { PhoneVoice } from "@felis/shared";

/** A phone app around the page, as its web view leaves it on `window`. */
export function setPhone(voice: Partial<PhoneVoice> | undefined): void {
  if (voice === undefined) {
    Reflect.deleteProperty(window, "felisMobile");
    return;
  }
  const quiet: PhoneVoice = {
    voice: async () => ({}),
    installVoice: async () => ({}),
    removeVoice: async () => ({}),
    onVoice: () => () => undefined,
    transcribe: async () => "",
    read: async () => undefined,
    stopReading: () => undefined,
  };
  Reflect.set(window, "felisMobile", {
    openSettings: () => undefined,
    voice: { ...quiet, ...voice },
  });
}
