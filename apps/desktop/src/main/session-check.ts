import { logger } from "./log.ts";

/**
 * Whether the instance refuses this session. One that is restarting or out of
 * reach has not said so: the app keeps its session and tries again.
 */
export async function sessionRefused(
  origin: string,
  token: string,
): Promise<boolean> {
  try {
    const answer = await fetch(`${origin}/api/me`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5_000),
    });
    return answer.status === 401;
  } catch (error) {
    logger.warn({ err: error, origin }, "could not check the session");
    return false;
  }
}
