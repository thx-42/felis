import type { ChatgptLogin } from "@felis/shared";
import { startDeviceLogin } from "./account.ts";
import type { RpcConnection } from "./rpc.ts";

/** A device-code login the pool is following, or its last failure. */
export type LoginState =
  | { state: "pending"; login: ChatgptLogin; loginId: string }
  | { state: "error"; message: string | null };

type Link = {
  rpc: RpcConnection;
  release: () => void;
};

type PendingLogin = {
  login: ChatgptLogin;
  loginId: string;
  /** The app-server following it: its code dies with it. */
  rpc: RpcConnection;
  release: () => void;
};

/** Two clicks ask for one code: the second waits for the first's. */
function shared(ask: (providerId: string) => Promise<ChatgptLogin>) {
  const asking = new Map<string, Promise<ChatgptLogin>>();
  return (providerId: string): Promise<ChatgptLogin> => {
    const known = asking.get(providerId);
    if (known) return known;
    const asked = ask(providerId).finally(() => asking.delete(providerId));
    asking.set(providerId, asked);
    return asked;
  };
}

/** Follows device-code logins per provider while keeping their app-server alive. */
export function createLoginTracker(
  acquire: (providerId: string) => Promise<Link>,
) {
  const pending = new Map<string, PendingLogin>();
  const states = new Map<string, LoginState>();

  const login = shared(async (providerId) => {
    const current = pending.get(providerId);
    if (current) return current.login;
    const link = await acquire(providerId);
    try {
      const device = await startDeviceLogin(link.rpc);
      const login = {
        verificationUrl: device.verificationUrl,
        userCode: device.userCode,
      };
      pending.set(providerId, {
        login,
        loginId: device.loginId,
        rpc: link.rpc,
        release: () => link.release(),
      });
      states.set(providerId, {
        state: "pending",
        login,
        loginId: device.loginId,
      });
      return login;
    } catch (cause) {
      link.release();
      throw cause;
    }
  });

  function completed(
    providerId: string,
    loginId: string,
    success: boolean,
    error: string | null,
  ): void {
    const current = pending.get(providerId);
    if (!current || current.loginId !== loginId) return;
    pending.delete(providerId);
    if (success) {
      states.delete(providerId);
    } else {
      states.set(providerId, {
        state: "error",
        // Codex's own words, or none: the API words a refusal in the asker's language.
        message: error,
      });
    }
    current.release();
  }

  /** Its app-server stopped: that login can no longer end, ask a new code. */
  function ended(providerId: string, rpc: RpcConnection): void {
    const current = pending.get(providerId);
    if (current?.rpc !== rpc) return;
    pending.delete(providerId);
    states.delete(providerId);
    current.release();
  }

  return {
    login,
    completed,
    ended,
    stateOf: (providerId: string) => states.get(providerId),
  };
}
