import type { CreateWorkspace, Workspace } from "@felis/shared";
import { and, asc, eq, getTableColumns, isNotNull, sql } from "drizzle-orm";
import { seatPersonalAgents } from "./agents/seat.ts";
import { createGeneralRoom } from "./chat/general-room.ts";
import type { Database } from "./db/database.ts";
import { newId } from "./db/id.ts";
import { member, workspace } from "./db/schema.ts";
import { translate } from "./i18n/i18n.ts";
import { workspaceLocale } from "./i18n/workspace-locale.ts";
import { toAvatarUrl } from "./profile/avatar.ts";
import { lendSpaceAccounts } from "./providers/lend.ts";

/** A workspace as the app sees it, from its stored columns. */
function toWorkspace({
  image,
  ...row
}: Omit<Workspace, "avatarUrl"> & { image: string | null }): Workspace {
  return { ...row, avatarUrl: toAvatarUrl(image) };
}

const {
  createdAt: _,
  ownerUserId: __,
  ...columns
} = getTableColumns(workspace);

/** The workspaces a human is in; their own space is none of them. */
export function sharedWorkspaces(db: Database, userId: string): Workspace[] {
  return db
    .select({ ...columns, ownerUserId: workspace.ownerUserId })
    .from(workspace)
    .innerJoin(member, eq(member.workspaceId, workspace.id))
    .where(eq(member.userId, userId))
    .orderBy(
      sql`${member.position} IS NULL`,
      asc(member.position),
      asc(workspace.id),
    )
    .all()
    .flatMap(({ ownerUserId, ...row }) =>
      ownerUserId ? [] : [toWorkspace(row)],
    );
}

/** Puts a human's workspaces in the order given; others keep theirs, after. */
export function orderWorkspaces(
  db: Database,
  userId: string,
  workspaceIds: readonly string[],
): void {
  db.transaction((tx) => {
    if (workspaceIds.length > 0) {
      tx.update(member)
        .set({ position: sql`${member.position} + ${workspaceIds.length}` })
        .where(and(eq(member.userId, userId), isNotNull(member.position)))
        .run();
    }
    workspaceIds.forEach((workspaceId, position) => {
      tx.update(member)
        .set({ position })
        .where(
          and(eq(member.userId, userId), eq(member.workspaceId, workspaceId)),
        )
        .run();
    });
  });
}

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** A workspace and its first human, with whoever follows them everywhere. */
export function insertWorkspace(
  tx: Transaction,
  created: Workspace,
  userId: string,
  ownerUserId?: string,
): void {
  const { avatarUrl: _, ...values } = created;
  tx.insert(workspace)
    .values({ ...values, ownerUserId, createdAt: new Date() })
    .run();
  const memberId = newId();
  tx.insert(member)
    .values({
      id: memberId,
      workspaceId: created.id,
      userId,
      role: "owner",
      joinedAt: new Date(),
    })
    .run();
  seatPersonalAgents(tx, userId, created.id);
  // One's own space has no room: it is no place to gather.
  if (!ownerUserId) {
    const { id: workspaceId } = created;
    createGeneralRoom(tx, {
      workspaceId,
      locale: workspaceLocale(tx, workspaceId),
      memberId,
    });
  }
}

/**
 * A shared workspace as a human opens it: « Nouveau workspace » or a card
 * accepted in a chat. The caller's own provider accounts may follow into it.
 */
export function createSharedWorkspace(
  db: Database,
  userId: string,
  input: Omit<CreateWorkspace, "takeSpaceProviders">,
  lend: boolean,
): Workspace {
  const created: Workspace = {
    id: newId(),
    ...input,
    cat: input.cat ?? null,
    avatarUrl: null,
  };
  db.transaction((tx) => insertWorkspace(tx, created, userId));
  if (lend) lendSpaceAccounts(db, userId, created.id);
  return created;
}

export function isSpaceOf(
  db: Database,
  workspaceId: string,
  userId: string,
): boolean {
  const row = db
    .select({ owner: workspace.ownerUserId })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .get();
  return row?.owner === userId;
}

/**
 * The human's own space, opened on first need: a workspace nobody else can be
 * in, so its library, safe, agenda and workflows are theirs alone (D-118).
 */
export function ensureSpace(
  db: Database,
  userId: string,
  /** The browser's, else the first workspace's; UTC only when neither. */
  timezone?: string,
): Workspace {
  return db.transaction((tx) => {
    const found = tx
      .select(columns)
      .from(workspace)
      .where(eq(workspace.ownerUserId, userId))
      .get();
    if (found) return toWorkspace(found);
    const first = sharedWorkspaces(db, userId)[0];
    const locale = workspaceLocale(db, first?.id ?? "");
    const created: Workspace = {
      id: newId(),
      name: translate(locale, "agents:space.name"),
      icon: "★",
      color: "#7b93ff",
      cat: null,
      locale,
      timezone: timezone ?? first?.timezone ?? "UTC",
      avatarUrl: null,
    };
    insertWorkspace(tx, created, userId, userId);
    return created;
  });
}
