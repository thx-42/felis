import type { Profile } from "@felis/shared";
import { eq } from "drizzle-orm";
import { loadAgentToChange } from "../agents/create-agent.ts";
import type { Database } from "../db/database.ts";
import { agent, user } from "../db/schema.ts";
import {
  imageExtension,
  removeStoredFile,
  requireAccount,
  storeImageFile,
  toAvatarUrl,
  userProfile,
} from "./avatar.ts";

export const bannerMaxBytes = 1024 * 1024;

function storedAgentBanner(db: Database, agentId: string): string | null {
  return (
    db
      .select({ banner: agent.banner })
      .from(agent)
      .where(eq(agent.id, agentId))
      .get()?.banner ?? null
  );
}

export async function saveUserBanner(
  db: Database,
  dataDir: string,
  userId: string,
  contentType: string,
  bytes: Uint8Array,
): Promise<Profile> {
  const extension = await imageExtension(contentType, bytes, "INVALID_BANNER");
  const account = requireAccount(db, userId);
  const file = await storeImageFile(
    dataDir,
    `${userId}-banner`,
    extension,
    bytes,
  );
  try {
    db.update(user)
      .set({ banner: file, updatedAt: new Date() })
      .where(eq(user.id, userId))
      .run();
  } catch (error) {
    await removeStoredFile(dataDir, file);
    throw error;
  }
  await removeStoredFile(dataDir, account.banner);
  return userProfile(db, userId);
}

export async function removeUserBanner(
  db: Database,
  dataDir: string,
  userId: string,
): Promise<Profile> {
  const account = requireAccount(db, userId);
  db.update(user)
    .set({ banner: null, updatedAt: new Date() })
    .where(eq(user.id, userId))
    .run();
  await removeStoredFile(dataDir, account.banner);
  return userProfile(db, userId);
}

export async function saveAgentBanner(
  db: Database,
  dataDir: string,
  userId: string,
  agentId: string,
  contentType: string,
  bytes: Uint8Array,
): Promise<{ bannerUrl: string | null }> {
  const row = loadAgentToChange(db, userId, agentId);
  const extension = await imageExtension(contentType, bytes, "INVALID_BANNER");
  const previous = storedAgentBanner(db, row.id);
  const file = await storeImageFile(
    dataDir,
    `${row.id}-banner`,
    extension,
    bytes,
  );
  try {
    db.update(agent).set({ banner: file }).where(eq(agent.id, row.id)).run();
  } catch (error) {
    await removeStoredFile(dataDir, file);
    throw error;
  }
  await removeStoredFile(dataDir, previous);
  return { bannerUrl: toAvatarUrl(file) };
}

export async function removeAgentBanner(
  db: Database,
  dataDir: string,
  userId: string,
  agentId: string,
): Promise<{ bannerUrl: string | null }> {
  const row = loadAgentToChange(db, userId, agentId);
  const previous = storedAgentBanner(db, row.id);
  db.update(agent).set({ banner: null }).where(eq(agent.id, row.id)).run();
  await removeStoredFile(dataDir, previous);
  return { bannerUrl: null };
}
