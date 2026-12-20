import { z } from "zod";
import { AppError } from "../errors.ts";

/** Where a page of the log stopped: the last line's date and id. */
export type Cursor = { at: number; id: string };

const cursorSchema = z.object({ at: z.number().int(), id: z.string().max(80) });

export function writeCursor(item: { at: string; id: string }): string {
  const cursor: Cursor = { at: Date.parse(item.at), id: item.id };
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function readCursor(text: string): Cursor {
  try {
    return cursorSchema.parse(
      JSON.parse(Buffer.from(text, "base64url").toString("utf8")),
    );
  } catch (cause) {
    throw new AppError("INVALID_REQUEST", "api:errors.activityCursor", {
      cause,
    });
  }
}
