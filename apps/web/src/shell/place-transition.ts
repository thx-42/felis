import type { QueryClient } from "@tanstack/react-query";
import type { RouterOptions } from "@tanstack/react-router";
import { dmsQuery } from "../dms/queries.ts";
import { spaceQuery } from "../space/queries.ts";
import { tabPlace } from "./tab-place.ts";

/** What sits beside the private messages though its address is a workspace's. */
export type PrivatePlaces = {
  threadIds: ReadonlySet<string>;
  /** One's own space. */
  spaceId: string | undefined;
};

/** A workspace, or the private messages beside them; nothing for the rest. */
function sideOf(href: string, mine: PrivatePlaces): string | undefined {
  const place = tabPlace(href);
  if ("workspaceId" in place) {
    const { workspaceId } = place;
    const isPrivate =
      workspaceId === mine.spaceId ||
      (place.type === "thread" && mine.threadIds.has(place.threadId));
    return isPrivate ? "messages" : workspaceId;
  }
  return place.type === "messages" || place.type === "agents"
    ? "messages"
    : undefined;
}

/** Whether going from one address to the other leaves a workspace for another. */
export function changesPlace(
  from: string | undefined,
  to: string,
  mine: PrivatePlaces,
): boolean {
  if (from === undefined) return false;
  const left = sideOf(from, mine);
  const entered = sideOf(to, mine);
  return left !== undefined && entered !== undefined && left !== entered;
}

function privatePlaces(queryClient: QueryClient): PrivatePlaces {
  const dms = queryClient.getQueryData(dmsQuery.queryKey)?.dms ?? [];
  return {
    threadIds: new Set(dms.flatMap((dm) => dm.threads.map(({ id }) => id))),
    spaceId: queryClient.getQueryData(spaceQuery.queryKey)?.id,
  };
}

const typed = "selector(:active-view-transition-type(workspace))";

/**
 * A fade cut short, such as by a second click, is no error: the page is there
 * all the same. A page that fails to show still rejects, through the router.
 */
function allowCutShort(): void {
  document.activeViewTransition?.ready.catch(() => undefined);
}

/**
 * One workspace fades into the other (app.css), whatever led there: the rail, a
 * tab, the search. A browser that cannot tell transitions apart gets none, or
 * every click would fade.
 */
export function placeTransition(
  queryClient: QueryClient,
): NonNullable<RouterOptions<never, never>["defaultViewTransition"]> {
  if (!globalThis.CSS?.supports?.(typed)) return false;
  return {
    types: ({ fromLocation, toLocation }) => {
      const mine = privatePlaces(queryClient);
      if (!changesPlace(fromLocation?.href, toLocation.href, mine)) {
        return false;
      }
      // The router starts the fade as soon as this returns.
      queueMicrotask(allowCutShort);
      return ["workspace"];
    },
  };
}
