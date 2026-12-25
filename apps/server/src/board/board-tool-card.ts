import type { CardDetail } from "@felis/shared";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { readCard } from "./board-read.ts";

/** Reads a card, or says which id is missing the way agents expect. */
export function detailOf(
  where: { db: Database; workspaceId: string },
  id: string,
): CardDetail {
  try {
    return readCard(where.db, where.workspaceId, id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") {
      throw new AppError("NOT_FOUND", "runs:model.board.noCard", {
        params: { id },
      });
    }
    throw error;
  }
}
