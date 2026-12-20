import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { isPeopleAdmin } from "./card-access.ts";

/** Moving cards between circles, naming circles, merging and deleting: admins only. */
export function requirePeopleAdmin(
  db: Database,
  workspaceId: string,
  memberId: string,
): void {
  if (!isPeopleAdmin(db, workspaceId, memberId)) {
    throw new AppError("FORBIDDEN", "api:errors.roleRightMissing");
  }
}
