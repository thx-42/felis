import { t } from "../i18n.ts";
import { channels } from "../launcher-api.ts";
import type { AppWindow } from "./app-window.ts";
import { instanceLabel } from "./instance-label.ts";
import { onTokenRenewed, useInstance } from "./instance-session.ts";
import type { InstanceStore } from "./instances.ts";
import { logger } from "./log.ts";
import { type StripStatus, stripChannel } from "./strip-status.ts";

/** Loads the signed-in instance in the window and notices when its session ends. */
export class InstanceShell {
  readonly #view: AppWindow;
  readonly #store: InstanceStore;
  #origin: string | undefined;
  #token: string | undefined;
  #online = false;
  #shown = { name: "", place: "" };
  readonly #isLocal: (origin: string) => Promise<boolean>;
  /** The instance page has finished loading since it was opened. */
  loaded = false;
  /** The instance did not answer since it was opened. */
  failed = false;
  /** The instance refused the token: the launcher asks to sign in again. */
  onSignedOut: (host: string) => void = () => {};

  constructor(
    view: AppWindow,
    store: InstanceStore,
    isLocal: (origin: string) => Promise<boolean>,
  ) {
    this.#isLocal = isLocal;
    this.#view = view;
    this.#store = store;
    onTokenRenewed((token) => this.#renew(token));
    view.strip.webContents.on("did-finish-load", () =>
      this.#status(this.#online),
    );
    const contents = view.instance.webContents;
    contents.on("did-start-navigation", ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument) this.failed = false;
    });
    contents.on("did-finish-load", () => {
      // The error page of a failed load finishes loading too.
      if (this.#origin === undefined || this.failed) return;
      this.loaded = true;
      this.#status(true);
      view.launcher?.webContents.send(channels.ready);
    });
    contents.on(
      "did-fail-load",
      (_event, code, description, url, mainFrame) => {
        if (!mainFrame || code === -3) return;
        logger.warn({ code, description, url }, "the instance did not load");
        this.failed = true;
        this.#status(false);
        view.launcher?.webContents.send(channels.offline);
      },
    );
    // The web app sends people to /login when the session is gone.
    contents.on(
      "did-navigate-in-page",
      (_event, url) => void this.#checkSession(url),
    );
    contents.on("did-navigate", (_event, url) => void this.#checkSession(url));
  }

  /** The signed-in instance, for Ce Mac's calls. */
  get signed(): { origin: string; token: string } | undefined {
    if (this.#origin === undefined || this.#token === undefined)
      return undefined;
    return { origin: this.#origin, token: this.#token };
  }

  /** Signing in or out of an instance. */
  onInstance: (origin: string | undefined) => void = () => {};

  get host(): string | undefined {
    return this.#origin === undefined ? undefined : new URL(this.#origin).host;
  }

  /** What the app calls this instance: the Mac's name when it is local. */
  get name(): string | undefined {
    if (this.#origin === undefined) return undefined;
    return this.#shown.name === "" ? this.host : this.#shown.name;
  }

  #generation = 0;

  async open(origin: string, token: string): Promise<void> {
    const generation = ++this.#generation;
    this.#origin = origin;
    this.#token = token;
    this.loaded = false;
    this.failed = false;
    const shown = await instanceLabel(origin, await this.#isLocal(origin));
    if (generation !== this.#generation || this.#origin !== origin) return;
    this.#shown = shown;
    useInstance({ origin, token });
    this.onInstance(origin);
    this.#status(false);
    await this.#view.instance.webContents
      .loadURL(origin)
      .catch((error: unknown) => {
        logger.warn({ err: error, origin }, "loading the instance failed");
      });
  }

  /** The instance whose sign-in page is shown, until someone signs in. */
  get signingIn(): string | undefined {
    return this.#token === undefined ? this.#origin : undefined;
  }

  /** Shows the instance's own sign-in page, in the app (D-423). */
  async signIn(origin: string, handle: string | undefined): Promise<void> {
    this.#generation++;
    this.#origin = origin;
    this.#token = undefined;
    this.loaded = false;
    this.failed = false;
    useInstance({ origin });
    this.#status(false);
    const page = new URL("/login", origin);
    if (handle !== undefined) page.searchParams.set("handle", handle);
    await this.#view.instance.webContents.loadURL(page.href);
  }

  /** The sign-in page is left without signing in. */
  leaveSignIn(): void {
    if (this.signingIn === undefined) return;
    this.#origin = undefined;
    useInstance(undefined);
  }

  /** Asks again an instance that did not answer. */
  async retry(): Promise<void> {
    const signed = this.signed;
    if (signed !== undefined) await this.open(signed.origin, signed.token);
  }

  /** Opens a page of the instance, such as /settings. */
  go(path: string): void {
    if (this.#origin === undefined) return;
    void this.#view.instance.webContents.loadURL(
      new URL(path, this.#origin).href,
    );
    this.#view.show();
  }

  /** Ends the session on the server too, then forgets the token. */
  async signOut(): Promise<void> {
    const origin = this.#origin;
    if (origin === undefined) return;
    await fetch(`${origin}/api/auth/sign-out`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.#token}`, origin },
    }).catch((error: unknown) =>
      logger.warn({ err: error }, "server sign-out failed"),
    );
    await this.#forget(origin);
  }

  /** Leaves the instance without asking it anything: it is being erased. */
  async leave(): Promise<void> {
    if (this.#origin === undefined) return;
    await this.#forget(this.#origin, false);
    void this.#view.instance.webContents
      .loadURL("about:blank")
      .catch(() => undefined);
  }

  async #checkSession(url: string): Promise<void> {
    const origin = this.#origin;
    if (this.signed === undefined || origin === undefined) return;
    if (!url.startsWith(`${origin}/login`)) return;
    // A request sent just before the token was replaced is refused, though
    // the app is still signed in.
    if (await this.#stillSignedIn(origin)) {
      void this.#view.instance.webContents
        .loadURL(origin)
        .catch((error: unknown) => {
          logger.warn({ err: error, origin }, "loading the instance failed");
        });
      return;
    }
    if (this.#origin === origin) await this.#forget(origin);
  }

  async #stillSignedIn(origin: string): Promise<boolean> {
    try {
      const answer = await fetch(`${origin}/api/me`, {
        headers: { authorization: `Bearer ${this.#token}` },
        signal: AbortSignal.timeout(5_000),
      });
      return answer.ok;
    } catch (error) {
      logger.warn({ err: error, origin }, "could not check the session");
      return false;
    }
  }

  #renew(token: string): void {
    const origin = this.#origin;
    if (origin === undefined) return;
    const first = this.#token === undefined;
    this.#token = token;
    if (first) void this.#welcome(origin);
    this.#store.signIn(origin, token).catch((error: unknown) => {
      logger.error({ err: error }, "could not keep the new session");
    });
  }

  async #forget(origin: string, signedOut = true): Promise<void> {
    await this.#store.signOut(origin);
    useInstance(undefined);
    this.#origin = undefined;
    this.#token = undefined;
    this.#shown = { name: "", place: "" };
    this.onInstance(undefined);
    this.#status(false);
    if (signedOut) this.onSignedOut(new URL(origin).host);
  }

  /** Someone signed in on the page: it goes on by itself, the app follows. */
  async #welcome(origin: string): Promise<void> {
    const generation = this.#generation;
    const shown = await instanceLabel(origin, await this.#isLocal(origin));
    if (generation !== this.#generation || this.#origin !== origin) return;
    this.#shown = shown;
    this.onInstance(origin);
    this.#status(this.loaded);
  }

  #status(online: boolean): void {
    this.#online = online;
    const label = t(online ? "titlebar.online" : "titlebar.offline");
    const shown = this.#token ? this.#shown : { name: "", place: "" };
    const status: StripStatus = { ...shown, online, label };
    this.#view.strip.webContents.send(stripChannel, status);
  }
}
