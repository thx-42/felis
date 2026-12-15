import { createMiddleware } from "hono/factory";
import type { WSContext } from "hono/ws";
import type { Auth } from "../auth/auth.ts";
import { AppError } from "../errors.ts";

const recheckMs = 2000;

/**
 * A WebSocket is outside the CSRF check of the API and the browser sends the
 * session cookie to it from any same-site page, such as another port of
 * localhost: only felis's own page may open one.
 */
export function requireOwnOrigin(origin: string) {
  const own = new URL(origin).origin;
  return createMiddleware(async (context, next) => {
    if (context.req.header("origin") !== own) {
      throw new AppError("FORBIDDEN", "api:errors.originRefused");
    }
    await next();
  });
}

/**
 * Closes a socket once the session that opened it is over (sign-out, account
 * recovery). Returns what stops the watch.
 */
export function closeWithSession(
  auth: Auth,
  headers: Headers,
  socket: WSContext,
  intervalMs = recheckMs,
): () => void {
  let stopped = false;
  const stop = () => {
    stopped = true;
    clearInterval(timer);
  };
  const timer = setInterval(() => {
    if (stopped) return;
    auth.api.getSession({ headers }).then(
      (session) => {
        if (stopped || session) return;
        stop();
        socket.close(1008, "signed out");
      },
      () => {
        stop();
      },
    );
  }, intervalMs);
  timer.unref();
  return stop;
}
