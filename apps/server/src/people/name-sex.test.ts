import { expect, test } from "vitest";
import { guessSexByGivenName } from "./name-sex.ts";

test("a first name suggests a sex only next to a family name and without civility", () => {
  expect(guessSexByGivenName("Claire Delmas")).toBe("f");
  expect(guessSexByGivenName("DELMAS Pierre")).toBe("m");
  expect(guessSexByGivenName("Lucas Delmas")).toBe("m");
  expect(guessSexByGivenName("Mme Claire Delmas")).toBeUndefined();
  expect(guessSexByGivenName("Delmas")).toBeUndefined();
  expect(guessSexByGivenName("Zorblax Quint")).toBeUndefined();
});
