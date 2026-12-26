import { z } from "zod";

/** Where installing felis on a server is explained. */
export const installGuideUrl = "https://github.com/thx-42/felis#d%C3%A9marrer";

export const failureSchema = z.enum([
  "empty",
  "invalid",
  "insecure",
  "unreachable",
  "not-felis",
  "denied",
  "expired",
  "cancelled",
  "signedOut",
  /** felis could not start on this Mac. */
  "local",
  "keyring",
]);
export type Failure = z.infer<typeof failureSchema>;

/**
 * first: nothing known yet, the arrival then where felis lives.
 * next: signed in, the short way back in while the instance loads.
 * signin: back to the known instances, after a sign-out or to switch.
 */
export type LauncherState = {
  mode: "first" | "next" | "signin";
  locale: string;
  /** This app is a nightly build: the launcher says so (D-251). */
  nightly: boolean;
  /** Run from the sources: the launcher says « Development », in red. */
  development: boolean;
  /** Sign in to this one by browser right away. */
  browser?: string;
  host?: string;
  /** `host` is this Mac's own instance: shown as « this Mac », not as localhost:PORT. */
  hostIsLocal?: boolean;
  recent: {
    origin: string;
    host: string;
    signedIn: boolean;
    /** This Mac's own instance, run by the app (D-201). */
    local: boolean;
  }[];
  failure?: Failure;
  /** The instance has already loaded behind the launcher. */
  ready: boolean;
  /** It was asked for, and did not answer. */
  offline: boolean;
};

export type DeviceCodeShown = {
  userCode: string;
  host: string;
  expiresAt: number;
};

/** What the launcher page may ask of the app, through its preload. */
export type LauncherApi = {
  state(): Promise<LauncherState>;
  probe(input: string): Promise<{ origin: string } | { failure: Failure }>;
  signIn(origin: string): Promise<void>;
  signInByBrowser(origin: string): Promise<void>;
  /** felis on this Mac, without a server: the app runs it (D-201). */
  useLocal(): Promise<void>;
  reopen(): Promise<void>;
  cancel(): Promise<void>;
  openInstallGuide(): Promise<void>;
  left(): Promise<void>;
  /** Loads again the instance that did not answer. */
  retry(): Promise<void>;
  onCode(listener: (code: DeviceCodeShown) => void): void;
  onFailed(listener: (failure: Failure) => void): void;
  onConnecting(listener: (host: string) => void): void;
  /** felis being fetched for this Mac, the first time (D-202). */
  onDownload(
    listener: (progress: { done: number; total: number }) => void,
  ): void;
  onReady(listener: () => void): void;
  /** The instance does not answer. */
  onOffline(listener: () => void): void;
};

export const channels = {
  state: "launcher:state",
  probe: "launcher:probe",
  signIn: "launcher:sign-in",
  signInByBrowser: "launcher:sign-in-by-browser",
  useLocal: "launcher:use-local",
  reopen: "launcher:reopen",
  cancel: "launcher:cancel",
  openInstallGuide: "launcher:install-guide",
  left: "launcher:left",
  retry: "launcher:retry",
  code: "launcher:code",
  failed: "launcher:failed",
  connecting: "launcher:connecting",
  download: "launcher:download",
  ready: "launcher:ready",
  offline: "launcher:offline",
} as const;
