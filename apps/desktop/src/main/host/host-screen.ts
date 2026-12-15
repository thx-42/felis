import { readFileSync, writeFileSync } from "node:fs";
import {
  type HostInput,
  type ScreenSession,
  screenSessionSchema,
} from "@felis/shared";
import { globalShortcut } from "electron";
import { z } from "zod";
import { logger } from "../log.ts";
import { captureScreen, type Frame } from "./capture.ts";
import { activate, frontmostApp, frontWindowBounds } from "./frontmost.ts";
import { askConsent, Banner } from "./host-windows.ts";
import { InputError, perform } from "./input.ts";
import type { PermissionGuide } from "./permission-guide.ts";

/** A session ends by itself after this long (D-198). */
const longestMs = 30 * 60_000;
const stopKeys = "Control+Alt+Command+.";
/** Ce Mac shows the last sessions. */
const keptSessions = 10;

function loadHistory(file: string): ScreenSession[] {
  try {
    return z
      .array(screenSessionSchema)
      .parse(JSON.parse(readFileSync(file, "utf8")));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return [];
    logger.warn(
      { err: error },
      "the screen sessions' history is unreadable: it starts over",
    );
    return [];
  }
}

export class HostError extends Error {
  readonly code: "REFUSED" | "BAD_REQUEST";

  constructor(code: "REFUSED" | "BAD_REQUEST", message: string) {
    super(message);
    this.code = code;
  }
}

type Session = {
  id: string;
  agent: string;
  /** The one app allowed, or null for the whole screen. */
  app: string | null;
  startedAt: number;
  timer: NodeJS.Timeout;
  /** The last screenshot's frame: clicks are relative to it. */
  frame: Frame | undefined;
};

export type OpenRequest = {
  sessionId: string;
  agent: string;
  workspace: string;
  title: string;
  goal: string;
  timeoutMs: number;
};

/** The Mac's screen for one agent at a time, with the person's consent. */
export class HostScreen {
  readonly #locale: () => string;
  readonly #guide: PermissionGuide;
  readonly #banner = new Banner(() => this.stop("stopped"));
  readonly #historyFile: string;
  #history: ScreenSession[];
  #opening = false;
  #session: Session | undefined;
  /** Ce Mac redraws when a session starts or ends. */
  onChange: () => void = () => {};

  constructor(
    locale: () => string,
    guide: PermissionGuide,
    historyFile: string,
  ) {
    this.#locale = locale;
    this.#guide = guide;
    this.#historyFile = historyFile;
    this.#history = loadHistory(historyFile);
  }

  /** Who has the screen now, for the menu-bar panel. */
  current() {
    const session = this.#session;
    if (session === undefined) return null;
    const { agent, app, startedAt } = session;
    return { agent, app, startedAt };
  }

  /** The last sessions, newest first. */
  history(): ScreenSession[] {
    return this.#history;
  }

  #remember(entry: ScreenSession): void {
    this.#history = [entry, ...this.#history].slice(0, keptSessions);
    try {
      writeFileSync(this.#historyFile, JSON.stringify(this.#history));
    } catch (error) {
      logger.warn(
        { err: error },
        "the screen sessions' history could not be saved",
      );
    }
    this.onChange();
  }

  async open(
    request: OpenRequest,
  ): Promise<{ granted: boolean; app: string | null }> {
    if (this.#session !== undefined) {
      throw new HostError(
        "REFUSED",
        `${this.#session.agent} already has the screen: wait for its session to end.`,
      );
    }
    if (this.#opening) return { granted: false, app: null };
    this.#opening = true;
    try {
      return await this.#request(request);
    } finally {
      this.#opening = false;
    }
  }

  async #request(request: OpenRequest) {
    // Leave time for the reply to travel back to the server.
    const deadline = Date.now() + request.timeoutMs - 1000;
    const front = await frontmostApp().catch(() => "");
    const app =
      front === "" || front === "felis" || front === "Electron" ? null : front;
    const choice = await askConsent(
      {
        ...request,
        locale: this.#locale(),
        app,
      },
      deadline,
    );
    if (!choice.granted || !(await this.#guide.openMissing(deadline))) {
      const now = Date.now();
      this.#remember({
        agent: request.agent,
        app,
        startedAt: now,
        endedAt: now,
        outcome: "refused",
      });
      return { granted: false, app: null };
    }
    const allowed = choice.scope === "app" ? app : null;
    const startedAt = Date.now();
    this.#session = {
      id: request.sessionId,
      agent: request.agent,
      app: allowed,
      startedAt,
      timer: setTimeout(() => this.stop("ended"), longestMs),
      frame: undefined,
    };
    this.#banner.show({
      locale: this.#locale(),
      agent: request.agent,
      app: allowed,
      startedAt,
    });
    globalShortcut.register(stopKeys, () => this.stop("stopped"));
    this.onChange();
    return { granted: true, app: allowed };
  }

  async screenshot(sessionId: string) {
    const session = this.#need(sessionId);
    const area =
      session.app === null ? undefined : await this.#front(session.app);
    const shot = await captureScreen(area);
    session.frame = shot.frame;
    return { png: shot.png, width: shot.width, height: shot.height };
  }

  async input(sessionId: string, input: HostInput): Promise<object> {
    const session = this.#need(sessionId);
    if (session.frame === undefined) {
      throw new HostError(
        "BAD_REQUEST",
        "Take a screenshot first: clicks are placed on the last screenshot.",
      );
    }
    if (session.app !== null) await this.#front(session.app);
    try {
      perform(input, session.frame);
    } catch (error) {
      if (error instanceof InputError) {
        throw new HostError("BAD_REQUEST", error.message);
      }
      throw error;
    }
    return {};
  }

  close(sessionId: string): object {
    if (this.#session?.id === sessionId) this.stop("ended");
    return {};
  }

  /** Ends the session now: by the agent, the banner, ⌃⌥⌘. or the clock. */
  stop(reason: "ended" | "stopped"): void {
    const session = this.#session;
    if (session === undefined) return;
    clearTimeout(session.timer);
    this.#session = undefined;
    this.#banner.hide();
    globalShortcut.unregister(stopKeys);
    logger.info({ agent: session.agent, reason }, "screen session ended");
    this.#remember({
      agent: session.agent,
      app: session.app,
      startedAt: session.startedAt,
      endedAt: Date.now(),
      outcome: reason,
    });
  }

  #need(sessionId: string): Session {
    if (this.#session?.id !== sessionId) {
      throw new HostError(
        "REFUSED",
        "The screen session is over (the person stopped it, or it timed out): ask again with mac_start if you still need it.",
      );
    }
    return this.#session;
  }

  /** The allowed app in front, and where its window is. */
  async #front(app: string) {
    if ((await frontmostApp()) !== app) await activate(app);
    if ((await frontmostApp()) !== app) {
      throw new HostError(
        "BAD_REQUEST",
        `${app} could not be brought to the front: it may be closed. Ask the person to open it.`,
      );
    }
    return frontWindowBounds(app);
  }
}
