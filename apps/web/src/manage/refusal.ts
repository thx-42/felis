import {
  type Role,
  type RoleBook,
  type RoleRefusal,
  refusalToGive,
  teamOf,
} from "@felis/shared";
import type { TFunction } from "i18next";

export type T = TFunction<"manage">;

/** Why a role cannot be given or taken, in a few words. */
export function refusalText(t: T, refusal: RoleRefusal, name: string): string {
  switch (refusal.reason) {
    case "teamLocked":
      return t("refusal.teamLocked", { team: refusal.team });
    case "teamNotBelow":
      return t("refusal.teamNotBelow", { team: refusal.team });
    case "memberNotBelow":
      return t("refusal.memberNotBelow", { name });
    default:
      return t(`refusal.${refusal.reason}`);
  }
}

/** What stands against giving or taking a role, or the team it takes away. */
export function giving(
  book: RoleBook,
  input: { actor: string; target: string; role: Role },
): { refusal: RoleRefusal | undefined; leaves: Role | undefined } {
  const { target, role } = input;
  const old = teamOf(book, target);
  const held = role.memberIds.includes(target);
  return {
    refusal: refusalToGive(book, input),
    leaves: role.team && !held && old?.id !== role.id ? old : undefined,
  };
}
