import {
  type ForThem,
  forThemSchema,
  hasRight,
  type Role,
  type RoleBook,
} from "@felis/shared";
import { AppError } from "../errors.ts";

/**
 * The role's new "for them" lines (D-297). Letting agents manage the workspace
 * for its members takes the right to manage it oneself.
 */
export function forThemToSet(
  book: RoleBook,
  memberId: string,
  role: Role,
  change: { [Key in keyof ForThem]?: ForThem[Key] | undefined },
): ForThem {
  const next = forThemSchema.parse({ ...role.forThem, ...change });
  const widens = next.manage !== "n" && role.forThem.manage === "n";
  if (widens && !hasRight(book, memberId, "workspace")) {
    throw new AppError("FORBIDDEN", "api:errors.roleRightNotHeld");
  }
  return next;
}
