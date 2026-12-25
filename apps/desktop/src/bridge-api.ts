import type { DesktopErrorCode } from "@felis/shared";

/** The channels behind `window.felisDesktop` (D-196). */
export const bridgeChannels = {
  thisMac: "desktop:this-mac",
  link: "desktop:link",
  openAtLogin: "desktop:open-at-login",
  pick: "desktop:pick",
  drop: "desktop:drop",
  attach: "desktop:attach",
  forget: "desktop:forget",
  show: "desktop:show",
  permission: "desktop:permission",
  changed: "desktop:changed",
  voice: "desktop:voice",
  installVoice: "desktop:install-voice",
  removeVoice: "desktop:remove-voice",
  transcribe: "desktop:transcribe",
  speak: "desktop:speak",
  voiceChanged: "desktop:voice-changed",
  dictate: "desktop:dictate",
  update: "desktop:update",
  restartToUpdate: "desktop:restart-to-update",
  setAutoUpdate: "desktop:set-auto-update",
  setUpdateChannel: "desktop:set-update-channel",
  updateChanged: "desktop:update-changed",
  needsPassword: "desktop:needs-password",
  setPassword: "desktop:set-password",
  rememberPassword: "desktop:remember-password",
  leaveSignIn: "desktop:leave-sign-in",
  integration: "desktop:integration",
  installIntegration: "desktop:install-integration",
  dismissIntegration: "desktop:dismiss-integration",
} as const;

/** What a bridge call answers: errors cross as codes, never as stacks. */
export type BridgeResult =
  | { ok: true; value: unknown }
  | { ok: false; code: DesktopErrorCode };
