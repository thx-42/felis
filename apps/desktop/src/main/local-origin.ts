import { loopback } from "./device-login.ts";

/**
 * Whether the remembered instance is this computer's own. The address normally
 * matches the local server's; after a crash, a forced shutdown or a port change
 * it can be left behind, and nothing answers there any more. A loopback address
 * where nothing listens, while a local instance exists, can only be ours: a
 * development server that answers stays someone else's.
 */
export async function isOwnInstance(
  origin: string,
  localOrigin: string | undefined,
): Promise<boolean> {
  if (localOrigin === undefined) return false;
  if (origin === localOrigin) return true;
  const url = new URL(origin);
  if (url.protocol !== "http:" || !loopback.test(url.hostname)) return false;
  return fetch(new URL("/api/health", url), {
    signal: AbortSignal.timeout(3_000),
  }).then(
    () => false,
    () => true,
  );
}
