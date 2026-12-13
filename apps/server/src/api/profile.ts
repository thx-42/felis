import { updateAppearanceSchema, updateProfileSchema } from "@felis/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Database } from "../db/database.ts";
import { translate } from "../i18n/i18n.ts";
import { requestLocale } from "../i18n/request-locale.ts";
import {
  avatarMaxBytes,
  readAvatar,
  removeAvatar,
  saveAvatar,
  updateAppearance,
  updateProfile,
} from "../profile/avatar.ts";
import { removeUserBanner, saveUserBanner } from "../profile/banner.ts";
import { bannerLimit } from "./banner-limit.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

export const avatarLimit = bodyLimit({
  maxSize: avatarMaxBytes,
  onError: (context) =>
    context.json(
      {
        code: "IMAGE_TOO_LARGE",
        message: translate(requestLocale(context), "api:errors.imageTooLarge"),
      },
      413,
    ),
});

export function profileRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>()
    .patch("/me", jsonBody(updateProfileSchema), (context) =>
      context.json(
        updateProfile(db, context.var.userId, context.req.valid("json")),
      ),
    )
    .put("/me/appearance", jsonBody(updateAppearanceSchema), (context) =>
      context.json(
        updateAppearance(
          db,
          context.var.userId,
          context.req.valid("json").appearance,
        ),
      ),
    )
    .put("/me/avatar", avatarLimit, async (context) => {
      const bytes = new Uint8Array(await context.req.arrayBuffer());
      return context.json(
        await saveAvatar(
          db,
          dataDir,
          context.var.userId,
          context.req.header("content-type") ?? "",
          bytes,
        ),
      );
    })
    .delete("/me/avatar", async (context) =>
      context.json(await removeAvatar(db, dataDir, context.var.userId)),
    )
    .put("/me/banner", bannerLimit, async (context) => {
      const bytes = new Uint8Array(await context.req.arrayBuffer());
      return context.json(
        await saveUserBanner(
          db,
          dataDir,
          context.var.userId,
          context.req.header("content-type") ?? "",
          bytes,
        ),
      );
    })
    .delete("/me/banner", async (context) =>
      context.json(await removeUserBanner(db, dataDir, context.var.userId)),
    )
    .get("/avatars/:file", async (context) => {
      const avatar = await readAvatar(dataDir, context.req.param("file"));
      return new Response(avatar.bytes, {
        headers: {
          "cache-control": "private, max-age=31536000, immutable",
          "content-type": avatar.contentType,
        },
      });
    });
}
