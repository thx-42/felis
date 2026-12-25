import { z } from "zod";
import { type Channel, channelSchema, highlightSchema } from "./update.ts";
import {
  type LocalDictationModel,
  type LocalVoiceModel,
  localVoiceModelSchema,
} from "./voice.ts";

/**
 * What the Mac app tells the instance's page about this Mac (D-196). Only the
 * Mac app's window has it, as `window.felisDesktop`.
 */
export const chosenFolderSchema = z.object({
  projectId: z.string(),
  /** Shown with ~ for the home folder, such as `~/Code/kumo-web`. */
  path: z.string(),
  name: z.string(),
});

/** What macOS lets felis do (D-198), as System Settings shows it. */
export const macPermissionSchema = z.enum([
  "granted",
  "denied",
  "not-determined",
  "restricted",
  "unknown",
]);

/** One past screen session, newest first in Ce Mac. */
export const screenSessionSchema = z.object({
  agent: z.string(),
  /** The one app it had, or null for the whole screen. */
  app: z.string().nullable(),
  startedAt: z.number(),
  endedAt: z.number(),
  outcome: z.enum(["ended", "stopped", "refused"]),
});

export const thisMacSchema = z.object({
  appVersion: z.string(),
  computerName: z.string(),
  system: z.object({
    platform: z.enum(["linux", "darwin"]).optional(),
    /** macOS's version, such as `27.2`. */
    version: z.string(),
    arch: z.string(),
    memoryBytes: z.number(),
  }),
  /** The machine this Mac is on the instance, or null before it is linked. */
  machineId: z.string().nullable(),
  /** The app opens, in the menu bar, when the person logs in (D-202). */
  openAtLogin: z.boolean(),
  /** felis-node, which runs the projects of the chosen folders. */
  node: z.enum(["off", "starting", "running", "failed"]),
  folders: z.array(chosenFolderSchema),
  permissions: z.object({
    microphone: macPermissionSchema,
    screen: macPermissionSchema,
    accessibility: macPermissionSchema,
  }),
  screenSessions: z.array(screenSessionSchema),
});

/** A folder the person just picked: `ticket` attaches it to the project made for it. */
export const pickedFolderSchema = z.object({
  ticket: z.string(),
  /** The folder's name, to suggest a project name. */
  name: z.string(),
  path: z.string(),
});

export const desktopErrorCodeSchema = z.enum([
  /** Linking a Mac makes a machine: only an administrator can. */
  "not-admin",
  "unreachable",
  /** The ticket is unknown or used: pick the folder again. */
  "ticket",
  "not-folder",
  /** Dictation's model is not installed. */
  "no-voice",
  /** The call did not come from the instance's own page. */
  "denied",
  "failed",
]);

/** A voice model on this Mac (D-197, D-200): downloaded on demand. */
export const voiceStateSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("absent"), bytes: z.number() }),
  z.object({
    state: z.literal("installing"),
    done: z.number(),
    total: z.number(),
  }),
  z.object({ state: z.literal("installed"), bytes: z.number() }),
  z.object({
    state: z.literal("failed"),
    reason: z.enum(["download", "checksum", "extract"]),
  }),
]);

/** Every model of the catalog, and where each one stands. */
export const voiceModelsSchema = z.record(
  localVoiceModelSchema,
  voiceStateSchema,
);

/** What Supertonic read: mono samples, played by the page. */
export const spokenAudioSchema = z.object({
  samples: z.instanceof(Float32Array),
  sampleRate: z.number(),
});

/** The app's version and its next one (D-199), for Réglages › À propos. */
export const updateStateSchema = z.object({
  current: z.string(),
  arch: z.string(),
  /** Built by the release, with our key inside: it can update itself. */
  updatable: z.boolean(),
  /** This Mac's own instance is open: both are updated together, from its pages. */
  withInstance: z.boolean(),
  /** Install a ready update when the app quits. */
  auto: z.boolean(),
  channel: channelSchema,
  next: z
    .object({
      version: z.string(),
      /** What it brings, as its signed manifest says. */
      highlights: z.array(highlightSchema),
      state: z.enum(["downloading", "ready", "failed"]),
    })
    .nullable(),
});

/** Whether a Linux AppImage is in the desktop's menu with its icon. */
export const desktopIntegrationSchema = z.enum([
  "installed",
  "missing",
  /** Missing, and the person closed the banner. */
  "dismissed",
  /** Not an AppImage: nothing to install. */
  "unsupported",
]);

export type DesktopIntegration = z.infer<typeof desktopIntegrationSchema>;
export type UpdateState = z.infer<typeof updateStateSchema>;
export type ChosenFolder = z.infer<typeof chosenFolderSchema>;
export type MacPermission = z.infer<typeof macPermissionSchema>;
export type ScreenSession = z.infer<typeof screenSessionSchema>;
export type VoiceState = z.infer<typeof voiceStateSchema>;
export type VoiceModels = z.infer<typeof voiceModelsSchema>;
export type SpokenAudio = z.infer<typeof spokenAudioSchema>;
export type ThisMac = z.infer<typeof thisMacSchema>;
export type PickedFolder = z.infer<typeof pickedFolderSchema>;
export type DesktopErrorCode = z.infer<typeof desktopErrorCodeSchema>;

export const signInExitSchema = z.enum(["browser", "instances"]);
export type SignInExit = z.infer<typeof signInExitSchema>;

