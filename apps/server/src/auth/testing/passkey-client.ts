import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/server";
import type { createSoftwareAuthenticator } from "./software-authenticator.ts";

type Server = {
  request(path: string, init?: RequestInit): Response | Promise<Response>;
};
type Authenticator = ReturnType<typeof createSoftwareAuthenticator>;

/** A browser stand-in: keeps cookies and sends the origin header. */
export function createBrowser(
  server: Server,
  origin: string,
  /** Sent with every request, such as the address a proxy forwards. */
  fixed: Record<string, string> = {},
  initialCookies: readonly { name: string; value: string }[] = [],
) {
  const cookies = new Map(
    initialCookies.map(({ name, value }) => [name, value]),
  );

  function store(setCookies: string[]): void {
    for (const setCookie of setCookies) {
      const [pair = ""] = setCookie.split(";");
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1);
      if (!name) continue;
      if (value === "") cookies.delete(name);
      else cookies.set(name, value);
    }
  }

  async function get(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    for (const [name, value] of Object.entries(fixed)) headers.set(name, value);
    headers.set("origin", origin);
    if (cookies.size > 0) {
      headers.set(
        "cookie",
        [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      );
    }
    const response = await server.request(path, { ...init, headers });
    store(response.headers.getSetCookie());
    return response;
  }

  function post(path: string, body: unknown): Promise<Response> {
    return get(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  /** The cookie header a real WebSocket handshake would carry. */
  function cookie(): string {
    return [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  return { get, post, cookie };
}

export type Browser = ReturnType<typeof createBrowser>;

/** Adds a passkey to the signed-in account: its second factor. */
export async function addPasskey(
  browser: Browser,
  authenticator: Authenticator,
): Promise<Response> {
  const options = await browser.get(
    "/api/auth/passkey/generate-register-options",
  );
  if (!options.ok) return options;
  const json = (await options.json()) as PublicKeyCredentialCreationOptionsJSON;
  return browser.post("/api/auth/passkey/verify-registration", {
    response: authenticator.register(json),
  });
}

/** The second step of a sign-in the password started. */
export async function signInWithPasskey(
  browser: Browser,
  authenticator: Authenticator,
): Promise<Response> {
  const options = await browser.get(
    "/api/auth/passkey/generate-authenticate-options",
  );
  if (!options.ok) return options;
  const json = (await options.json()) as PublicKeyCredentialRequestOptionsJSON;
  return browser.post("/api/auth/passkey/verify-authentication", {
    response: authenticator.authenticate(json),
  });
}
