import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { representativeItem } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { viewItem } from "./report.ts";
import type { FollowedPlace } from "./store.ts";

export type AlertDeps = {
  /** Pushes a notice to its owner, unless they silenced the conversation. */
  onUrgent?:
    | ((
        userId: string,
        threadId: string,
        notice: { title: string; body: string; tag: string },
      ) => void)
    | undefined;
};

/** Tells the owner at once that someone needs them; false when it no longer holds. */
export function alertOwner(
  deps: AlertDeps & { db: Database },
  place: FollowedPlace,
  itemId: string,
): boolean {
  const { db } = deps;
  if (!place.alerts) return false;
  const row = db
    .select()
    .from(representativeItem)
    .where(eq(representativeItem.id, itemId))
    .get();
  // As they would see it now: answered meanwhile, there is nothing to tell.
  const item = row && viewItem(db, place.userId, row);
  if (item?.status !== "asks") return false;
  const locale = workspaceLocale(db, place.workspaceId);
  deps.onUrgent?.(place.userId, item.threadId, {
    title: translate(locale, "representative:urgent", { place: item.place }),
    body: item.text,
    tag: `urgent-${item.id}`,
  });
  return true;
}
