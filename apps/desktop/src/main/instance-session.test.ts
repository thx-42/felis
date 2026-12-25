import type { Session, WebContents } from "electron";
import { beforeEach, expect, test, vi } from "vitest";

vi.mock("electron", () => ({ shell: { openExternal: vi.fn() } }));

const { shell } = await import("electron");
const {
  guardNavigation,
  isInstanceUrl,
  onTokenRenewed,
  prepareSession,
  useInstance,
} = await import("./instance-session.ts");

const openExternal = vi.mocked(shell.openExternal);
const instance = "http://localhost:59762";

type RequestDetails = {
  requestingUrl: string;
  isMainFrame: boolean;
  mediaTypes?: Array<"audio" | "video">;
};
type RequestHandler = (
  contents: unknown,
  permission: string,
  callback: (granted: boolean) => void,
  details: RequestDetails,
) => void;
type CheckDetails = {
  requestingUrl?: string;
  isMainFrame: boolean;
  mediaType?: "audio" | "video" | "unknown";
};
type CheckHandler = (
  contents: unknown,
  permission: string,
  origin: string,
  details: CheckDetails,
) => boolean;

type HeadersListener = (
  details: { url: string; responseHeaders?: Record<string, string[]> },
  callback: (answer: object) => void,
) => void;

function handlers() {
  const found: {
    request?: RequestHandler;
    check?: CheckHandler;
    received?: HeadersListener;
  } = {};
  const session = {
    webRequest: {
      onBeforeSendHeaders: () => undefined,
      onHeadersReceived: (listener: HeadersListener) => {
        found.received = listener;
      },
    },
    setPermissionRequestHandler: (handler: RequestHandler) => {
      found.request = handler;
    },
    setPermissionCheckHandler: (handler: CheckHandler) => {
      found.check = handler;
    },
  };
  prepareSession(session as unknown as Session);
  if (!found.request || !found.check || !found.received) {
    throw new Error("permission handlers were not registered");
  }
  return {
    request: found.request,
    check: found.check,
    received: found.received,
  };
}

function granted(
  request: RequestHandler,
  permission: string,
  details: RequestDetails,
): boolean {
  let answer: boolean | undefined;
  const contents = { getURL: () => "https://evil.example/" };
  request(contents, permission, (value) => (answer = value), details);
  return answer === true;
}

beforeEach(() => {
  openExternal.mockClear();
  useInstance({ origin: instance, token: "t" });
});

test("the token goes to the instance, WebSockets included, and nowhere else", () => {
  expect(isInstanceUrl("http://localhost:59762/api/me")).toBe(true);
  expect(isInstanceUrl("ws://localhost:59762/api/workspaces/w/terminal")).toBe(
    true,
  );
  expect(isInstanceUrl("ws://localhost:1234/terminal")).toBe(false);
  expect(isInstanceUrl("https://example.com/")).toBe(false);
  expect(isInstanceUrl("wss://localhost:59762/x")).toBe(false);
});

test("permissions follow the requesting frame, never the page's current URL", () => {
  const { request } = handlers();
  expect(
    granted(request, "notifications", {
      requestingUrl: `${instance}/chat`,
      isMainFrame: true,
    }),
  ).toBe(true);
  expect(
    granted(request, "notifications", {
      requestingUrl: `${instance}/chat`,
      isMainFrame: false,
    }),
  ).toBe(false);
  expect(
    granted(request, "notifications", {
      requestingUrl: "https://evil.example/",
      isMainFrame: true,
    }),
  ).toBe(false);
});

test("media is granted for the microphone alone, never the camera or nothing", () => {
  const { request } = handlers();
  const details = { requestingUrl: `${instance}/chat`, isMainFrame: true };
  expect(granted(request, "media", { ...details, mediaTypes: ["audio"] })).toBe(
    true,
  );
  expect(
    granted(request, "media", { ...details, mediaTypes: ["audio", "video"] }),
  ).toBe(false);
  expect(granted(request, "media", { ...details, mediaTypes: [] })).toBe(false);
  expect(granted(request, "media", details)).toBe(false);
});

test("permission checks also require a main-frame instance origin", () => {
  const { check } = handlers();
  const contents = {};
  expect(
    check(contents, "notifications", instance, { isMainFrame: true }),
  ).toBe(true);
  expect(
    check(contents, "notifications", instance, { isMainFrame: false }),
  ).toBe(false);
  expect(
    check(contents, "notifications", instance, {
      isMainFrame: true,
      requestingUrl: "https://evil.example/",
    }),
  ).toBe(false);
  expect(
    check(contents, "media", instance, {
      isMainFrame: true,
      mediaType: "audio",
    }),
  ).toBe(true);
  expect(
    check(contents, "media", instance, {
      isMainFrame: true,
      mediaType: "video",
    }),
  ).toBe(false);
});

test("redirects and navigations outside the instance open in the browser", () => {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const contents = {
    on(event: string, listener: (...args: unknown[]) => void) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
    setWindowOpenHandler: () => undefined,
  };
  guardNavigation(contents as unknown as WebContents);
  const fire = (event: string, url: string) => {
    const preventDefault = vi.fn();
    for (const listener of listeners.get(event) ?? []) {
      listener({ preventDefault }, url);
    }
    return preventDefault;
  };
  expect(fire("will-navigate", "https://evil.example/")).toHaveBeenCalledTimes(
    1,
  );
  expect(fire("will-redirect", "https://evil.example/")).toHaveBeenCalledTimes(
    1,
  );
  expect(fire("will-redirect", `${instance}/chat`)).not.toHaveBeenCalled();
  expect(openExternal).toHaveBeenCalledWith("https://evil.example/");
});

test("a replaced session is followed, from the instance's own sign-in only", () => {
  const { received } = handlers();
  const seen: string[] = [];
  onTokenRenewed((token) => seen.push(token));
  const answer = (url: string, token: string) =>
    received(
      { url, responseHeaders: { "Set-Auth-Token": [token] } },
      () => undefined,
    );
  answer("https://evil.example/api/auth/x", "stolen.sig");
  answer(`${instance}/artifacts/a`, "page.sig");
  answer(`${instance}/api/auth/get-session`, "t.sig");
  expect(seen).toEqual([]);

  answer(`${instance}/api/auth/two-factor/verify-totp`, "next.sig%3D");
  answer(`${instance}/api/auth/get-session`, "next.sig%3D");
  expect(seen).toEqual(["next"]);
});

test("signing in on the instance's page gives the app its session", () => {
  const { received } = handlers();
  const seen: string[] = [];
  onTokenRenewed((token) => seen.push(token));
  useInstance({ origin: instance });
  received(
    {
      url: `${instance}/api/sign-in/password`,
      responseHeaders: { "set-auth-token": ["first.sig"] },
    },
    () => undefined,
  );
  expect(seen).toEqual(["first"]);
});
