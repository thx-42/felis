import { expect, test } from "vitest";
import { isRoleOnly } from "./name-role.ts";

test("a role is not a person's name", () => {
  expect(isRoleOnly("Monsieur le Directeur")).toBe(true);
  expect(isRoleOnly("M. Pierre Directeur")).toBe(false);
});
