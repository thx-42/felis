import { type Locale, roomNameSchema } from "@felis/shared";
import { z } from "zod";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";

const text = (locale: Locale, key: string) =>
  translate(locale, `runs:tools.${key}` as TextKey);

export function roomInputs(locale: Locale) {
  const ref = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe(text(locale, "roomRef"));
  const category = z
    .string()
    .trim()
    .max(100)
    .nullable()
    .describe(text(locale, "roomCategory"));
  const handle = z.string().trim().min(1).max(64);
  const who = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe(text(locale, "roomWho"));
  const grant = z.object({
    who,
    write: z.boolean(),
    upload: z.boolean(),
    manage: z.boolean(),
  });
  return {
    list_rooms: z.object({}),
    create_room: z.object({
      name: roomNameSchema,
      category: category.optional(),
      principal: handle.optional(),
    }),
    update_room: z.object({
      room: ref,
      name: roomNameSchema.optional(),
      description: z.string().max(300).optional(),
      principal: handle.optional(),
    }),
    move_room: z.object({
      room: ref,
      category,
      before: z.string().trim().max(100).nullable().optional(),
    }),
    set_room_access: z.object({
      room: ref,
      enter: z
        .array(who)
        .max(200)
        .nullable()
        .describe(text(locale, "roomEnter")),
      grants: z.array(grant).max(100).describe(text(locale, "roomGrants")),
    }),
  };
}

const specs = perLocale((locale: Locale) => {
  const schema = roomInputs(locale);
  const keys = {
    list_rooms: "roomList",
    create_room: "roomCreate",
    update_room: "roomUpdate",
    move_room: "roomMove",
    set_room_access: "roomAccessTool",
  } as const;
  return Object.fromEntries(
    Object.entries(keys).map(([name, key]) => [
      name,
      {
        description: text(locale, key),
        inputSchema: schema[name as keyof typeof schema],
      },
    ]),
  ) as Record<string, { description: string; inputSchema: z.ZodType }>;
});

export function roomToolSpecs(locale: Locale) {
  return specs[locale];
}
