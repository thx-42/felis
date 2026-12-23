import { expect, test } from "vitest";
import { assertEgressAllowed, EgressError, isPublicAddress } from "./egress.ts";

test("blocks local, private, link-local, reserved and mapped addresses", () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "100.64.0.1",
    "64:ff9b::7f00:1",
    "fe80::1%en0",
    "[::1]",
  ]) {
    expect(isPublicAddress(address)).toBe(false);
  }
  expect(isPublicAddress("93.184.216.34")).toBe(true);
  expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
});

test("checks schemes and every resolved address", async () => {
  await expect(
    assertEgressAllowed("http://public.example.test/path", {
      protocols: ["https:"],
    }),
  ).rejects.toBeInstanceOf(EgressError);
  await expect(
    assertEgressAllowed("https://public.example.test/path", {
      lookup: async () => [{ address: "10.0.0.1", family: 4 }],
    }),
  ).rejects.toBeInstanceOf(EgressError);
  await expect(
    assertEgressAllowed("https://public.example.test/path", {
      lookup: async () => [{ address: "93.184.216.34", family: 4 }],
    }),
  ).resolves.toBeInstanceOf(URL);
});
