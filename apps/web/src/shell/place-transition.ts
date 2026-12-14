import type { RouterOptions } from "@tanstack/react-router";
import { tabPlace } from "./tab-place.ts";

/** A workspace, or the private messages beside them; nothing for the rest. */
function sideOf(href: string): string | undefined {
  const place = tabPlace(href);
  if ("workspaceId" in place) return place.workspaceId;
  return place.type === "messages" || place.type === "agents"
    ? "messages"
    : undefined;
}

/** Whether going from one address to the other leaves a workspace for another. */
export function changesPlace(from: string | undefined, to: string): boolean {
  if (from === undefined) return false;
  const left = sideOf(from);
  const entered = sideOf(to);
  return left !== undefined && entered !== undefined && left !== entered;
}

const typed = "selector(:active-view-transition-type(workspace))";

/**
 * One workspace fades into the other (app.css), whatever led there: the rail, a
 * tab, the search. A browser that cannot tell transitions apart gets none, or
 * every click would fade.
 */
export const placeTransition: NonNullable<
  RouterOptions<never, never>["defaultViewTransition"]
> = globalThis.CSS?.supports?.(typed)
  ? {
      types: ({ fromLocation, toLocation }) =>
        changesPlace(fromLocation?.href, toLocation.href)
          ? ["workspace"]
          : false,
    }
  : false;
