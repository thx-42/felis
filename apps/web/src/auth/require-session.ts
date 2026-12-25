import { redirect } from "@tanstack/react-router";
import { authClient } from "./client.ts";

/**
 * Whether the server says nobody is signed in. A busy or restarting one says
 * nothing: the page opens and shows its own error, nobody has to sign in again.
 */
export function saysSignedOut(answer: {
  data: unknown;
  error: { status: number } | null;
}): boolean {
  return !answer.data && (!answer.error || answer.error.status === 401);
}

export async function isSignedOut(): Promise<boolean> {
  return saysSignedOut(await authClient.getSession());
}

/** Sends whoever is not signed in to the login, and back here afterwards. */
export async function requireSession({
  location,
}: {
  location: { pathname: string; searchStr: string };
}) {
  if (await isSignedOut()) {
    throw redirect({
      to: "/login",
      search: { redirect: location.pathname + location.searchStr },
    });
  }
}