/** `window.felisDesktop`, in the Mac app only. Failures reject with an Error whose message is a DesktopErrorCode. */
export type FelisDesktop = {
  thisMac(): Promise<ThisMac>;
  /** Makes this Mac a machine of the instance and starts felis-node. */
  link(): Promise<ThisMac>;
  /** Opens the app, in the menu bar, at each login; or no longer. */
  setOpenAtLogin(on: boolean): Promise<ThisMac>;
  /** The native folder picker; null when the person cancels. */
  pickFolder(): Promise<PickedFolder | null>;
  /** A folder dropped on the page; null when what was dropped is not a folder. */
  folderOfDrop(file: File): Promise<PickedFolder | null>;
  /** The project made for a picked folder now runs in that folder. */
  attachFolder(ticket: string, projectId: string): Promise<ThisMac>;
  /** The project no longer runs in the folder; the folder is left as it is. */
  forgetFolder(projectId: string): Promise<ThisMac>;
  /** Opens System Settings at that permission, where the person grants it. */
  openPermission(
    kind: "microphone" | "screen" | "accessibility",
  ): Promise<void>;
  /** Shows the folder in the Finder. */
  showFolder(projectId: string): Promise<void>;
  onChange(listener: (mac: ThisMac) => void): () => void;
  voice(): Promise<VoiceModels>;
  /** Downloads a model; progress comes through onVoice. */
  installVoice(model: LocalVoiceModel): Promise<VoiceModels>;
  removeVoice(model: LocalVoiceModel): Promise<VoiceModels>;
  /** Mono samples at 16 kHz, from the page's microphone; language as `fr`. */
  transcribe(
    samples: Float32Array,
    model: LocalDictationModel,
    language: string,
  ): Promise<string>;
  /** Reads a text with Supertonic 3, voice 0 to 9. */
  speak(
    text: string,
    options: { speaker: number; speed: number; language: string },
  ): Promise<SpokenAudio>;
  onVoice(listener: (models: VoiceModels) => void): () => void;
  update(check?: boolean): Promise<UpdateState>;
  /** Installs the ready update and restarts the app. */
  restartToUpdate(): Promise<void>;
  setAutoUpdate(auto: boolean): Promise<UpdateState>;
  setUpdateChannel(channel: Channel): Promise<UpdateState>;
  onUpdate(listener: (state: UpdateState) => void): () => void;
  /** ⌥Space, anywhere on the Mac: start dictating, or send what was said. */
  onDictate(listener: () => void): () => void;
  /** True on this Mac's own instance while its password is still the app's. */
  needsPassword(): Promise<boolean>;
  /** Replaces the app's password with the person's, on this Mac's instance. */
  setPassword(password: string): Promise<void>;
  /** The password changed in the settings: the app signs in with it now. */
  rememberPassword(password: string): Promise<void>;
  /**
   * Leaves the sign-in page: for the browser, which knows the passkeys, or to
   * choose another felis. Absent from apps that only sign in by browser.
   */
  leaveSignIn?: (to: SignInExit) => Promise<void>;
  /** Absent from apps older than the Linux launcher. */
  desktopIntegration?: () => Promise<DesktopIntegration>;
  /** Installs the launcher and icon; a system notification says how it went. */
  installDesktopIntegration?: () => Promise<DesktopIntegration>;
  /** The person closed the banner: it does not come back. */
  dismissDesktopIntegration?: () => Promise<DesktopIntegration>;
};

/**
 * `window.felisMobile.voice`, in the phone app only: the same models as the
 * Mac's, run by the phone, which plays what it reads itself.
 */
export type PhoneVoice = {
  /** The models this phone can run: a small one is not offered them all. */
  voice(): Promise<Partial<VoiceModels>>;
  installVoice(model: LocalVoiceModel): Promise<Partial<VoiceModels>>;
  removeVoice(model: LocalVoiceModel): Promise<Partial<VoiceModels>>;
  onVoice(listener: (models: Partial<VoiceModels>) => void): () => void;
  transcribe: FelisDesktop["transcribe"];
  /** Resolves once heard, or stopped; a null speaker is the phone's own voice. */
  read(
    text: string,
    options: { speaker: number | null; speed: number; language: string },
  ): Promise<void>;
  stopReading(): void;
};

/** What the Mac knows that the instance does not, for the menu-bar panel. */
export const panelMacSchema = z.object({
  host: z.string(),
  /** Folders of this Mac opened to the agents. */
  folders: z.number().int().nonnegative(),
  /** The agent using the Mac's screen now. */
  screen: z
    .object({
      agent: z.string(),
      /** The one app it may use, or null for the whole screen. */
      app: z.string().nullable(),
      startedAt: z.number(),
    })
    .nullable(),
});

/** `window.felisPanel`: the panel's page asks the Mac app (D-253). */
export type FelisPanel = {
  state(): Promise<z.infer<typeof panelMacSchema>>;
  stopScreen(): Promise<void>;
  /** Brings the app's window forward, on this page of the instance if given. */
  open(path?: string): Promise<void>;
  /** The same short menu as a right click on the icon. */
  menu(): Promise<void>;
  /** The page's height, so the window fits it. */
  resize(height: number): Promise<void>;
  /** The page shows: the app stops waiting and drops its fallback screen. */
  ready(): Promise<void>;
};

export type PanelMac = z.infer<typeof panelMacSchema>;
