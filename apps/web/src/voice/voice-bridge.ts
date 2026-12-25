import type { FelisDesktop, PhoneVoice } from "@felis/shared";
import { desktopBridge } from "../desktop/bridge.ts";
import { felisMobile } from "../push/felis-mobile.ts";

/** The voice models of the device around this page: a Mac's or a phone's. */
export type VoiceBridge = Pick<
  PhoneVoice,
  "voice" | "installVoice" | "removeVoice" | "onVoice" | "transcribe"
> &
  Partial<Pick<FelisDesktop, "onDictate">>;

/** The phone app's voice, or nothing anywhere else. */
export function phoneVoice(): PhoneVoice | undefined {
  return felisMobile()?.voice;
}

/** The same object at each call: effects depend on it. Nothing in a browser. */
export function voiceBridge(): VoiceBridge | undefined {
  return desktopBridge() ?? phoneVoice();
}
