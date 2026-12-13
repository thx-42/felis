import { type Profile, profileSchema, z } from "@felis/shared";
import { apiBinary } from "../lib/api.ts";
import { toAvatarImage } from "./avatar-file.ts";
import type { CropRect } from "./crop.ts";

/** Crops and reduces the chosen file in the browser, then stores it. */
export async function uploadAvatar(
  file: File,
  area?: CropRect,
): Promise<Profile> {
  const image = await toAvatarImage(file, area);
  return apiBinary("/api/me/avatar", profileSchema, {
    method: "PUT",
    body: image.blob,
    contentType: image.contentType,
  });
}

const workspacePhotoSchema = z.object({ avatarUrl: z.string().nullable() });

const workspacePhotoPath = (id: string) =>
  `/api/workspaces/${encodeURIComponent(id)}/avatar`;

export async function uploadWorkspacePhoto(
  workspaceId: string,
  file: File,
  area: CropRect,
): Promise<void> {
  const image = await toAvatarImage(file, area);
  await apiBinary(workspacePhotoPath(workspaceId), workspacePhotoSchema, {
    method: "PUT",
    body: image.blob,
    contentType: image.contentType,
  });
}
