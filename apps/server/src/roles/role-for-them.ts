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
  assertMayLetManage(book, memberId, role.forThem, next);
  return next;
}

const strength = { n: 0, a: 1, y: 2 } as const;

/** Any wider "manage" than before, a new role's included. */
export function assertMayLetManage(
  book: RoleBook,
  memberId: string,
  before: ForThem | undefined,
  next: ForThem,
): void {
  const widens = strength[next.manage] > strength[before?.manage ?? "n"];
  if (widens && !hasRight(book, memberId, "workspace")) {
    throw new AppError("FORBIDDEN", "api:errors.roleRightNotHeld");
  }
}
