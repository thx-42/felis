import { redirect } from "@tanstack/react-router";
import { authClient } from "./client.ts";

/** Sends whoever is not signed in to the login, and back here afterwards. */
export async function requireSession({
  location,
}: {
  location: { pathname: string; searchStr: string };
}) {
  const session = await authClient.getSession();
  if (!session.data) {
    throw redirect({
      to: "/login",
      search: { redirect: location.pathname + location.searchStr },
    });
  }
}
