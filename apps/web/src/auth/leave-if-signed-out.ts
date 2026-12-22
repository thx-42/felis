import { authClient } from "./client.ts";

/**
 * Sends to the login, and back here afterwards, a page whose session ran out
 * while it stayed open. A server that cannot answer proves nothing: we stay.
 */
export async function leaveIfSignedOut(): Promise<void> {
  try {
    const { data, error } = await authClient.getSession();
    if (data || error) return;
  } catch {
    // Offline: the next navigation or action asks again.
    return;
  }
  const here = window.location.pathname + window.location.search;
  window.location.assign(`/login?redirect=${encodeURIComponent(here)}`);
}
