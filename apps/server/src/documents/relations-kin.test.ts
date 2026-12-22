import { expect, test } from "vitest";
import { isKinTie, kinVerdict } from "./relations-kin.ts";

const born = (date: string) => ({
  company: false,
  facts: [{ key: "Date de naissance", value: date }],
});
const company = { company: true, facts: [] };
const mother = born("12/04/1985");
const daughter = born("07/06/2011");

test("a family word said of a company is no tie", () => {
  expect(kinVerdict("conjoint", mother, company)).toBe("drop");
  expect(kinVerdict("époux (défunt)", mother, company)).toBe("drop");
  expect(kinVerdict("enfant accueilli", daughter, company)).toBe("keep");
  expect(kinVerdict("parent d’élève", mother, company)).toBe("keep");
  expect(kinVerdict("client", mother, company)).toBe("keep");
});

test("birth dates say which side of a family tie was meant", () => {
  expect(kinVerdict("enfant", mother, daughter)).toBe("swap");
  expect(kinVerdict("mère", daughter, mother)).toBe("swap");
  expect(kinVerdict("enfant", daughter, mother)).toBe("keep");
  expect(kinVerdict("mother", mother, daughter)).toBe("keep");
  expect(kinVerdict("conjoint", mother, daughter)).toBe("keep");
  expect(kinVerdict("enfant", mother, { company: false, facts: [] })).toBe(
    "keep",
  );
});

test("« sœur » is family; a cleaner, a pupil's parent and a parent company are not", () => {
  for (const word of ["sœur", "soeur", "Parents", "enfants", "子供", "子ども"])
    expect(isKinTie(word), word).toBe(true);
  for (const word of [
    "femme de ménage",
    "parent d’élève",
    "child minder",
    "parent company",
  ])
    expect(isKinTie(word), word).toBe(false);
  // The teacher is older than the parent of a pupil: nothing is backwards.
  expect(kinVerdict("parent d’élève", mother, born("12/04/1960"))).toBe("keep");
});
