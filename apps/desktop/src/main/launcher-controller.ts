import { channelOf, developmentVersion } from "@felis/shared";
import {
  app,
  type IpcMainInvokeEvent,
  ipcMain,
  shell,
  type WebContents,
} from "electron";
import { z } from "zod";
import {
  channels,
  type DeviceCodeShown,
  type Failure,
  failureSchema,
  installGuideUrl,
  type LauncherState,
} from "../launcher-api.ts";
import {
  type DeviceCode,
  LoginError,
  probeInstance,
  requestCode,
  verificationUrl,
  waitForApproval,
} from "./device-login.ts";
import { displayHost, instanceOrigin } from "./instance-url.ts";
import type { InstanceStore } from "./instances.ts";
import { SecondFactorNeeded } from "./local-account.ts";
import { logger } from "./log.ts";

type Hooks = {
  secureStorage: boolean;
  /** To the launcher view, if it is shown. */
  send(channel: string, value?: unknown): void;
  /** Only the launcher page may call these handlers. */
  isLauncher(sender: WebContents): boolean;
  /** Whether the instance has loaded behind the launcher. */
  isReady(): boolean;
  /** Signed in: load the instance behind the launcher. */
  signedIn(origin: string, token: string): Promise<void>;
  /** This Mac's own instance, if the app has made one. */
  localOrigin(): Promise<string | undefined>;
  /** Starts this Mac's instance and signs in to it; resolves with its origin and token. */
  startLocal(
    onBytes: (done: number, total: number) => void,
  ): Promise<{ origin: string; token: string }>;
  /** Whether it was asked for and did not answer. */
  isOffline(): boolean;
  /** Loads the current instance again. */
  retry(): Promise<void>;
  /** The cat went in: remove the launcher. */
  left(): void;
};

/** Answers the launcher page: probe an address, sign in with a code, then hand over. */
export class LauncherController {
  readonly #store: InstanceStore;
  readonly #hooks: Hooks;
  #mode: LauncherState["mode"] = "first";
  #failure: Failure | undefined;
  #host: string | undefined;
  #login:
    | { abort: AbortController; code: DeviceCode; origin: string }
    | undefined;

  constructor(store: InstanceStore, hooks: Hooks) {
    this.#store = store;
    this.#hooks = hooks;
    this.#listen();
  }

  /** What the next launcher page shows. */
  prepare(mode: LauncherState["mode"], host?: string, failure?: Failure): void {
    this.#mode = mode;
    this.#host = host;
    this.#failure = failure;
  }

  async #state(): Promise<LauncherState> {
    const local = await this.#hooks.localOrigin();
    const version = app.isPackaged ? app.getVersion() : developmentVersion;
    const recent = (await this.#store.list()).map((item) => ({
      origin: item.origin,
      host: displayHost(item.origin),
      signedIn: item.signedIn,
      local: item.origin === local,
    }));
    return {
      mode: this.#mode,
      locale: app.getPreferredSystemLanguages()[0] ?? app.getLocale(),
      nightly: channelOf(version) === "nightly",
      development: version === developmentVersion,
      ready: this.#hooks.isReady(),
      offline: this.#hooks.isOffline(),
      recent,
      ...(this.#host === undefined ? {} : { host: this.#host }),
      ...(this.#host !== undefined &&
      local !== undefined &&
      this.#host === displayHost(local)
        ? { hostIsLocal: true }
        : {}),
      ...(this.#failure === undefined ? {} : { failure: this.#failure }),
    };
  }

  async #probe(
    input: string,
  ): Promise<{ origin: string } | { failure: Failure }> {
    const parsed = instanceOrigin(input);
    if ("error" in parsed) return { failure: parsed.error };
    try {
      await probeInstance(parsed.origin);
      return parsed;
    } catch (error) {
      if (error instanceof LoginError) return { failure: error.reason };
      throw error;
    }
  }

  async #signIn(origin: string): Promise<void> {
    this.#login?.abort.abort();
    // Still signed in there: its own page says so if that is no longer true.
    const kept = await this.#store.token(origin);
    if (kept !== undefined) return this.#enter(origin, kept);
    const abort = new AbortController();
    try {
      const code = await requestCode(origin);
      const target = verificationUrl(code.verification_uri_complete, origin);
      if (target === undefined) throw new LoginError("not-felis");
      this.#login = { abort, code, origin };
      const shown: DeviceCodeShown = {
        userCode: code.user_code,
        host: displayHost(origin),
        expiresAt: Date.now() + code.expires_in * 1000,
      };
      this.#hooks.send(channels.code, shown);
      await shell.openExternal(target);
      const token = await waitForApproval(origin, code, abort.signal);
      await this.#enter(origin, token);
    } catch (error) {
      if (!(error instanceof LoginError)) throw error;
      this.#hooks.send(channels.failed, failureSchema.parse(error.reason));
    } finally {
      if (this.#login?.abort === abort) this.#login = undefined;
    }
  }

  async #enter(origin: string, token: string): Promise<void> {
    this.#hooks.send(channels.connecting, displayHost(origin));
    await this.#store.signIn(origin, token);
    await this.#hooks.signedIn(origin, token);
  }

  /** felis on this Mac: no address, no code to approve (D-201). */
  async #useLocal(): Promise<void> {
    this.#hooks.send(channels.connecting, "");
    // About every percent: enough for the progress line.
    let shown = 0;
    try {
      const { origin, token } = await this.#hooks.startLocal((done, total) => {
        if (total > 0 && done - shown < total / 100 && done < total) return;
        shown = done;
        this.#hooks.send(channels.download, { done, total });
      });
      await this.#store.signIn(origin, token);
      await this.#hooks.signedIn(origin, token);
    } catch (error) {
      if (!(error instanceof SecondFactorNeeded)) throw error;
      // The app has no second factor: the person signs in in their browser.
      await this.#signIn(error.origin);
    }
  }

  #listen(): void {
    const text = z.string().max(2048);
    const handle = (channel: string, run: (value: unknown) => unknown) => {
      ipcMain.handle(channel, (event: IpcMainInvokeEvent, value: unknown) => {
        if (!this.#hooks.isLauncher(event.sender)) {
          throw new Error(`${channel} is only answered to the launcher page`);
        }
        return run(value);
      });
    };
    handle(channels.state, () => this.#state());
    handle(channels.probe, (input) => this.#probe(text.parse(input)));
    handle(channels.signIn, (origin) => {
      const parsed = instanceOrigin(text.parse(origin));
      if ("error" in parsed)
        throw new Error(`Refused instance address: ${parsed.error}`);
      this.#signIn(parsed.origin).catch((error: unknown) => {
        logger.error({ err: error }, "device sign-in failed");
        this.#hooks.send(channels.failed, "unreachable");
      });
    });
    handle(channels.useLocal, () => {
      if (!this.#hooks.secureStorage)
        return this.#hooks.send(channels.failed, "keyring");
      this.#useLocal().catch((error: unknown) => {
        logger.error({ err: error }, "felis could not start on this Mac");
        this.#hooks.send(channels.failed, "local");
      });
    });
    handle(channels.reopen, async () => {
      const login = this.#login;
      if (login === undefined) return;
      const target = verificationUrl(
        login.code.verification_uri_complete,
        login.origin,
      );
      if (target !== undefined) await shell.openExternal(target);
    });
    handle(channels.cancel, () => this.#login?.abort.abort());
    handle(channels.openInstallGuide, () =>
      shell.openExternal(installGuideUrl),
    );
    handle(channels.retry, () => this.#hooks.retry());
    handle(channels.left, () => this.#hooks.left());
  }
}
