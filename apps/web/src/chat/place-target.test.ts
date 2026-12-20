import { expect, test } from "vitest";
import { placeTarget } from "./place-target.ts";

test("an account place opens its settings section", () => {
  expect(placeTarget("account.sensors", undefined)).toEqual({
    to: "/settings",
    search: { section: "sensors" },
  });
});

test("the providers place opens their accounts, where one adds one", () => {
  expect(placeTarget("account.providers", undefined)).toEqual({
    to: "/settings",
    search: { section: "providers", tab: "accounts" },
  });
  expect(placeTarget("workspace.providers", "w1")).toEqual({
    to: "/w/w1/settings",
    search: { section: "providers", tab: "accounts" },
  });
});

test("a workspace settings place opens its section in that workspace", () => {
  expect(placeTarget("workspace.computers", "w1")).toEqual({
    to: "/w/w1/settings",
    search: { section: "computers" },
  });
});

test("a workspace page opens in that workspace", () => {
  expect(placeTarget("workspace.library", "w1")).toEqual({
    to: "/w/w1/library",
  });
});

test("a workspace place without a workspace has no link", () => {
  expect(placeTarget("workspace.roles", undefined)).toBeNull();
});
