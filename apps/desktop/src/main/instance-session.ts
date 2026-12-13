import { type Session, shell, type WebContents } from "electron";

/** The instance the app shows now, and the token that signs its requests. */
type Current = { origin: string; token: string } | undefined;

let current: Current;

/** Which instance the window shows; the bearer goes only there (D-194). */
export function useInstance(next: Current): void {
  current = next;
}

/** Same scheme, host and port as the instance: nothing else gets the token. */
export function isInstanceUrl(url: string): boolean {
  if (current === undefined) return false;
  try {
    const parsed = new URL(url);
    // A WebSocket (the terminal, the screen) is the same instance over ws(s).
    if (parsed.protocol === "ws:") parsed.protocol = "http:";
    if (parsed.protocol === "wss:") parsed.protocol = "https:";
    return parsed.origin === current.origin;
  } catch {
    return false;
  }
}

/** A web link outside the instance opens in the browser, nothing else does. */
export function openOutside(url: string): void {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
}

/**
 * The instance's session in the app: every request to the instance carries
 * the token, requests elsewhere never do, and only the instance may ask for
 * notifications or the clipboard.
 */
export function prepareSession(session: Session): void {
  session.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = { ...details.requestHeaders };
    delete headers.Authorization;
    if (current !== undefined && isInstanceUrl(details.url)) {
      headers.Authorization = `Bearer ${current.token}`;
    }
    callback({ requestHeaders: headers });
  });
  const allowed = new Set([
    "notifications",
    "clipboard-sanitized-write",
    "fullscreen",
  ]);
  // The microphone, for dictation only: never the camera (D-197).
  session.setPermissionRequestHandler(
    (contents, permission, callback, details) => {
      const audioOnly =
        permission === "media" &&
        "mediaTypes" in details &&
        (details.mediaTypes ?? []).every((type) => type === "audio");
      callback(
        (allowed.has(permission) || audioOnly) &&
          isInstanceUrl(contents.getURL()),
      );
    },
  );
  session.setPermissionCheckHandler(
    (_contents, permission, origin, details) =>
      (allowed.has(permission) ||
        (permission === "media" && details.mediaType === "audio")) &&
      isInstanceUrl(origin),
  );
}

/** Keeps the view on the instance: other sites open in the browser. */
export function guardNavigation(contents: WebContents): void {
  contents.on("will-navigate", (event, url) => {
    if (isInstanceUrl(url)) return;
    event.preventDefault();
    openOutside(url);
  });
  contents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: "deny" };
  });
}
