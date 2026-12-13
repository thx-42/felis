import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { workspace } from "../db/schema.ts";
import {
  imageExtension,
  removeStoredFile,
  storeImageFile,
  toAvatarUrl,
} from "./avatar.ts";

function storedPhoto(db: Database, workspaceId: string): string | null {
  return (
    db
      .select({ image: workspace.image })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .get()?.image ?? null
  );
}

/** Replaces a workspace's photo; the caller has checked the membership. */
export async function saveWorkspaceAvatar(
  db: Database,
  dataDir: string,
  workspaceId: string,
  contentType: string,
  bytes: Uint8Array,
): Promise<{ avatarUrl: string | null }> {
  const extension = await imageExtension(contentType, bytes);
  const file = await storeImageFile(dataDir, workspaceId, extension, bytes);
  const previous = storedPhoto(db, workspaceId);
  try {
    db.update(workspace)
      .set({ image: file })
      .where(eq(workspace.id, workspaceId))
      .run();
  } catch (error) {
    await removeStoredFile(dataDir, file);
    throw error;
  }
  await removeStoredFile(dataDir, previous);
  return { avatarUrl: toAvatarUrl(file) };
}

export async function removeWorkspaceAvatar(
  db: Database,
  dataDir: string,
  workspaceId: string,
): Promise<{ avatarUrl: null }> {
  const previous = storedPhoto(db, workspaceId);
  db.update(workspace)
    .set({ image: null })
    .where(eq(workspace.id, workspaceId))
    .run();
  await removeStoredFile(dataDir, previous);
  return { avatarUrl: null };
}
