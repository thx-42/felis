import { expect, test } from "vitest";
import { ownDate } from "./own-date.ts";

test("an undated paper takes the day it began to count, never when it ends", () => {
  const card = [
    { key: "Validité", value: "31/12/2027" },
    { key: "Date de naissance", value: "07/06/2011" },
    { key: "Date d’ouverture des droits", value: "15/01/2012" },
  ];
  expect(ownDate(null, card)).toBe("2012-01-15");
  expect(ownDate("2020-02-01", card)).toBe("2020-02-01");
  expect(ownDate(null, card.slice(0, 2))).toBeNull();
  expect(ownDate(null, [{ key: "Issue date", value: "2024-03-02" }])).toBe(
    "2024-03-02",
  );
  expect(ownDate(null, [{ key: "発行日", value: "2024-03-02" }])).toBe(
    "2024-03-02",
  );
  expect(
    ownDate(null, [{ key: "Date d'émission", value: "illisible" }]),
  ).toBeNull();
});
