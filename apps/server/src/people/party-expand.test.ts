import type { DocumentParty } from "@felis/shared";
import { expect, test } from "vitest";
import { expandParties } from "./party-expand.ts";

const party = (name: string, kind: "person" | "company" = "person") =>
  ({
    name,
    kind,
    data: [],
    role: null,
    about: null,
  }) as unknown as DocumentParty;

test("a married woman is known by her married name, birth name kept", () => {
  const [one] = expandParties([
    party("Mme Julie MARCHAND épouse VIDAL, née MARCHAND"),
  ]);
  expect(one?.name).toBe("Mme Julie VIDAL");
  expect(one?.data.map((item) => [item.key, item.value])).toEqual([
    ["Nom de naissance", "MARCHAND"],
  ]);
});

test("a company or a plain name is left alone", () => {
  const out = expandParties([
    party("Julie MARCHAND"),
    party("Garage épouse Dupont", "company"),
  ]);
  expect(out.map((item) => item.name)).toEqual([
    "Julie MARCHAND",
    "Garage épouse Dupont",
  ]);
});

test("keeps the birth surname prefix with the birth name", () => {
  const [one] = expandParties([party("Mme Ada Le Gall épouse Azur")]);
  expect(one?.name).toBe("Mme Ada Azur");
  expect(one?.data[0]?.value).toBe("Le Gall");
});

test("a list of first names sharing a family name is as many people", () => {
  const names = (name: string) =>
    expandParties([party(name)]).map((one) => one.name);
  const three = ["Léa Roy", "Tom Roy", "Inès Roy"];
  expect(names("Léa, Tom, Inès Roy")).toEqual(three);
  expect(names("Léa, Tom et Inès Roy")).toEqual(three);
  expect(names("ROY, Jean, Paul")).toEqual(["ROY, Jean, Paul"]);
});
